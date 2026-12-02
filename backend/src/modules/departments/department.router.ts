import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError } from '../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const createDeptSchema = z.object({
  branchId: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().optional(),
  managerId: z.string().uuid().optional(),
});

const updateDeptSchema = z.object({
  name: z.string().min(1).optional(),
  code: z.string().optional(),
  managerId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

router.get('/', authorize('organizations:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const branchId = req.query.branchId as string | undefined;
    const where = {
      branch: { organizationId: req.user!.orgId },
      ...(branchId ? { branchId } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.department.findMany({
        where, skip, take,
        include: { branch: true, manager: { select: { id: true, firstName: true, lastName: true, email: true } } },
        orderBy: { name: 'asc' },
      }),
      prisma.department.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('organizations:update'), async (req, res, next) => {
  try {
    const dto = createDeptSchema.parse(req.body);
    const branch = await prisma.branch.findFirst({
      where: { id: dto.branchId, organizationId: req.user!.orgId },
    });
    if (!branch) throw new NotFoundError('Branch', dto.branchId);
    const dept = await prisma.department.create({ data: dto });
    sendCreated(res, dept, 'Department created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('organizations:update'), async (req, res, next) => {
  try {
    const dto = updateDeptSchema.parse(req.body);
    const existing = await prisma.department.findFirst({
      where: { id: req.params.id, branch: { organizationId: req.user!.orgId } },
    });
    if (!existing) throw new NotFoundError('Department', req.params.id);
    const dept = await prisma.department.update({ where: { id: req.params.id }, data: dto });
    sendSuccess(res, dept, 'Department updated');
  } catch (e) { next(e); }
});

export default router;
