import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';

const router = Router();
router.use(authenticate);

router.get('/', authorize('organizations:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const branchId = req.query.branchId as string;
    const where = branchId ? { branchId } : {};
    const [items, total] = await Promise.all([
      prisma.department.findMany({
        where, skip, take,
        include: { branch: true, manager: { select: { id: true, firstName: true, lastName: true, email: true } } },
        orderBy: { name: 'asc' }
      }),
      prisma.department.count({ where })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('organizations:update'), async (req, res, next) => {
  try {
    const { branchId, name, code, managerId } = req.body;
    const dept = await prisma.department.create({
      data: { branchId, name, code, managerId }
    });
    sendCreated(res, dept, 'Department created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('organizations:update'), async (req, res, next) => {
  try {
    const dept = await prisma.department.update({
      where: { id: req.params.id },
      data: req.body
    });
    sendSuccess(res, dept, 'Department updated');
  } catch (e) { next(e); }
});

export default router;
