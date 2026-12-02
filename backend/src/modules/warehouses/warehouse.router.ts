import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';

const router = Router();
router.use(authenticate);

router.get('/', authorize('inventory:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.warehouse.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { branch: true },
        orderBy: { name: 'asc' }
      }),
      prisma.warehouse.count({ where: { organizationId: orgId } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('inventory:read'), async (req, res, next) => {
  try {
    const wh = await prisma.warehouse.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: {
        branch: true,
        stockBalances: {
          include: { product: true },
          take: 50
        }
      }
    });
    if (!wh) throw new NotFoundError('Warehouse', req.params.id);
    sendSuccess(res, wh);
  } catch (e) { next(e); }
});

router.post('/', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const { name, code, branchId, address } = req.body;
    const existing = await prisma.warehouse.findUnique({
      where: { organizationId_code: { organizationId: orgId, code } }
    });
    if (existing) throw new ConflictError(`Warehouse with code '${code}' exists`);
    const wh = await prisma.warehouse.create({
      data: { organizationId: orgId, name, code, branchId, address }
    });
    sendCreated(res, wh, 'Warehouse created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const wh = await prisma.warehouse.update({
      where: { id: req.params.id },
      data: req.body
    });
    sendSuccess(res, wh, 'Warehouse updated');
  } catch (e) { next(e); }
});

export default router;
