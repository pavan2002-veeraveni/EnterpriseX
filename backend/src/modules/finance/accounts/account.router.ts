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

const taxSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  rate: z.number().min(0).max(1),
  taxType: z.string().default('VAT'),
  isDefault: z.boolean().default(false),
});

router.get('/taxes', authorize('accounts:read'), async (req, res, next) => {
  try {
    const taxes = await prisma.taxConfiguration.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { code: 'asc' },
    });
    sendSuccess(res, taxes);
  } catch (e) { next(e); }
});

router.post('/taxes', authorize('accounts:create'), async (req, res, next) => {
  try {
    const dto = taxSchema.parse(req.body);
    const tax = await prisma.taxConfiguration.create({
      data: { ...dto, organizationId: req.user!.orgId },
    });
    sendCreated(res, tax, 'Tax configuration created');
  } catch (e) { next(e); }
});

router.get('/', authorize('accounts:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId },
      orderBy: { code: 'asc' },
      include: { children: true },
    });
    sendSuccess(res, accounts);
  } catch (e) { next(e); }
});

router.post('/', authorize('accounts:create'), async (req, res, next) => {
  try {
    const dto = accountSchema.parse(req.body);
    const orgId = req.user!.orgId;

    const existing = await prisma.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId: orgId, code: dto.code } },
    });
    if (existing) throw new ConflictError(`Account with code '${dto.code}' exists`);

    const acc = await prisma.chartOfAccount.create({
      data: { ...dto, organizationId: orgId },
    });
    sendCreated(res, acc, 'Account created');
  } catch (e) { next(e); }
});

export default router;
