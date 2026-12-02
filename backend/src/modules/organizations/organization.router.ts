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
    const [items, total] = await Promise.all([
      prisma.organization.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
      prisma.organization.count()
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('organizations:read'), async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({
      where: { id: req.params.id },
      include: { branches: true, warehouses: true }
    });
    if (!org) throw new NotFoundError('Organization', req.params.id);
    sendSuccess(res, org);
  } catch (e) { next(e); }
});

router.post('/', authorize('organizations:create'), async (req, res, next) => {
  try {
    const { name, code, taxId, address, phone, email, currency } = req.body;
    const existing = await prisma.organization.findUnique({ where: { code } });
    if (existing) throw new ConflictError(`Organization with code '${code}' already exists`);
    const org = await prisma.organization.create({
      data: { name, code, taxId, address, phone, email, currency: currency || 'USD' }
    });
    sendCreated(res, org, 'Organization created');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('organizations:update'), async (req, res, next) => {
  try {
    const org = await prisma.organization.update({
      where: { id: req.params.id },
      data: req.body
    });
    sendSuccess(res, org, 'Organization updated');
  } catch (e) { next(e); }
});

export default router;
