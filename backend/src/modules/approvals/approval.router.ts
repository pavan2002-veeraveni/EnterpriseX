import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError } from '../../common/errors';

const router = Router();
router.use(authenticate);

router.get('/pending', authorize('approvals:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;

    const [items, total] = await Promise.all([
      prisma.approvalRequest.findMany({
        where: { organizationId: orgId, status: 'PENDING' },
        skip, take,
        include: {
          purchaseOrder: { include: { vendor: true } },
          purchaseRequisition: true,
          salesOrder: true,
          invoice: true,
          actions: { include: { approver: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.approvalRequest.count({ where: { organizationId: orgId, status: 'PENDING' } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/:id/action', authorize('approvals:approve'), async (req, res, next) => {
  try {
    const { action, comments } = req.body; // APPROVED or REJECTED
    const userId = req.user!.sub;

    const approvalReq = await prisma.approvalRequest.findUnique({ where: { id: req.params.id } });
    if (!approvalReq) throw new NotFoundError('ApprovalRequest', req.params.id);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.approvalAction.create({
        data: {
          approvalRequestId: approvalReq.id,
          approverId: userId,
          action,
          comments,
          stepNumber: approvalReq.currentStep
        }
      });

      return tx.approvalRequest.update({
        where: { id: approvalReq.id },
        data: { status: action === 'APPROVED' ? 'APPROVED' : 'REJECTED' }
      });
    });

    sendSuccess(res, updated, `Approval request ${action.toLowerCase()}`);
  } catch (e) { next(e); }
});

export default router;
