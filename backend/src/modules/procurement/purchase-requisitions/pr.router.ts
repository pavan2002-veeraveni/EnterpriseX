import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { authenticate } from '../../../middleware/authenticate';
import { authorize, enforceApprovalLimit } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../../common/decimal';
import { recordAuditLog } from '../../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const prSchema = z.object({
  prNumber: z.string().min(1),
  departmentId: z.string().uuid().optional(),
  requiredDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
  })).min(1, 'At least one item required'),
});

const convertPoSchema = z.object({
  poNumber: z.string().min(1),
  vendorId: z.string().uuid(),
  expectedDelivery: z.string().optional(),
  taxRate: z.number().min(0).max(1).default(0.10),
});

router.get('/', authorize('purchase_requisitions:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const status = req.query.status as string | undefined;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.purchaseRequisition.findMany({
        where, skip, take,
        include: {
          requestedBy: { select: { firstName: true, lastName: true, email: true } },
          items: { include: { product: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.purchaseRequisition.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('purchase_requisitions:read'), async (req, res, next) => {
  try {
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: {
        requestedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: { include: { product: true } },
        approvalRequests: { include: { actions: { include: { approver: { select: { id: true, firstName: true, lastName: true } } } } } },
      },
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    sendSuccess(res, pr);
  } catch (e) { next(e); }
});

router.post('/', authorize('purchase_requisitions:create'), async (req, res, next) => {
  try {
    const dto = prSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    let totalAmount = ZERO;
    const itemsData = dto.items.map((i) => {
      const qty = toDecimal(i.quantity);
      const price = toDecimal(i.unitPrice);
      const lineTotal = roundMoney(qty.times(price));
      totalAmount = totalAmount.plus(lineTotal);
      return {
        productId: i.productId,
        description: i.description,
        quantity: qty,
        unitPrice: price,
        totalPrice: lineTotal,
      };
    });

    const pr = await prisma.purchaseRequisition.create({
      data: {
        organizationId: orgId,
        prNumber: dto.prNumber,
        requestedById: userId,
        departmentId: dto.departmentId,
        notes: dto.notes,
        requiredDate: dto.requiredDate ? new Date(dto.requiredDate) : null,
        totalAmount,
        status: 'DRAFT',
        items: { create: itemsData },
      },
      include: { items: true },
    });

    await recordAuditLog({
      organizationId: orgId,
      userId,
      action: 'CREATE',
      resource: 'purchase_requisitions',
      resourceId: pr.id,
      newValues: { prNumber: pr.prNumber, totalAmount: totalAmount.toString() },
    });

    sendCreated(res, pr, 'Requisition created');
  } catch (e) { next(e); }
});

router.post('/:id/submit', authorize('purchase_requisitions:create'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    if (pr.status !== 'DRAFT') throw new BusinessRuleError('Can only submit DRAFT requisitions');

    const updated = await prisma.purchaseRequisition.update({
      where: { id: pr.id },
      data: { status: 'PENDING_APPROVAL' },
    });
    sendSuccess(res, updated, 'Requisition submitted for approval');
  } catch (e) { next(e); }
});

router.post('/:id/approve', authorize('purchase_requisitions:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    if (pr.status !== 'PENDING_APPROVAL' && pr.status !== 'SUBMITTED') {
      throw new BusinessRuleError('Requisition is not awaiting approval');
    }

    await enforceApprovalLimit(userId, 'PURCHASE_ORDER', pr.totalAmount.toString());

    const updated = await prisma.purchaseRequisition.update({
      where: { id: pr.id },
      data: { status: 'APPROVED' },
    });

    await recordAuditLog({
      organizationId: orgId,
      userId,
      action: 'APPROVE',
      resource: 'purchase_requisitions',
      resourceId: pr.id,
    });

    sendSuccess(res, updated, 'Requisition approved');
  } catch (e) { next(e); }
});

router.post('/:id/reject', authorize('purchase_requisitions:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    if (pr.status !== 'PENDING_APPROVAL' && pr.status !== 'SUBMITTED') {
      throw new BusinessRuleError('Requisition is not awaiting approval');
    }
    const updated = await prisma.purchaseRequisition.update({
      where: { id: pr.id },
      data: { status: 'REJECTED' },
    });
    sendSuccess(res, updated, 'Requisition rejected');
  } catch (e) { next(e); }
});

router.post('/:id/convert-to-po', authorize('purchase_orders:create'), async (req, res, next) => {
  try {
    const dto = convertPoSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const po = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const pr = await tx.purchaseRequisition.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true },
      });
      if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
      if (pr.status !== 'APPROVED') {
        throw new BusinessRuleError('Only APPROVED requisitions can be converted to Purchase Orders');
      }

      const vendor = await tx.vendor.findFirst({
        where: { id: dto.vendorId, organizationId: orgId, deletedAt: null },
      });
      if (!vendor) throw new NotFoundError('Vendor', dto.vendorId);

      let subtotal = ZERO;
      let taxAmount = ZERO;
      const rate = toDecimal(dto.taxRate);

      const poItems = pr.items.map((item) => {
        const lineSub = roundMoney(toDecimal(item.quantity).times(toDecimal(item.unitPrice)));
        const lineTax = roundMoney(lineSub.times(rate));
        subtotal = subtotal.plus(lineSub);
        taxAmount = taxAmount.plus(lineTax);
        return {
          productId: item.productId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          taxRate: rate,
          taxAmount: lineTax,
          totalPrice: lineSub.plus(lineTax),
        };
      });

      const createdPo = await tx.purchaseOrder.create({
        data: {
          organizationId: orgId,
          poNumber: dto.poNumber,
          vendorId: dto.vendorId,
          requisitionId: pr.id,
          createdById: userId,
          subtotal,
          taxAmount,
          totalAmount: subtotal.plus(taxAmount),
          status: 'DRAFT',
          expectedDelivery: dto.expectedDelivery ? new Date(dto.expectedDelivery) : null,
          items: { create: poItems },
        },
        include: { items: true },
      });

      await tx.purchaseRequisition.update({
        where: { id: pr.id },
        data: { status: 'CONVERTED' },
      });

      return createdPo;
    });

    sendCreated(res, po, 'Purchase Requisition converted to Purchase Order');
  } catch (e) { next(e); }
});

export default router;
