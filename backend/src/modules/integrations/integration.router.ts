import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { addJob, QUEUE_NAMES } from '../../jobs/queue';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const mockEmailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

router.get('/logs', authorize('reports:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.integrationLog.findMany({
        where: { organizationId: orgId },
        skip, take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.integrationLog.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/notifications/email', authorize('reports:read'), async (req, res, next) => {
  try {
    const dto = mockEmailSchema.parse(req.body);
    const orgId = req.user!.orgId;

    await addJob(QUEUE_NAMES.NOTIFICATIONS, 'SEND_EMAIL', { ...dto, organizationId: orgId });
    const log = await prisma.integrationLog.create({
      data: {
        organizationId: orgId,
        integration: 'MOCK_SMTP_EMAIL',
        direction: 'OUTBOUND',
        payload: dto,
        response: { status: 'queued_mock' },
        statusCode: 202,
        success: true,
      },
    });
    sendSuccess(res, log, 'Email notification queued (mock/sandbox integration)');
  } catch (e) { next(e); }
});

export default router;
