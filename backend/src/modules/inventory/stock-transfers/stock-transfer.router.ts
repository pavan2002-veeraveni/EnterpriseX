import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize, enforceWarehouseBranchScope } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError, ConflictError } from '../../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../../common/decimal';
import { recordAuditLog } from '../../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const transferSchema = z.object({
  fromWarehouseId: z.string().uuid(),
  toWarehouseId: z.string().uuid(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantityRequest: z.number().positive(),
  })).min(1),
});

router.get('/', authorize('stock_transfers:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.stockTransfer.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { fromWarehouse: true, toWarehouse: true, items: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.stockTransfer.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('stock_transfers:create'), async (req, res, next) => {
  try {
    const dto = transferSchema.parse(req.body);
    const orgId = req.user!.orgId;

    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BusinessRuleError('Source and destination warehouses cannot be the same');
    }

    const [fromWh, toWh] = await Promise.all([
      prisma.warehouse.findFirst({ where: { id: dto.fromWarehouseId, organizationId: orgId } }),
      prisma.warehouse.findFirst({ where: { id: dto.toWarehouseId, organizationId: orgId } }),
    ]);
    if (!fromWh) throw new NotFoundError('Source Warehouse', dto.fromWarehouseId);
    if (!toWh) throw new NotFoundError('Destination Warehouse', dto.toWarehouseId);

    const transfer = await prisma.stockTransfer.create({
      data: {
        organizationId: orgId,
        fromWarehouseId: dto.fromWarehouseId,
        toWarehouseId: dto.toWarehouseId,
        notes: dto.notes,
        status: 'PENDING_APPROVAL',
        items: {
          create: dto.items.map((i) => ({
            productId: i.productId,
            quantityRequest: i.quantityRequest,
          })),
        },
      },
      include: { items: true },
    });
    sendCreated(res, transfer, 'Stock transfer request created');
  } catch (e) { next(e); }
});

router.post('/:id/complete', authorize('stock_transfers:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const transfer = await prisma.$transaction(async (tx) => {
      const st = await tx.stockTransfer.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true },
      });
      if (!st) throw new NotFoundError('StockTransfer', req.params.id);
      if (st.status === 'COMPLETED') throw new BusinessRuleError('Transfer is already completed');

      await enforceWarehouseBranchScope(userId, st.fromWarehouseId);

      for (const item of st.items) {
        const srcBalance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.fromWarehouseId } },
        });
        const qty = toDecimal(item.quantityRequest);
        const available = srcBalance
          ? toDecimal(srcBalance.quantityOnHand).minus(toDecimal(srcBalance.quantityReserved))
          : ZERO;

        if (!srcBalance || available.lessThan(qty)) {
          throw new BusinessRuleError(`Insufficient available stock in source warehouse for product ${item.productId}`);
        }

        const newSrcQty = toDecimal(srcBalance.quantityOnHand).minus(qty);
        const srcUpdate = await tx.stockBalance.updateMany({
          where: { id: srcBalance.id, version: srcBalance.version },
          data: { quantityOnHand: newSrcQty, version: { increment: 1 } },
        });
        if (srcUpdate.count === 0) throw new ConflictError('Concurrent stock modification detected');

        const unitCost = toDecimal(srcBalance.averageCost);
        const moveCost = roundMoney(qty.times(unitCost));

        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: item.productId,
            warehouseId: st.fromWarehouseId,
            movementType: 'TRANSFER_OUT',
            referenceType: 'STOCK_TRANSFER',
            referenceId: st.id,
            quantity: qty,
            unitCost,
            totalCost: moveCost,
            runningBalance: newSrcQty,
            createdById: userId,
          },
        });

        const destBalance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.toWarehouseId } },
        });
        const currentDestQty = destBalance ? toDecimal(destBalance.quantityOnHand) : ZERO;
        const currentDestCost = destBalance ? toDecimal(destBalance.averageCost) : ZERO;
        const newDestQty = currentDestQty.plus(qty);
        const newDestAvg = roundMoney(currentDestQty.times(currentDestCost).plus(moveCost).dividedBy(newDestQty));

        await tx.stockBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.toWarehouseId } },
          create: {
            productId: item.productId,
            warehouseId: st.toWarehouseId,
            quantityOnHand: newDestQty,
            averageCost: newDestAvg,
          },
          update: {
            quantityOnHand: newDestQty,
            averageCost: newDestAvg,
            version: { increment: 1 },
          },
        });

        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: item.productId,
            warehouseId: st.toWarehouseId,
            movementType: 'TRANSFER_IN',
            referenceType: 'STOCK_TRANSFER',
            referenceId: st.id,
            quantity: qty,
            unitCost,
            totalCost: moveCost,
            runningBalance: newDestQty,
            createdById: userId,
          },
        });

        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: { quantitySent: qty, quantityReceived: qty },
        });
      }

      const updated = await tx.stockTransfer.update({
        where: { id: st.id },
        data: { status: 'COMPLETED', approvedById: userId, approvedAt: new Date(), transferDate: new Date() },
        include: { items: true },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'COMPLETE_TRANSFER',
          resource: 'stock_transfers',
          resourceId: st.id,
        },
        tx
      );

      return updated;
    });

    sendSuccess(res, transfer, 'Stock transfer completed and ledger posted');
  } catch (e) { next(e); }
});

export default router;
