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

const prSchema = z.object({
  prNumber: z.string().min(1),
  departmentId: z.string().optional(),
  requiredDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
  })).min(1, 'At least one item required')
});

router.get('/', authorize('purchase_requisitions:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const status = req.query.status as any;
    const where: any = { organizationId: orgId };
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.purchaseRequisition.findMany({
        where, skip, take,
        include: {
          requestedBy: { select: { firstName: true, lastName: true, email: true } },
          items: { include: { product: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.purchaseRequisition.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('purchase_requisitions:read'), async (req, res, next) => {
  try {
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: {
        requestedBy: true,
        items: { include: { product: true } },
        approvalRequests: { include: { actions: { include: { approver: true } } } }
      }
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

    let totalAmount = 0;
    const itemsData = dto.items.map(i => {
      const lineTotal = i.quantity * i.unitPrice;
      totalAmount += lineTotal;
      return {
        productId: i.productId,
        description: i.description,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        totalPrice: lineTotal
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
        items: { create: itemsData }
      },
      include: { items: true }
    });
    sendCreated(res, pr, 'Requisition created');
  } catch (e) { next(e); }
});

router.post('/:id/submit', authorize('purchase_requisitions:create'), async (req, res, next) => {
  try {
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId }
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    if (pr.status !== 'DRAFT') throw new BusinessRuleError('Can only submit DRAFT requisitions');

    const updated = await prisma.purchaseRequisition.update({
      where: { id: req.params.id },
      data: { status: 'PENDING_APPROVAL' }
    });
    sendSuccess(res, updated, 'Requisition submitted for approval');
  } catch (e) { next(e); }
});

router.post('/:id/approve', authorize('purchase_requisitions:approve'), async (req, res, next) => {
  try {
    const pr = await prisma.purchaseRequisition.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId }
    });
    if (!pr) throw new NotFoundError('PurchaseRequisition', req.params.id);
    if (pr.status !== 'PENDING_APPROVAL' && pr.status !== 'SUBMITTED') {
      throw new BusinessRuleError('Requisition is not awaiting approval');
    }

    const updated = await prisma.purchaseRequisition.update({
      where: { id: req.params.id },
      data: { status: 'APPROVED' }
    });
    sendSuccess(res, updated, 'Requisition approved');
  } catch (e) { next(e); }
});

router.post('/:id/reject', authorize('purchase_requisitions:approve'), async (req, res, next) => {
  try {
    const updated = await prisma.purchaseRequisition.update({
      where: { id: req.params.id },
      data: { status: 'REJECTED' }
    });
    sendSuccess(res, updated, 'Requisition rejected');
  } catch (e) { next(e); }
});

export default router;
