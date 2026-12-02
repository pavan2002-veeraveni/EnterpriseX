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

const createProductSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  unitOfMeasure: z.string().default('EA'),
  standardCost: z.number().min(0).default(0),
  sellingPrice: z.number().min(0).default(0),
  reorderLevel: z.number().min(0).default(0),
  reorderQty: z.number().min(0).default(0),
  taxable: z.boolean().default(true),
});

const updateProductSchema = createProductSchema.omit({ sku: true }).partial().extend({
  isActive: z.boolean().optional(),
});

const categorySchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1).optional(),
  description: z.string().optional(),
  parentId: z.string().uuid().optional(),
});

router.get('/categories', authorize('products:read'), async (req, res, next) => {
  try {
    const categories = await prisma.productCategory.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { name: 'asc' },
    });
    sendSuccess(res, categories);
  } catch (e) { next(e); }
});

router.post('/categories', authorize('products:create'), async (req, res, next) => {
  try {
    const dto = categorySchema.parse(req.body);
    const cat = await prisma.productCategory.create({
      data: { ...dto, organizationId: req.user!.orgId },
    });
    sendCreated(res, cat, 'Product category created');
  } catch (e) { next(e); }
});

router.get('/', authorize('products:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const search = req.query.search as string | undefined;
    const categoryId = req.query.categoryId as string | undefined;
    const orgId = req.user!.orgId;

    const where: Record<string, unknown> = { organizationId: orgId, deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (categoryId) where.categoryId = categoryId;

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where, skip, take,
        include: {
          category: true,
          stockBalances: { select: { quantityOnHand: true, quantityReserved: true, warehouseId: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.product.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('products:read'), async (req, res, next) => {
  try {
    const product = await prisma.product.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
      include: { category: true, stockBalances: { include: { warehouse: true } } },
    });
    if (!product) throw new NotFoundError('Product', req.params.id);
    sendSuccess(res, product);
  } catch (e) { next(e); }
});

router.post('/', authorize('products:create'), async (req, res, next) => {
  try {
    const dto = createProductSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const existing = await prisma.product.findUnique({
      where: { organizationId_sku: { organizationId: orgId, sku: dto.sku } },
    });
    if (existing) throw new ConflictError(`Product with SKU '${dto.sku}' already exists`);

    const product = await prisma.product.create({
      data: { ...dto, organizationId: orgId },
    });
    sendCreated(res, product, 'Product created successfully');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('products:update'), async (req, res, next) => {
  try {
    const dto = updateProductSchema.parse(req.body);
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
    });
    if (!existing) throw new NotFoundError('Product', req.params.id);
    const product = await prisma.product.update({
      where: { id: req.params.id },
      data: dto,
    });
    sendSuccess(res, product, 'Product updated');
  } catch (e) { next(e); }
});

export default router;
