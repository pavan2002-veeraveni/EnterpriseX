import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const poSchema = z.object({
  poNumber: z.string().min(1),
  vendorId: z.string().uuid(),
  requisitionId: z.string().uuid().optional(),
  expectedDelivery: z.string().optional(),
  notes: z.string().optional(),
  terms: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
    taxRate: z.number().min(0).max(1).default(0.10)
  })).min(1)
});

router.get('/', authorize('purchase_orders:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const status = req.query.status as any;
    const where: any = { organizationId: orgId };
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where, skip, take,
        include: { vendor: true, items: { include: { product: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.purchaseOrder.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('purchase_orders:read'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: {
        vendor: true,
        items: { include: { product: true } },
        goodsReceipts: { include: { items: true } },
        invoices: true
      }
    });
    if (!po) throw new NotFoundError('PurchaseOrder', req.params.id);
    sendSuccess(res, po);
  } catch (e) { next(e); }
});

router.post('/', authorize('purchase_orders:create'), async (req, res, next) => {
  try {
    const dto = poSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const idempotencyKey = req.headers['x-idempotency-key'] as string;

    if (idempotencyKey) {
      const existingKey = await prisma.purchaseOrder.findUnique({ where: { idempotencyKey } });
      if (existingKey) return sendSuccess(res, existingKey, 'Existing PO retrieved (idempotent)');
    }

    let subtotal = 0;
    let taxAmount = 0;
    const itemsData = dto.items.map(item => {
      const lineSubtotal = item.quantity * item.unitPrice;
      const lineTax = lineSubtotal * item.taxRate;
      subtotal += lineSubtotal;
      taxAmount += lineTax;
      return {
        productId: item.productId,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        taxRate: item.taxRate,
        taxAmount: lineTax,
        totalPrice: lineSubtotal + lineTax
      };
    });

    const po = await prisma.purchaseOrder.create({
      data: {
        organizationId: orgId,
        poNumber: dto.poNumber,
        vendorId: dto.vendorId,
        requisitionId: dto.requisitionId,
        createdById: userId,
        subtotal,
        taxAmount,
        totalAmount: subtotal + taxAmount,
        status: 'DRAFT',
        expectedDelivery: dto.expectedDelivery ? new Date(dto.expectedDelivery) : null,
        notes: dto.notes,
        terms: dto.terms,
        idempotencyKey,
        items: { create: itemsData }
      },
      include: { items: true }
    });
    sendCreated(res, po, 'Purchase Order created');
  } catch (e) { next(e); }
});

router.post('/:id/submit', authorize('purchase_orders:create'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId }
    });
    if (!po) throw new NotFoundError('PurchaseOrder', req.params.id);
    if (po.status !== 'DRAFT') throw new BusinessRuleError('Can only submit DRAFT purchase orders');

    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: { status: 'PENDING_APPROVAL' }
    });
    sendSuccess(res, updated, 'Purchase Order submitted for approval');
  } catch (e) { next(e); }
});

router.post('/:id/approve', authorize('purchase_orders:approve'), async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId }
    });
    if (!po) throw new NotFoundError('PurchaseOrder', req.params.id);
    if (po.status !== 'PENDING_APPROVAL' && po.status !== 'SUBMITTED') {
      throw new BusinessRuleError('Purchase Order is not awaiting approval');
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: {
        status: 'APPROVED',
        approvedById: userId,
        approvedAt: new Date()
      }
    });
    sendSuccess(res, updated, 'Purchase Order approved');
  } catch (e) { next(e); }
});

router.post('/:id/send', authorize('purchase_orders:create'), async (req, res, next) => {
  try {
    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: { status: 'SENT_TO_VENDOR' }
    });
    sendSuccess(res, updated, 'PO sent to vendor');
  } catch (e) { next(e); }
});

export default router;
