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

const transferSchema = z.object({
  fromWarehouseId: z.string().uuid(),
  toWarehouseId: z.string().uuid(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantityRequest: z.number().positive(),
  })).min(1)
});

router.get('/', authorize('stock_transfers:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.stockTransfer.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: {
          fromWarehouse: true,
          toWarehouse: true,
          items: true
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.stockTransfer.count({ where: { organizationId: orgId } })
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

    const transfer = await prisma.stockTransfer.create({
      data: {
        organizationId: orgId,
        fromWarehouseId: dto.fromWarehouseId,
        toWarehouseId: dto.toWarehouseId,
        notes: dto.notes,
        status: 'PENDING_APPROVAL',
        items: {
          create: dto.items.map(i => ({
            productId: i.productId,
            quantityRequest: i.quantityRequest,
          }))
        }
      },
      include: { items: true }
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
        include: { items: true }
      });
      if (!st) throw new NotFoundError('StockTransfer', req.params.id);
      if (st.status === 'COMPLETED') throw new BusinessRuleError('Transfer is already completed');

      for (const item of st.items) {
        // 1. Deduct from source warehouse
        const srcBalance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.fromWarehouseId } }
        });
        const qty = Number(item.quantityRequest);
        if (!srcBalance || Number(srcBalance.quantityOnHand) < qty) {
          throw new BusinessRuleError(`Insufficient stock in source warehouse for product ${item.productId}`);
        }

        const newSrcQty = Number(srcBalance.quantityOnHand) - qty;
        await tx.stockBalance.update({
          where: { id: srcBalance.id },
          data: { quantityOnHand: newSrcQty }
        });

        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: item.productId,
            warehouseId: st.fromWarehouseId,
            movementType: 'TRANSFER_OUT',
            referenceType: 'STOCK_TRANSFER',
            referenceId: st.id,
            quantity: qty,
            unitCost: srcBalance.averageCost,
            totalCost: qty * Number(srcBalance.averageCost),
            runningBalance: newSrcQty,
            createdById: userId
          }
        });

        // 2. Add to destination warehouse
        const destBalance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.toWarehouseId } }
        });
        const currentDestQty = destBalance ? Number(destBalance.quantityOnHand) : 0;
        const newDestQty = currentDestQty + qty;

        await tx.stockBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: st.toWarehouseId } },
          create: {
            productId: item.productId,
            warehouseId: st.toWarehouseId,
            quantityOnHand: newDestQty,
            averageCost: srcBalance.averageCost
          },
          update: {
            quantityOnHand: newDestQty
          }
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
            unitCost: srcBalance.averageCost,
            totalCost: qty * Number(srcBalance.averageCost),
            runningBalance: newDestQty,
            createdById: userId
          }
        });
      }

      return tx.stockTransfer.update({
        where: { id: st.id },
        data: { status: 'COMPLETED', approvedById: userId, approvedAt: new Date(), transferDate: new Date() }
      });
    });

    sendSuccess(res, transfer, 'Stock transfer completed and ledger posted');
  } catch (e) { next(e); }
});

export default router;
