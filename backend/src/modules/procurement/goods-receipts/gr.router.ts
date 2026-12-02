import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const grnSchema = z.object({
  grnNumber: z.string().min(1),
  purchaseOrderId: z.string().uuid(),
  notes: z.string().optional(),
  items: z.array(z.object({
    purchaseOrderItemId: z.string().uuid(),
    productId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    orderedQty: z.number().positive(),
    receivedQty: z.number().min(0),
    acceptedQty: z.number().min(0),
    rejectedQty: z.number().min(0).default(0),
    damagedQty: z.number().min(0).default(0),
    unitCost: z.number().min(0),
    notes: z.string().optional()
  })).min(1)
});

router.get('/', authorize('goods_receipts:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.goodsReceipt.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: {
          purchaseOrder: { select: { poNumber: true, vendor: true } },
          createdBy: { select: { firstName: true, lastName: true } },
          items: { include: { product: true, warehouse: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.goodsReceipt.count({ where: { organizationId: orgId } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('goods_receipts:create'), async (req, res, next) => {
  try {
    const dto = grnSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const grn = await prisma.$transaction(async (tx) => {
      // 1. Validate PO
      const po = await tx.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, organizationId: orgId }
      });
      if (!po) throw new NotFoundError('PurchaseOrder', dto.purchaseOrderId);
      if (!['APPROVED', 'SENT_TO_VENDOR', 'PARTIALLY_RECEIVED'].includes(po.status)) {
        throw new BusinessRuleError(`Cannot receive goods for PO in '${po.status}' status`);
      }

      // 2. Create GRN
      const newGrn = await tx.goodsReceipt.create({
        data: {
          organizationId: orgId,
          grnNumber: dto.grnNumber,
          purchaseOrderId: dto.purchaseOrderId,
          createdById: userId,
          status: 'POSTED',
          notes: dto.notes,
          items: {
            create: dto.items.map(i => ({
              purchaseOrderItemId: i.purchaseOrderItemId,
              productId: i.productId,
              warehouseId: i.warehouseId,
              orderedQty: i.orderedQty,
              receivedQty: i.receivedQty,
              acceptedQty: i.acceptedQty,
              rejectedQty: i.rejectedQty,
              damagedQty: i.damagedQty,
              unitCost: i.unitCost,
              notes: i.notes
            }))
          }
        },
        include: { items: true }
      });

      // 3. Update stock balances and insert stock movements for accepted quantities
      for (const item of dto.items) {
        if (item.acceptedQty > 0) {
          const balance = await tx.stockBalance.findUnique({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: item.warehouseId } }
          });

          const currentQty = balance ? Number(balance.quantityOnHand) : 0;
          const currentAvgCost = balance ? Number(balance.averageCost) : 0;
          const newQty = currentQty + item.acceptedQty;
          const newAvgCost = newQty > 0 ? ((currentQty * currentAvgCost) + (item.acceptedQty * item.unitCost)) / newQty : item.unitCost;

          await tx.stockBalance.upsert({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: item.warehouseId } },
            create: {
              productId: item.productId,
              warehouseId: item.warehouseId,
              quantityOnHand: newQty,
              averageCost: newAvgCost
            },
            update: {
              quantityOnHand: newQty,
              averageCost: newAvgCost
            }
          });

          await tx.stockMovement.create({
            data: {
              organizationId: orgId,
              productId: item.productId,
              warehouseId: item.warehouseId,
              movementType: 'GRN_IN',
              referenceType: 'GOODS_RECEIPT',
              referenceId: newGrn.id,
              quantity: item.acceptedQty,
              unitCost: item.unitCost,
              totalCost: item.acceptedQty * item.unitCost,
              runningBalance: newQty,
              createdById: userId
            }
          });

          // Update PO item received quantity
          await tx.purchaseOrderItem.update({
            where: { id: item.purchaseOrderItemId },
            data: { receivedQty: { increment: item.acceptedQty } }
          });
        }
      }

      // 4. Update PO status
      const allPoItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
      const allReceived = allPoItems.every(i => Number(i.receivedQty) >= Number(i.quantity));
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' }
      });

      return newGrn;
    });

    sendCreated(res, grn, 'Goods receipt posted and stock updated');
  } catch (e) { next(e); }
});

export default router;
