import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize, enforceWarehouseBranchScope } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../common/decimal';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const stockAdjustmentSchema = z.object({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  adjustmentQty: z.number().refine((v) => v !== 0, 'Adjustment quantity cannot be zero'),
  reason: z.string().min(1),
  unitCost: z.number().min(0).optional(),
});

router.get('/balances', authorize('inventory:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const warehouseId = req.query.warehouseId as string | undefined;
    const search = req.query.search as string | undefined;

    const where: Record<string, unknown> = {
      product: {
        organizationId: orgId,
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { sku: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      ...(warehouseId ? { warehouseId } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.stockBalance.findMany({
        where, skip, take,
        include: { product: true, warehouse: true },
        orderBy: { product: { name: 'asc' } },
      }),
      prisma.stockBalance.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/alerts/low-stock', authorize('inventory:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const products = await prisma.product.findMany({
      where: { organizationId: orgId, deletedAt: null },
      include: { stockBalances: { include: { warehouse: true } } },
    });

    const lowStockItems = products
      .map((p) => {
        const totalOnHand = p.stockBalances.reduce((sum, b) => sum.plus(toDecimal(b.quantityOnHand)), ZERO);
        return { product: p, totalOnHand, reorderLevel: toDecimal(p.reorderLevel) };
      })
      .filter((x) => x.totalOnHand.lessThanOrEqualTo(x.reorderLevel))
      .map((x) => ({
        product: x.product,
        totalOnHand: x.totalOnHand.toNumber(),
        reorderLevel: x.reorderLevel.toNumber(),
      }));

    sendSuccess(res, lowStockItems);
  } catch (e) { next(e); }
});

router.post('/adjust', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const dto = stockAdjustmentSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    await enforceWarehouseBranchScope(userId, dto.warehouseId);

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: dto.productId, organizationId: orgId, deletedAt: null },
      });
      if (!product) throw new NotFoundError('Product', dto.productId);

      const balance = await tx.stockBalance.findUnique({
        where: { productId_warehouseId: { productId: dto.productId, warehouseId: dto.warehouseId } },
      });

      const currentQty = balance ? toDecimal(balance.quantityOnHand) : ZERO;
      const delta = toDecimal(dto.adjustmentQty);
      const newQty = currentQty.plus(delta);
      if (newQty.lessThan(ZERO)) {
        throw new BusinessRuleError(
          `Stock adjustment cannot result in negative stock. Current: ${currentQty.toFixed(4)}, Requested change: ${delta.toFixed(4)}`
        );
      }

      const cost = dto.unitCost !== undefined ? toDecimal(dto.unitCost) : balance ? toDecimal(balance.averageCost) : toDecimal(product.standardCost);

      let updated;
      if (balance) {
        const resUpdate = await tx.stockBalance.updateMany({
          where: { id: balance.id, version: balance.version },
          data: { quantityOnHand: newQty, version: { increment: 1 } },
        });
        if (resUpdate.count === 0) {
          throw new ConflictError('Concurrent stock modification detected; please retry');
        }
        updated = await tx.stockBalance.findUnique({ where: { id: balance.id } });
      } else {
        updated = await tx.stockBalance.create({
          data: {
            productId: dto.productId,
            warehouseId: dto.warehouseId,
            quantityOnHand: newQty,
            averageCost: cost,
          },
        });
      }

      const absQty = delta.abs();
      await tx.stockMovement.create({
        data: {
          organizationId: orgId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          movementType: delta.greaterThan(ZERO) ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
          referenceType: 'MANUAL_ADJUSTMENT',
          quantity: absQty,
          unitCost: cost,
          totalCost: roundMoney(absQty.times(cost)),
          runningBalance: newQty,
          notes: dto.reason,
          createdById: userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'STOCK_ADJUSTMENT',
          resource: 'inventory',
          resourceId: dto.productId,
          newValues: { warehouseId: dto.warehouseId, adjustmentQty: dto.adjustmentQty, reason: dto.reason },
        },
        tx
      );

      return updated;
    });

    sendSuccess(res, result, 'Stock adjusted successfully');
  } catch (e) { next(e); }
});

export default router;
