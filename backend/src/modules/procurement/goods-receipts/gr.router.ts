import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize, enforceWarehouseBranchScope } from '../../../middleware/authorize';
import { sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../../common/decimal';
import { postSystemJournal } from '../../../common/accounting';
import { recordAuditLog } from '../../../common/audit';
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
    notes: z.string().optional(),
  })).min(1),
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
          items: { include: { product: true, warehouse: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.goodsReceipt.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('goods_receipts:create'), async (req, res, next) => {
  try {
    const dto = grnSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    for (const item of dto.items) {
      await enforceWarehouseBranchScope(userId, item.warehouseId);
      const breakdownSum = toDecimal(item.acceptedQty).plus(item.rejectedQty).plus(item.damagedQty);
      if (breakdownSum.greaterThan(toDecimal(item.receivedQty))) {
        throw new BusinessRuleError('Accepted + rejected + damaged quantities cannot exceed received quantity');
      }
    }

    const grn = await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, organizationId: orgId },
        include: { items: true },
      });
      if (!po) throw new NotFoundError('PurchaseOrder', dto.purchaseOrderId);
      if (!['APPROVED', 'SENT_TO_VENDOR', 'PARTIALLY_RECEIVED'].includes(po.status)) {
        throw new BusinessRuleError(`Cannot receive goods for PO in '${po.status}' status`);
      }

      // Validate against PO items and prevent over-receipt
      for (const item of dto.items) {
        const poItem = po.items.find((p) => p.id === item.purchaseOrderItemId && p.productId === item.productId);
        if (!poItem) {
          throw new NotFoundError('PurchaseOrderItem', item.purchaseOrderItemId);
        }
        const remaining = toDecimal(poItem.quantity).minus(toDecimal(poItem.receivedQty));
        if (toDecimal(item.acceptedQty).greaterThan(remaining)) {
          throw new BusinessRuleError(
            `Accepted quantity (${item.acceptedQty}) exceeds remaining PO quantity (${remaining.toFixed(4)})`
          );
        }
      }

      const newGrn = await tx.goodsReceipt.create({
        data: {
          organizationId: orgId,
          grnNumber: dto.grnNumber,
          purchaseOrderId: dto.purchaseOrderId,
          createdById: userId,
          verifiedById: userId,
          verifiedAt: new Date(),
          status: 'POSTED',
          notes: dto.notes,
          items: {
            create: dto.items.map((i) => ({
              purchaseOrderItemId: i.purchaseOrderItemId,
              productId: i.productId,
              warehouseId: i.warehouseId,
              orderedQty: i.orderedQty,
              receivedQty: i.receivedQty,
              acceptedQty: i.acceptedQty,
              rejectedQty: i.rejectedQty,
              damagedQty: i.damagedQty,
              unitCost: i.unitCost,
              notes: i.notes,
            })),
          },
        },
        include: { items: true },
      });

      let totalAcceptedValue = ZERO;

      for (const item of dto.items) {
        const accepted = toDecimal(item.acceptedQty);
        const unitCost = toDecimal(item.unitCost);
        if (accepted.greaterThan(ZERO)) {
          const balance = await tx.stockBalance.findUnique({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: item.warehouseId } },
          });

          const currentQty = balance ? toDecimal(balance.quantityOnHand) : ZERO;
          const currentAvgCost = balance ? toDecimal(balance.averageCost) : ZERO;
          const newQty = currentQty.plus(accepted);
          const lineValue = roundMoney(accepted.times(unitCost));
          const newAvgCost = newQty.greaterThan(ZERO)
            ? roundMoney(currentQty.times(currentAvgCost).plus(lineValue).dividedBy(newQty))
            : unitCost;

          totalAcceptedValue = totalAcceptedValue.plus(lineValue);

          await tx.stockBalance.upsert({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: item.warehouseId } },
            create: {
              productId: item.productId,
              warehouseId: item.warehouseId,
              quantityOnHand: newQty,
              averageCost: newAvgCost,
            },
            update: {
              quantityOnHand: newQty,
              averageCost: newAvgCost,
              version: { increment: 1 },
            },
          });

          await tx.stockMovement.create({
            data: {
              organizationId: orgId,
              productId: item.productId,
              warehouseId: item.warehouseId,
              movementType: 'GRN_IN',
              referenceType: 'GOODS_RECEIPT',
              referenceId: newGrn.id,
              quantity: accepted,
              unitCost,
              totalCost: lineValue,
              runningBalance: newQty,
              createdById: userId,
            },
          });

          await tx.purchaseOrderItem.update({
            where: { id: item.purchaseOrderItemId },
            data: { receivedQty: { increment: accepted } },
          });
        }
      }

      if (totalAcceptedValue.greaterThan(ZERO)) {
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-GRN-${dto.grnNumber}`,
          description: `Goods Receipt ${dto.grnNumber} for PO ${po.poNumber}`,
          referenceType: 'GOODS_RECEIPT',
          referenceId: newGrn.id,
          userId,
          lines: [
            { accountCode: '1200', description: `Inventory received (${dto.grnNumber})`, debitAmount: totalAcceptedValue },
            { accountCode: '2100', description: `GRNI Accrued Liability (${dto.grnNumber})`, creditAmount: totalAcceptedValue },
          ],
        });
      }

      const allPoItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
      const allReceived = allPoItems.every((i) => toDecimal(i.receivedQty).greaterThanOrEqualTo(toDecimal(i.quantity)));
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'POST_GRN',
          resource: 'goods_receipts',
          resourceId: newGrn.id,
          newValues: { grnNumber: dto.grnNumber, totalAcceptedValue: totalAcceptedValue.toString() },
        },
        tx
      );

      return newGrn;
    });

    sendCreated(res, grn, 'Goods receipt posted, stock updated, and inventory journal recorded');
  } catch (e) { next(e); }
});

export default router;
