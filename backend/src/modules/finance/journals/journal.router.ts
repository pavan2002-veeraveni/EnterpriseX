import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError } from '../../../common/errors';
import { toDecimal, ZERO, MONEY_TOLERANCE } from '../../../common/decimal';
import { recordAuditLog } from '../../../common/audit';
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
  })).min(2, 'Journal must contain at least 2 lines'),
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
        orderBy: { createdAt: 'desc' },
      }),
      prisma.journalEntry.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('journals:read'), async (req, res, next) => {
  try {
    const entry = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { lines: { include: { account: true } }, period: true },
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

    let totalDebits = ZERO;
    let totalCredits = ZERO;

    for (let i = 0; i < dto.lines.length; i++) {
      const l = dto.lines[i];
      const debit = toDecimal(l.debitAmount);
      const credit = toDecimal(l.creditAmount);
      if (debit.greaterThan(ZERO) && credit.greaterThan(ZERO)) {
        throw new BusinessRuleError(`Line ${i + 1}: Cannot have both debit and credit amounts`);
      }
      if (debit.equals(ZERO) && credit.equals(ZERO)) {
        throw new BusinessRuleError(`Line ${i + 1}: Either debit or credit amount must be greater than zero`);
      }
      totalDebits = totalDebits.plus(debit);
      totalCredits = totalCredits.plus(credit);
    }

    const diff = totalDebits.minus(totalCredits).abs();
    if (diff.greaterThan(MONEY_TOLERANCE)) {
      throw new BusinessRuleError(
        `Journal entry is out of balance. Total debits (${totalDebits.toFixed(4)}) != Total credits (${totalCredits.toFixed(4)}). Difference: ${diff.toFixed(4)}`
      );
    }

    const accountIds = Array.from(new Set(dto.lines.map((l) => l.accountId)));
    const validAccounts = await prisma.chartOfAccount.count({
      where: { id: { in: accountIds }, organizationId: orgId, isActive: true },
    });
    if (validAccounts !== accountIds.length) {
      throw new BusinessRuleError('One or more ledger accounts do not belong to this organization or are inactive');
    }

    const period = await prisma.financialPeriod.findFirst({
      where: { id: dto.periodId, organizationId: orgId },
    });
    if (!period || period.status !== 'OPEN') {
      throw new BusinessRuleError('Journal entry cannot be created in a closed or locked financial period');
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
            debitAmount: toDecimal(l.debitAmount),
            creditAmount: toDecimal(l.creditAmount),
            lineOrder: index + 1,
          })),
        },
      },
      include: { lines: true },
    });

    await recordAuditLog({
      organizationId: orgId,
      userId,
      action: 'CREATE',
      resource: 'journals',
      resourceId: entry.id,
      newValues: { entryNumber: entry.entryNumber, totalDebits: totalDebits.toString() },
    });

    sendCreated(res, entry, 'Journal entry recorded');
  } catch (e) { next(e); }
});

router.patch('/:id', authorize('journals:create'), async (req, res, next) => {
  try {
    const entry = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
    });
    if (!entry) throw new NotFoundError('JournalEntry', req.params.id);
    if (entry.isPosted) {
      throw new BusinessRuleError('Posted journal entries are immutable. Use reversal entries for corrections.');
    }
    throw new BusinessRuleError('Direct edits to journal lines are disallowed; create a new draft entry instead.');
  } catch (e) { next(e); }
});

router.post('/:id/post', authorize('journals:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const posted = await prisma.$transaction(async (tx) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { lines: true, period: true },
      });
      if (!entry) throw new NotFoundError('JournalEntry', req.params.id);
      if (entry.isPosted) throw new BusinessRuleError('Journal entry is already posted');
      if (entry.period.status !== 'OPEN') {
        throw new BusinessRuleError('Cannot post to a closed or locked financial period');
      }

      const debits = entry.lines.reduce((s, l) => s.plus(toDecimal(l.debitAmount)), ZERO);
      const credits = entry.lines.reduce((s, l) => s.plus(toDecimal(l.creditAmount)), ZERO);
      if (debits.minus(credits).abs().greaterThan(MONEY_TOLERANCE)) {
        throw new BusinessRuleError('Journal entry is out of balance and cannot be posted');
      }

      const resEntry = await tx.journalEntry.update({
        where: { id: entry.id },
        data: { isPosted: true, postedAt: new Date(), postedById: userId },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'POST_JOURNAL',
          resource: 'journals',
          resourceId: entry.id,
        },
        tx
      );

      return resEntry;
    });

    sendSuccess(res, posted, 'Journal entry posted');
  } catch (e) { next(e); }
});

router.post('/:id/reverse', authorize('journals:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const reversal = await prisma.$transaction(async (tx) => {
      const original = await tx.journalEntry.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { lines: true, period: true },
      });
      if (!original) throw new NotFoundError('JournalEntry', req.params.id);
      if (!original.isPosted) throw new BusinessRuleError('Only posted journal entries can be reversed');

      const rev = await tx.journalEntry.create({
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
              debitAmount: l.creditAmount,
              creditAmount: l.debitAmount,
              lineOrder: idx + 1,
            })),
          },
        },
        include: { lines: true },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'REVERSE_JOURNAL',
          resource: 'journals',
          resourceId: original.id,
          newValues: { reversalId: rev.id },
        },
        tx
      );

      return rev;
    });

    sendSuccess(res, reversal, 'Reversal journal entry posted');
  } catch (e) { next(e); }
});

export default router;
