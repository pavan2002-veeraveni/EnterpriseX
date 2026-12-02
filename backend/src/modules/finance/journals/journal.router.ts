import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const journalSchema = z.object({
  periodId: z.string().uuid(),
  entryNumber: z.string().min(1),
  description: z.string().min(1),
  referenceType: z.string().optional(),
  referenceId: z.string().optional(),
  lines: z.array(z.object({
    accountId: z.string().uuid(),
    description: z.string().optional(),
    debitAmount: z.number().min(0).default(0),
    creditAmount: z.number().min(0).default(0),
  })).min(2, 'Journal must contain at least 2 lines')
});

router.get('/', authorize('journals:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.journalEntry.findMany({
        where: { organizationId: orgId },
        skip, take,
        include: { lines: { include: { account: true } }, period: true },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.journalEntry.count({ where: { organizationId: orgId } })
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('journals:read'), async (req, res, next) => {
  try {
    const entry = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { lines: { include: { account: true } }, period: true }
    });
    if (!entry) throw new NotFoundError('JournalEntry', req.params.id);
    sendSuccess(res, entry);
  } catch (e) { next(e); }
});

router.post('/', authorize('journals:create'), async (req, res, next) => {
  try {
    const dto = journalSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    // Double-entry validation: Total Debits == Total Credits
    const totalDebits = dto.lines.reduce((s, l) => s + l.debitAmount, 0);
    const totalCredits = dto.lines.reduce((s, l) => s + l.creditAmount, 0);
    const diff = Math.abs(totalDebits - totalCredits);

    if (diff > 0.001) {
      throw new BusinessRuleError(
        `Journal entry is out of balance. Total debits (${totalDebits.toFixed(2)}) ≠ Total credits (${totalCredits.toFixed(2)}). Difference: ${diff.toFixed(2)}`
      );
    }

    // Verify financial period is OPEN
    const period = await prisma.financialPeriod.findFirst({
      where: { id: dto.periodId, organizationId: orgId }
    });
    if (!period || period.status !== 'OPEN') {
      throw new BusinessRuleError('Journal entry cannot be posted to a closed or locked financial period');
    }

    const entry = await prisma.journalEntry.create({
      data: {
        organizationId: orgId,
        periodId: dto.periodId,
        entryNumber: dto.entryNumber,
        description: dto.description,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
        createdById: userId,
        isPosted: false,
        lines: {
          create: dto.lines.map((l, index) => ({
            accountId: l.accountId,
            description: l.description,
            debitAmount: l.debitAmount,
            creditAmount: l.creditAmount,
            lineOrder: index + 1
          }))
        }
      },
      include: { lines: true }
    });

    sendCreated(res, entry, 'Journal entry recorded');
  } catch (e) { next(e); }
});

router.post('/:id/post', authorize('journals:post'), async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const entry = await prisma.journalEntry.update({
      where: { id: req.params.id },
      data: { isPosted: true, postedAt: new Date(), postedById: userId }
    });
    sendSuccess(res, entry, 'Journal entry posted');
  } catch (e) { next(e); }
});

// Reversal entry (Audit-compliant correction)
router.post('/:id/reverse', authorize('journals:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const original = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: orgId },
      include: { lines: true }
    });
    if (!original) throw new NotFoundError('JournalEntry', req.params.id);
    if (!original.isPosted) throw new BusinessRuleError('Only posted journal entries can be reversed');

    // Create inverted lines
    const reversal = await prisma.journalEntry.create({
      data: {
        organizationId: orgId,
        periodId: original.periodId,
        entryNumber: `REV-${original.entryNumber}-${Date.now()}`,
        description: `Reversal of ${original.entryNumber}: ${original.description}`,
        referenceType: 'JOURNAL_REVERSAL',
        referenceId: original.id,
        isPosted: true,
        postedAt: new Date(),
        postedById: userId,
        isReversal: true,
        reversedEntryId: original.id,
        createdById: userId,
        lines: {
          create: original.lines.map((l, idx) => ({
            accountId: l.accountId,
            description: `Reversal: ${l.description || ''}`,
            debitAmount: l.creditAmount, // Inverted
            creditAmount: l.debitAmount, // Inverted
            lineOrder: idx + 1
          }))
        }
      },
      include: { lines: true }
    });

    sendSuccess(res, reversal, 'Reversal journal entry posted');
  } catch (e) { next(e); }
});

export default router;
