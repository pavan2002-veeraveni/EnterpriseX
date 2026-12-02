import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated } from '../../../common/response';
import { prisma } from '../../../database/client';
import { NotFoundError } from '../../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const periodSchema = z.object({
  name: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
});

router.get('/', authorize('accounts:read'), async (req, res, next) => {
  try {
    const periods = await prisma.financialPeriod.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { startDate: 'desc' },
    });
    sendSuccess(res, periods);
  } catch (e) { next(e); }
});

router.post('/', authorize('accounts:update'), async (req, res, next) => {
  try {
    const dto = periodSchema.parse(req.body);
    const period = await prisma.financialPeriod.create({
      data: {
        organizationId: req.user!.orgId,
        name: dto.name,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        status: 'OPEN',
      },
    });
    sendCreated(res, period, 'Financial period opened');
  } catch (e) { next(e); }
});

router.patch('/:id/close', authorize('accounts:update'), async (req, res, next) => {
  try {
    const existing = await prisma.financialPeriod.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
    });
    if (!existing) throw new NotFoundError('FinancialPeriod', req.params.id);
    const period = await prisma.financialPeriod.update({
      where: { id: existing.id },
      data: { status: 'CLOSED', closedAt: new Date(), closedById: req.user!.sub },
    });
    sendSuccess(res, period, 'Financial period closed');
  } catch (e) { next(e); }
});

export default router;
