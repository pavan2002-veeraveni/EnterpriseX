import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, AuthorizationError } from '../../common/errors';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const updateOrgSchema = z.object({
  name: z.string().min(1).optional(),
  taxId: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  website: z.string().optional(),
  currency: z.string().min(3).max(3).optional(),
  address: z.record(z.unknown()).optional(),
});

router.get('/', authorize('organizations:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.organization.findMany({ where: { id: orgId }, skip, take }),
      prisma.organization.count({ where: { id: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('organizations:read'), async (req, res, next) => {
  try {
    if (req.params.id !== req.user!.orgId) {
      throw new AuthorizationError('Access to another organization is not permitted');
    }
    const org = await prisma.organization.findUnique({
      where: { id: req.params.id },
      include: { branches: true, warehouses: true },
    });
    if (!org) throw new NotFoundError('Organization', req.params.id);
    sendSuccess(res, org);
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('organizations:update'), async (req, res, next) => {
  try {
    if (req.params.id !== req.user!.orgId) {
      throw new AuthorizationError('Cannot modify another organization');
    }
    const dto = updateOrgSchema.parse(req.body);
    const org = await prisma.organization.update({
      where: { id: req.params.id },
      data: dto as Record<string, unknown>,
    });
    await recordAuditLog({
      organizationId: req.user!.orgId,
      userId: req.user!.sub,
      action: 'UPDATE',
      resource: 'organizations',
      resourceId: org.id,
      newValues: dto as Record<string, unknown>,
    });
    sendSuccess(res, org, 'Organization updated');
  } catch (e) { next(e); }
});

export default router;
