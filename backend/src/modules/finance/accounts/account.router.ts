import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated } from '../../../common/response';
import { prisma } from '../../../database/client';
import { ConflictError } from '../../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const accountSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  accountType: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  normalBalance: z.enum(['DEBIT', 'CREDIT']),
  parentId: z.string().uuid().optional(),
  description: z.string().optional(),
});

router.get('/', authorize('accounts:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId },
      orderBy: { code: 'asc' },
      include: { children: true }
    });
    sendSuccess(res, accounts);
  } catch (e) { next(e); }
});

router.post('/', authorize('accounts:create'), async (req, res, next) => {
  try {
    const dto = accountSchema.parse(req.body);
    const orgId = req.user!.orgId;

    const existing = await prisma.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId: orgId, code: dto.code } }
    });
    if (existing) throw new ConflictError(`Account with code '${dto.code}' exists`);

    const acc = await prisma.chartOfAccount.create({
      data: { ...dto, organizationId: orgId }
    });
    sendCreated(res, acc, 'Account created');
  } catch (e) { next(e); }
});

export default router;
