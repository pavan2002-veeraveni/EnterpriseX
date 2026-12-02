import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { BusinessRuleError } from '../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const stockAdjustmentSchema = z.object({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  adjustmentQty: z.number(), // positive or negative
  reason: z.string().min(1),
  unitCost: z.number().min(0).optional()
});

router.get('/balances', authorize('inventory:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const warehouseId = req.query.warehouseId as string;
    const search = req.query.search as string;

    const where: any = { product: { organizationId: orgId, deletedAt: null } };
    if (warehouseId) where.warehouseId = warehouseId;
    if (search) {
      where.product.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.stockBalance.findMany({
        where, skip, take,
        include: { product: true, warehouse: true },
        orderBy: { product: { name: 'asc' } }
      }),
      prisma.stockBalance.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/alerts/low-stock', authorize('inventory:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const products = await prisma.product.findMany({
      where: { organizationId: orgId, deletedAt: null },
      include: { stockBalances: { include: { warehouse: true } } }
    });

    const lowStockItems = products.filter(p => {
      const totalOnHand = p.stockBalances.reduce((sum, b) => sum + Number(b.quantityOnHand), 0);
      return totalOnHand <= Number(p.reorderLevel);
    }).map(p => ({
      product: p,
      totalOnHand: p.stockBalances.reduce((sum, b) => sum + Number(b.quantityOnHand), 0),
      reorderLevel: Number(p.reorderLevel)
    }));

    sendSuccess(res, lowStockItems);
  } catch (e) { next(e); }
});

router.post('/adjust', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const dto = stockAdjustmentSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const result = await prisma.$transaction(async (tx) => {
      const balance = await tx.stockBalance.findUnique({
        where: { productId_warehouseId: { productId: dto.productId, warehouseId: dto.warehouseId } }
      });

      const currentQty = balance ? Number(balance.quantityOnHand) : 0;
      const newQty = currentQty + dto.adjustmentQty;
      if (newQty < 0) {
        throw new BusinessRuleError(`Stock adjustment cannot result in negative stock. Current: ${currentQty}, Requested change: ${dto.adjustmentQty}`);
      }

      const cost = dto.unitCost || (balance ? Number(balance.averageCost) : 0);

      const updated = await tx.stockBalance.upsert({
        where: { productId_warehouseId: { productId: dto.productId, warehouseId: dto.warehouseId } },
        create: {
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          quantityOnHand: newQty,
          averageCost: cost
        },
        update: {
          quantityOnHand: newQty,
          version: { increment: 1 }
        }
      });

      await tx.stockMovement.create({
        data: {
          organizationId: orgId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          movementType: dto.adjustmentQty > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
          referenceType: 'MANUAL_ADJUSTMENT',
          quantity: Math.abs(dto.adjustmentQty),
          unitCost: cost,
          totalCost: Math.abs(dto.adjustmentQty) * cost,
          runningBalance: newQty,
          notes: dto.reason,
          createdById: userId
        }
      });

      return updated;
    });

    sendSuccess(res, result, 'Stock adjusted successfully');
  } catch (e) { next(e); }
});

export default router;
