import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, BusinessRuleError } from '../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const paymentSchema = z.object({
  paymentNumber: z.string().min(1),
  paymentType: z.enum(['INCOMING', 'OUTGOING']),
  vendorId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  amount: z.number().positive(),
  paymentMethod: z.string().default('BANK_TRANSFER'),
  reference: z.string().optional(),
  notes: z.string().optional(),
  allocations: z.array(z.object({
    invoiceId: z.string().uuid(),
    amount: z.number().positive(),
  })).min(1)
});

router.get('/', authorize('payments:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { allocations: { include: { invoice: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.payment.count({ where: { organizationId: orgId } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('payments:create'), async (req, res, next) => {
  try {
    const dto = paymentSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const idempotencyKey = req.headers['x-idempotency-key'] as string;

    const totalAllocated = dto.allocations.reduce((s, a) => s + a.amount, 0);
    if (Math.abs(totalAllocated - dto.amount) > 0.01) {
      throw new BusinessRuleError('Sum of allocations must equal payment total amount');
    }

    const payment = await prisma.$transaction(async (tx) => {
      // 1. Create payment
      const p = await tx.payment.create({
        data: {
          organizationId: orgId,
          paymentNumber: dto.paymentNumber,
          paymentType: dto.paymentType,
          vendorId: dto.vendorId,
          customerId: dto.customerId,
          amount: dto.amount,
          paymentMethod: dto.paymentMethod,
          reference: dto.reference,
          notes: dto.notes,
          status: 'POSTED',
          idempotencyKey,
          allocations: {
            create: dto.allocations.map(a => ({
              invoiceId: a.invoiceId,
              amount: a.amount
            }))
          }
        },
        include: { allocations: true }
      });

      // 2. Update each invoice's paid amount & status
      for (const alloc of dto.allocations) {
        const inv = await tx.invoice.findUnique({ where: { id: alloc.invoiceId } });
        if (!inv) throw new NotFoundError('Invoice', alloc.invoiceId);

        const newPaid = Number(inv.paidAmount) + alloc.amount;
        const total = Number(inv.totalAmount);
        const newStatus = newPaid >= total ? 'PAID' : 'PARTIALLY_PAID';

        await tx.invoice.update({
          where: { id: inv.id },
          data: { paidAmount: newPaid, status: newStatus }
        });
      }

      return p;
    });

    sendCreated(res, payment, 'Payment recorded and allocated');
  } catch (e) { next(e); }
});

export default router;
