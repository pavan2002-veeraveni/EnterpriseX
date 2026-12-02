import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, BusinessRuleError } from '../../common/errors';
import { toDecimal, ZERO } from '../../common/decimal';
import { postSystemJournal } from '../../common/accounting';
import { recordAuditLog } from '../../common/audit';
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
  })).min(1),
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
        orderBy: { createdAt: 'desc' },
      }),
      prisma.payment.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/', authorize('payments:create'), async (req, res, next) => {
  try {
    const dto = paymentSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;

    if (idempotencyKey) {
      const existing = await prisma.payment.findUnique({ where: { idempotencyKey }, include: { allocations: true } });
      if (existing) {
        sendSuccess(res, existing, 'Duplicate payment prevented (idempotent)');
        return;
      }
    }

    const totalPayment = toDecimal(dto.amount);
    const totalAllocated = dto.allocations.reduce((s, a) => s.plus(toDecimal(a.amount)), ZERO);
    if (!totalAllocated.minus(totalPayment).abs().lessThanOrEqualTo(toDecimal('0.01'))) {
      throw new BusinessRuleError('Sum of allocations must equal payment total amount');
    }

    const payment = await prisma.$transaction(async (tx) => {
      for (const alloc of dto.allocations) {
        const inv = await tx.invoice.findFirst({
          where: { id: alloc.invoiceId, organizationId: orgId },
        });
        if (!inv) throw new NotFoundError('Invoice', alloc.invoiceId);
        if (!['POSTED', 'PARTIALLY_PAID'].includes(inv.status)) {
          throw new BusinessRuleError(`Cannot allocate payment to invoice '${inv.invoiceNumber}' in status '${inv.status}'`);
        }

        const remaining = toDecimal(inv.totalAmount).minus(toDecimal(inv.paidAmount));
        const allocAmt = toDecimal(alloc.amount);
        if (allocAmt.greaterThan(remaining)) {
          throw new BusinessRuleError(
            `Allocation (${allocAmt.toFixed(2)}) exceeds remaining balance (${remaining.toFixed(2)}) on invoice ${inv.invoiceNumber}`
          );
        }

        const newPaid = toDecimal(inv.paidAmount).plus(allocAmt);
        const newStatus = newPaid.greaterThanOrEqualTo(toDecimal(inv.totalAmount)) ? 'PAID' : 'PARTIALLY_PAID';

        await tx.invoice.update({
          where: { id: inv.id },
          data: { paidAmount: newPaid, status: newStatus },
        });
      }

      const p = await tx.payment.create({
        data: {
          organizationId: orgId,
          paymentNumber: dto.paymentNumber,
          paymentType: dto.paymentType,
          vendorId: dto.vendorId,
          customerId: dto.customerId,
          amount: totalPayment,
          paymentMethod: dto.paymentMethod,
          reference: dto.reference,
          notes: dto.notes,
          status: 'POSTED',
          idempotencyKey,
          allocations: {
            create: dto.allocations.map((a) => ({
              invoiceId: a.invoiceId,
              amount: toDecimal(a.amount),
            })),
          },
        },
        include: { allocations: true },
      });

      if (dto.paymentType === 'INCOMING') {
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-PMT-${dto.paymentNumber}`,
          description: `Customer Payment ${dto.paymentNumber}`,
          referenceType: 'PAYMENT',
          referenceId: p.id,
          paymentId: p.id,
          userId,
          lines: [
            { accountCode: '1000', description: `Cash received (${dto.paymentNumber})`, debitAmount: totalPayment },
            { accountCode: '1100', description: `AR settled (${dto.paymentNumber})`, creditAmount: totalPayment },
          ],
        });
      } else {
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-PMT-${dto.paymentNumber}`,
          description: `Vendor Payment ${dto.paymentNumber}`,
          referenceType: 'PAYMENT',
          referenceId: p.id,
          paymentId: p.id,
          userId,
          lines: [
            { accountCode: '2000', description: `AP settled (${dto.paymentNumber})`, debitAmount: totalPayment },
            { accountCode: '1000', description: `Cash disbursed (${dto.paymentNumber})`, creditAmount: totalPayment },
          ],
        });
      }

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'POST_PAYMENT',
          resource: 'payments',
          resourceId: p.id,
          newValues: { paymentNumber: p.paymentNumber, amount: totalPayment.toString() },
        },
        tx
      );

      return p;
    });

    sendCreated(res, payment, 'Payment recorded, allocated, and posted to GL');
  } catch (e) { next(e); }
});

router.post('/:id/reverse', authorize('payments:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const reversed = await prisma.$transaction(async (tx) => {
      const p = await tx.payment.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { allocations: true, journalEntries: { include: { lines: true } } },
      });
      if (!p) throw new NotFoundError('Payment', req.params.id);
      if (p.status !== 'POSTED') throw new BusinessRuleError('Only POSTED payments can be reversed');

      for (const alloc of p.allocations) {
        const inv = await tx.invoice.findUnique({ where: { id: alloc.invoiceId } });
        if (inv) {
          const newPaid = toDecimal(inv.paidAmount).minus(toDecimal(alloc.amount));
          const safePaid = newPaid.lessThan(ZERO) ? ZERO : newPaid;
          await tx.invoice.update({
            where: { id: inv.id },
            data: { paidAmount: safePaid, status: safePaid.equals(ZERO) ? 'POSTED' : 'PARTIALLY_PAID' },
          });
        }
      }

      for (const je of p.journalEntries) {
        if (je.isPosted && !je.isReversal) {
          await tx.journalEntry.create({
            data: {
              organizationId: orgId,
              periodId: je.periodId,
              entryNumber: `REV-${je.entryNumber}-${Date.now()}`,
              description: `Reversal of payment ${p.paymentNumber}`,
              referenceType: 'PAYMENT_REVERSAL',
              referenceId: p.id,
              isPosted: true,
              postedAt: new Date(),
              postedById: userId,
              isReversal: true,
              reversedEntryId: je.id,
              createdById: userId,
              lines: {
                create: je.lines.map((l, idx) => ({
                  accountId: l.accountId,
                  description: `Reversal: ${l.description || ''}`,
                  debitAmount: l.creditAmount,
                  creditAmount: l.debitAmount,
                  lineOrder: idx + 1,
                })),
              },
            },
          });
        }
      }

      return tx.payment.update({ where: { id: p.id }, data: { status: 'REVERSED' } });
    });

    sendSuccess(res, reversed, 'Payment reversed');
  } catch (e) { next(e); }
});

export default router;
