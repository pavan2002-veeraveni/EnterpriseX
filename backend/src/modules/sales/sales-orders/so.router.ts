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

const soSchema = z.object({
  soNumber: z.string().min(1),
  customerId: z.string().uuid(),
  requiredDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
    discountPct: z.number().min(0).max(1).default(0),
    taxRate: z.number().min(0).max(1).default(0.10)
  })).min(1)
});

router.get('/', authorize('sales_orders:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const status = req.query.status as any;
    const where: any = { organizationId: orgId };
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.salesOrder.findMany({
        where, skip, take,
        include: { customer: true, items: { include: { product: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.salesOrder.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('sales_orders:read'), async (req, res, next) => {
  try {
    const so = await prisma.salesOrder.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { customer: true, items: { include: { product: true } }, invoices: true }
    });
    if (!so) throw new NotFoundError('SalesOrder', req.params.id);
    sendSuccess(res, so);
  } catch (e) { next(e); }
});

router.post('/', authorize('sales_orders:create'), async (req, res, next) => {
  try {
    const dto = soSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const idempotencyKey = req.headers['x-idempotency-key'] as string;

    let subtotal = 0;
    let discountAmount = 0;
    let taxAmount = 0;

    const itemsData = dto.items.map(i => {
      const gross = i.quantity * i.unitPrice;
      const discount = gross * i.discountPct;
      const taxable = gross - discount;
      const tax = taxable * i.taxRate;
      subtotal += gross;
      discountAmount += discount;
      taxAmount += tax;

      return {
        productId: i.productId,
        description: i.description,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountPct: i.discountPct,
        discountAmt: discount,
        taxRate: i.taxRate,
        taxAmount: tax,
        totalPrice: taxable + tax
      };
    });

    const so = await prisma.salesOrder.create({
      data: {
        organizationId: orgId,
        soNumber: dto.soNumber,
        customerId: dto.customerId,
        createdById: userId,
        subtotal,
        discountAmount,
        taxAmount,
        totalAmount: subtotal - discountAmount + taxAmount,
        status: 'DRAFT',
        requiredDate: dto.requiredDate ? new Date(dto.requiredDate) : null,
        notes: dto.notes,
        idempotencyKey,
        items: { create: itemsData }
      },
      include: { items: true }
    });
    sendCreated(res, so, 'Sales Order created');
  } catch (e) { next(e); }
});

router.post('/:id/submit', authorize('sales_orders:create'), async (req, res, next) => {
  try {
    const so = await prisma.salesOrder.update({
      where: { id: req.params.id },
      data: { status: 'PENDING_APPROVAL' }
    });
    sendSuccess(res, so, 'Sales order submitted');
  } catch (e) { next(e); }
});

router.post('/:id/approve', authorize('sales_orders:approve'), async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const so = await prisma.salesOrder.update({
      where: { id: req.params.id },
      data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date() }
    });
    sendSuccess(res, so, 'Sales order approved');
  } catch (e) { next(e); }
});

router.post('/:id/fulfill', authorize('sales_orders:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const { warehouseId } = req.body;

    const so = await prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true }
      });
      if (!order) throw new NotFoundError('SalesOrder', req.params.id);
      if (order.status !== 'APPROVED' && order.status !== 'PROCESSING') {
        throw new BusinessRuleError('Can only fulfill APPROVED sales orders');
      }

      // Check warehouse stock and deduct
      for (const item of order.items) {
        const balance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId } }
        });
        const qty = Number(item.quantity);
        if (!balance || Number(balance.quantityOnHand) < qty) {
          throw new BusinessRuleError(`Insufficient stock in warehouse for product ${item.productId}`);
        }

        const newQty = Number(balance.quantityOnHand) - qty;
        await tx.stockBalance.update({
          where: { id: balance.id },
          data: { quantityOnHand: newQty }
        });

        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: item.productId,
            warehouseId,
            movementType: 'SALE_OUT',
            referenceType: 'SALES_ORDER',
            referenceId: order.id,
            quantity: qty,
            unitCost: balance.averageCost,
            totalCost: qty * Number(balance.averageCost),
            runningBalance: newQty,
            createdById: userId
          }
        });

        await tx.salesOrderItem.update({
          where: { id: item.id },
          data: { fulfilledQty: qty }
        });
      }

      return tx.salesOrder.update({
        where: { id: order.id },
        data: { status: 'FULFILLED', fulfilledAt: new Date() }
      });
    });

    sendSuccess(res, so, 'Sales order fulfilled and inventory deducted');
  } catch (e) { next(e); }
});

export default router;
