import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated } from '../../../common/response';
import { prisma } from '../../../database/client';

const router = Router();
router.use(authenticate);

router.get('/', authorize('accounts:read'), async (req, res, next) => {
  try {
    const periods = await prisma.financialPeriod.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { startDate: 'desc' }
    });
    sendSuccess(res, periods);
  } catch (e) { next(e); }
});

router.post('/', authorize('accounts:update'), async (req, res, next) => {
  try {
    const { name, startDate, endDate } = req.body;
    const period = await prisma.financialPeriod.create({
      data: {
        organizationId: req.user!.orgId,
        name,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        status: 'OPEN'
      }
    });
    sendCreated(res, period, 'Financial period opened');
  } catch (e) { next(e); }
});

router.patch('/:id/close', authorize('accounts:update'), async (req, res, next) => {
  try {
    const period = await prisma.financialPeriod.update({
      where: { id: req.params.id },
      data: { status: 'CLOSED', closedAt: new Date(), closedById: req.user!.sub }
    });
    sendSuccess(res, period, 'Financial period closed');
  } catch (e) { next(e); }
});

export default router;
