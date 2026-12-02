import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize, enforceApprovalLimit } from '../../middleware/authorize';
import { sendSuccess, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, BusinessRuleError } from '../../common/errors';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const approvalActionSchema = z.object({
  action: z.enum(['APPROVED', 'REJECTED', 'COMMENTED']),
  comments: z.string().optional(),
});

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
          salesOrder: { include: { customer: true } },
          invoice: true,
          actions: { include: { approver: { select: { id: true, firstName: true, lastName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.approvalRequest.count({ where: { organizationId: orgId, status: 'PENDING' } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/:id/action', authorize('approvals:approve'), async (req, res, next) => {
  try {
    const { action, comments } = approvalActionSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const approvalReq = await prisma.approvalRequest.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!approvalReq) throw new NotFoundError('ApprovalRequest', req.params.id);
    if (approvalReq.status !== 'PENDING') {
      throw new BusinessRuleError('Approval request is no longer pending');
    }

    if (action === 'APPROVED' && approvalReq.amount) {
      await enforceApprovalLimit(userId, approvalReq.referenceType, approvalReq.amount.toString());
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.approvalAction.create({
        data: {
          approvalRequestId: approvalReq.id,
          approverId: userId,
          action,
          comments,
          stepNumber: approvalReq.currentStep,
        },
      });

      if (action === 'COMMENTED') {
        return approvalReq;
      }

      const newStatus = action === 'APPROVED' ? 'APPROVED' : 'REJECTED';

      if (approvalReq.purchaseOrderId) {
        await tx.purchaseOrder.update({
          where: { id: approvalReq.purchaseOrderId },
          data: {
            status: newStatus,
            ...(action === 'APPROVED' ? { approvedById: userId, approvedAt: new Date() } : {}),
          },
        });
      }
      if (approvalReq.purchaseRequisitionId) {
        await tx.purchaseRequisition.update({
          where: { id: approvalReq.purchaseRequisitionId },
          data: { status: newStatus },
        });
      }
      if (approvalReq.salesOrderId) {
        await tx.salesOrder.update({
          where: { id: approvalReq.salesOrderId },
          data: {
            status: newStatus,
            ...(action === 'APPROVED' ? { approvedById: userId, approvedAt: new Date() } : {}),
          },
        });
      }
      if (approvalReq.invoiceId) {
        await tx.invoice.update({
          where: { id: approvalReq.invoiceId },
          data: { status: action === 'APPROVED' ? 'APPROVED' : 'CANCELLED' },
        });
      }

      const resReq = await tx.approvalRequest.update({
        where: { id: approvalReq.id },
        data: { status: newStatus },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: `APPROVAL_${action}`,
          resource: 'approvals',
          resourceId: approvalReq.id,
          newValues: { referenceType: approvalReq.referenceType, comments },
        },
        tx
      );

      return resReq;
    });

    sendSuccess(res, updated, `Approval request ${action.toLowerCase()}`);
  } catch (e) { next(e); }
});

export default router;
