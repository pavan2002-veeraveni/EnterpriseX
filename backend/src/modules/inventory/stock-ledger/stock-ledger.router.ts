import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';

const router = Router();
router.use(authenticate);

router.get('/', authorize('inventory:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const { productId, warehouseId, movementType, startDate, endDate } = req.query;

    const where: any = { organizationId: orgId };
    if (productId) where.productId = productId as string;
    if (warehouseId) where.warehouseId = warehouseId as string;
    if (movementType) where.movementType = movementType as any;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const [items, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where, skip, take,
        include: {
          product: { select: { sku: true, name: true } },
          warehouse: { select: { name: true, code: true } },
          createdBy: { select: { firstName: true, lastName: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.stockMovement.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

export default router;
