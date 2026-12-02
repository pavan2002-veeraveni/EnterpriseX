import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { z } from 'zod';
import { NotFoundError, ConflictError } from '../../common/errors';
import { recordAuditLog } from '../../common/audit';

const router = Router();
router.use(authenticate);

const createVendorSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  taxId: z.string().optional(),
  paymentTerms: z.number().int().min(0).default(30),
  creditLimit: z.number().min(0).optional(),
  currency: z.string().default('USD'),
  website: z.string().optional(),
  notes: z.string().optional(),
  contacts: z.array(z.object({
    name: z.string().min(1),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    position: z.string().optional(),
    isPrimary: z.boolean().default(false),
  })).optional(),
});

const updateVendorSchema = createVendorSchema.omit({ code: true, contacts: true }).partial().extend({
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'BLACKLISTED']).optional(),
});

router.get('/', authorize('vendors:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const search = req.query.search as string | undefined;
    const status = req.query.status as string | undefined;
    const orgId = req.user!.orgId;

    const where: Record<string, unknown> = { organizationId: orgId, deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.vendor.findMany({
        where, skip, take,
        include: { contacts: { where: { isPrimary: true }, take: 1 } },
        orderBy: { name: 'asc' },
      }),
      prisma.vendor.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('vendors:read'), async (req, res, next) => {
  try {
    const vendor = await prisma.vendor.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
      include: {
        contacts: true,
        addresses: true,
        documents: true,
        purchaseOrders: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: { id: true, poNumber: true, status: true, totalAmount: true, createdAt: true },
        },
      },
    });
    if (!vendor) throw new NotFoundError('Vendor', req.params.id);
    sendSuccess(res, vendor);
  } catch (e) { next(e); }
});

router.post('/', authorize('vendors:create'), async (req, res, next) => {
  try {
    const dto = createVendorSchema.parse(req.body);
    const orgId = req.user!.orgId;

    const existing = await prisma.vendor.findFirst({
      where: { organizationId: orgId, code: dto.code, deletedAt: null },
    });
    if (existing) throw new ConflictError(`Vendor with code '${dto.code}' already exists`);

    const vendor = await prisma.vendor.create({
      data: {
        organizationId: orgId,
        name: dto.name,
        code: dto.code,
        taxId: dto.taxId,
        paymentTerms: dto.paymentTerms,
        creditLimit: dto.creditLimit,
        currency: dto.currency,
        website: dto.website,
        notes: dto.notes,
        ...(dto.contacts && { contacts: { create: dto.contacts } }),
      },
      include: { contacts: true },
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.user!.sub,
      action: 'CREATE',
      resource: 'vendors',
      resourceId: vendor.id,
      newValues: { code: vendor.code, name: vendor.name },
    });

    sendCreated(res, vendor, 'Vendor created successfully');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('vendors:update'), async (req, res, next) => {
  try {
    const dto = updateVendorSchema.parse(req.body);
    const vendor = await prisma.vendor.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundError('Vendor', req.params.id);
    const updated = await prisma.vendor.update({ where: { id: req.params.id }, data: dto });
    await recordAuditLog({
      organizationId: req.user!.orgId,
      userId: req.user!.sub,
      action: 'UPDATE',
      resource: 'vendors',
      resourceId: vendor.id,
      newValues: dto as Record<string, unknown>,
    });
    sendSuccess(res, updated, 'Vendor updated');
  } catch (e) { next(e); }
});

router.patch('/:id/deactivate', authorize('vendors:update'), async (req, res, next) => {
  try {
    const vendor = await prisma.vendor.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundError('Vendor', req.params.id);
    await prisma.vendor.update({ where: { id: req.params.id }, data: { status: 'INACTIVE' } });
    await recordAuditLog({
      organizationId: req.user!.orgId,
      userId: req.user!.sub,
      action: 'DEACTIVATE',
      resource: 'vendors',
      resourceId: vendor.id,
    });
    sendSuccess(res, null, 'Vendor deactivated');
  } catch (e) { next(e); }
});

export default router;
