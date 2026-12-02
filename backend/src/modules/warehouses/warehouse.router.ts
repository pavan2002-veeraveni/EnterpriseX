import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const createWhSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  branchId: z.string().uuid().optional(),
  address: z.record(z.unknown()).optional(),
});

const updateWhSchema = createWhSchema.partial().extend({
  isActive: z.boolean().optional(),
});

router.get('/', authorize('inventory:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.warehouse.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { branch: true },
        orderBy: { name: 'asc' },
      }),
      prisma.warehouse.count({ where: { organizationId: orgId } }),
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
        stockBalances: { include: { product: true }, take: 50 },
      },
    });
    if (!wh) throw new NotFoundError('Warehouse', req.params.id);
    sendSuccess(res, wh);
  } catch (e) { next(e); }
});

router.post('/', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const dto = createWhSchema.parse(req.body);
    if (dto.branchId) {
      const branch = await prisma.branch.findFirst({ where: { id: dto.branchId, organizationId: orgId } });
      if (!branch) throw new NotFoundError('Branch', dto.branchId);
    }
    const existing = await prisma.warehouse.findUnique({
      where: { organizationId_code: { organizationId: orgId, code: dto.code } },
    });
    if (existing) throw new ConflictError(`Warehouse with code '${dto.code}' exists`);
    const wh = await prisma.warehouse.create({
      data: { organizationId: orgId, ...dto, address: dto.address as object | undefined },
    });
    sendCreated(res, wh, 'Warehouse created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('inventory:adjust'), async (req, res, next) => {
  try {
    const dto = updateWhSchema.parse(req.body);
    const existing = await prisma.warehouse.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
    });
    if (!existing) throw new NotFoundError('Warehouse', req.params.id);
    const wh = await prisma.warehouse.update({
      where: { id: req.params.id },
      data: dto as Record<string, unknown>,
    });
    sendSuccess(res, wh, 'Warehouse updated');
  } catch (e) { next(e); }
});

export default router;
