import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';

const router = Router();
router.use(authenticate);

router.get('/', authorize('organizations:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.branch.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { departments: true, warehouses: true },
        orderBy: { name: 'asc' }
      }),
      prisma.branch.count({ where: { organizationId: orgId } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('organizations:read'), async (req, res, next) => {
  try {
    const branch = await prisma.branch.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { departments: true, warehouses: true }
    });
    if (!branch) throw new NotFoundError('Branch', req.params.id);
    sendSuccess(res, branch);
  } catch (e) { next(e); }
});

router.post('/', authorize('organizations:update'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const { name, code, address, phone } = req.body;
    const existing = await prisma.branch.findUnique({
      where: { organizationId_code: { organizationId: orgId, code } }
    });
    if (existing) throw new ConflictError(`Branch with code '${code}' exists`);
    const branch = await prisma.branch.create({
      data: { organizationId: orgId, name, code, address, phone }
    });
    sendCreated(res, branch, 'Branch created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('organizations:update'), async (req, res, next) => {
  try {
    const branch = await prisma.branch.update({
      where: { id: req.params.id },
      data: req.body
    });
    sendSuccess(res, branch, 'Branch updated');
  } catch (e) { next(e); }
});

export default router;
