import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';

const router = Router();
router.use(authenticate);

router.get('/', authorize('customers:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const search = req.query.search as string;
    const orgId = req.user!.orgId;
    const where: any = { organizationId: orgId, deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.customer.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
      prisma.customer.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('customers:read'), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
      include: {
        salesOrders: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: { id: true, soNumber: true, status: true, totalAmount: true, createdAt: true },
        },
      },
    });
    if (!customer) throw new NotFoundError('Customer', req.params.id);
    sendSuccess(res, customer);
  } catch (e) { next(e); }
});

router.post('/', authorize('customers:create'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const existing = await prisma.customer.findFirst({
      where: { organizationId: orgId, code: req.body.code, deletedAt: null },
    });
    if (existing) throw new ConflictError(`Customer with code '${req.body.code}' already exists`);
    const customer = await prisma.customer.create({
      data: { ...req.body, organizationId: orgId },
    });
    sendCreated(res, customer, 'Customer created successfully');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('customers:update'), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
    });
    if (!customer) throw new NotFoundError('Customer', req.params.id);
    const updated = await prisma.customer.update({ where: { id: req.params.id }, data: req.body });
    sendSuccess(res, updated, 'Customer updated');
  } catch (e) { next(e); }
});

export default router;
