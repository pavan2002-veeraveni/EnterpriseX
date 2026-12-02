import { Prisma } from '@prisma/client';
import { prisma } from '../database/client';
import { BusinessRuleError, NotFoundError } from '../common/errors';
import { roundMoney, toDecimal, ZERO } from '../common/decimal';

type DbClient = Prisma.TransactionClient;

export interface JournalLineSpec {
  accountCode: string;
  description: string;
  debitAmount?: Prisma.Decimal;
  creditAmount?: Prisma.Decimal;
}

/**
 * Creates and posts a balanced double-entry journal entry inside an existing transaction.
 */
export async function postSystemJournal(
  tx: DbClient,
  params: {
    organizationId: string;
    entryNumber: string;
    description: string;
    referenceType: string;
    referenceId: string;
    userId?: string | null;
    lines: JournalLineSpec[];
    invoiceId?: string;
    paymentId?: string;
  }
) {
  const period = await tx.financialPeriod.findFirst({
    where: {
      organizationId: params.organizationId,
      status: 'OPEN',
      startDate: { lte: new Date() },
      endDate: { gte: new Date() },
    },
    orderBy: { startDate: 'desc' },
  });

  const fallbackPeriod =
    period ||
    (await tx.financialPeriod.findFirst({
      where: { organizationId: params.organizationId, status: 'OPEN' },
      orderBy: { startDate: 'desc' },
    }));

  if (!fallbackPeriod) {
    throw new BusinessRuleError('No OPEN financial period found for posting journal entries');
  }

  const resolvedLines: Array<{
    accountId: string;
    description: string;
    debitAmount: Prisma.Decimal;
    creditAmount: Prisma.Decimal;
    lineOrder: number;
  }> = [];

  let totalDebits = ZERO;
  let totalCredits = ZERO;

  for (let i = 0; i < params.lines.length; i++) {
    const l = params.lines[i];
    const debit = roundMoney(l.debitAmount ?? ZERO);
    const credit = roundMoney(l.creditAmount ?? ZERO);
    if (debit.equals(ZERO) && credit.equals(ZERO)) continue;

    const account = await tx.chartOfAccount.findUnique({
      where: {
        organizationId_code: {
          organizationId: params.organizationId,
          code: l.accountCode,
        },
      },
    });
    if (!account) {
      throw new NotFoundError(`ChartOfAccount code ${l.accountCode}`);
    }

    totalDebits = totalDebits.plus(debit);
    totalCredits = totalCredits.plus(credit);

    resolvedLines.push({
      accountId: account.id,
      description: l.description,
      debitAmount: debit,
      creditAmount: credit,
      lineOrder: resolvedLines.length + 1,
    });
  }

  if (resolvedLines.length < 2) {
    throw new BusinessRuleError('Journal entry must have at least two non-zero lines');
  }

  if (!totalDebits.minus(totalCredits).abs().lessThanOrEqualTo(new Prisma.Decimal('0.001'))) {
    throw new BusinessRuleError(
      `System journal out of balance: Debits (${totalDebits.toFixed(4)}) != Credits (${totalCredits.toFixed(4)})`
    );
  }

  return tx.journalEntry.create({
    data: {
      organizationId: params.organizationId,
      periodId: fallbackPeriod.id,
      entryNumber: params.entryNumber,
      description: params.description,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      isPosted: true,
      postedAt: new Date(),
      postedById: params.userId ?? null,
      createdById: params.userId ?? null,
      ...(params.invoiceId ? { invoices: { connect: { id: params.invoiceId } } } : {}),
      ...(params.paymentId ? { payments: { connect: { id: params.paymentId } } } : {}),
      lines: { create: resolvedLines },
    },
    include: { lines: true },
  });
}

export { prisma, toDecimal };
