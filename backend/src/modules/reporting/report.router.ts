import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess } from '../../common/response';
import { prisma } from '../../database/client';
import { toDecimal, ZERO } from '../../common/decimal';

const router = Router();
router.use(authenticate);

router.get('/dashboard', authorize('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;

    const [
      poCount, poSum,
      soCount, soSum,
      unpaidInvoices,
      stockValue,
      pendingApprovals,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.purchaseOrder.count({ where: { organizationId: orgId } }),
      prisma.purchaseOrder.aggregate({ where: { organizationId: orgId }, _sum: { totalAmount: true } }),
      prisma.salesOrder.count({ where: { organizationId: orgId } }),
      prisma.salesOrder.aggregate({ where: { organizationId: orgId }, _sum: { totalAmount: true } }),
      prisma.invoice.findMany({
        where: { organizationId: orgId, status: { in: ['POSTED', 'PARTIALLY_PAID'] } },
        select: { invoiceType: true, totalAmount: true, paidAmount: true },
      }),
      prisma.stockBalance.findMany({
        where: { product: { organizationId: orgId } },
        select: { quantityOnHand: true, averageCost: true },
      }),
      prisma.approvalRequest.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      prisma.auditLog.findMany({
        where: { organizationId: orgId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { firstName: true, lastName: true, email: true } } },
      }),
    ]);

    let accountsPayable = ZERO;
    let accountsReceivable = ZERO;
    for (const inv of unpaidInvoices) {
      const remaining = toDecimal(inv.totalAmount).minus(toDecimal(inv.paidAmount));
      if (inv.invoiceType === 'PURCHASE') accountsPayable = accountsPayable.plus(remaining);
      if (inv.invoiceType === 'SALES') accountsReceivable = accountsReceivable.plus(remaining);
    }

    const totalStockValuation = stockValue.reduce(
      (s, b) => s.plus(toDecimal(b.quantityOnHand).times(toDecimal(b.averageCost))),
      ZERO
    );

    // Build monthly summary from real POs and SOs
    const [pos, sos] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: { organizationId: orgId },
        select: { createdAt: true, totalAmount: true },
      }),
      prisma.salesOrder.findMany({
        where: { organizationId: orgId },
        select: { createdAt: true, totalAmount: true },
      }),
    ]);

    const monthlyMap = new Map<string, { month: string; revenue: number; purchases: number }>();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (const so of sos) {
      const key = `${so.createdAt.getUTCFullYear()}-${so.createdAt.getUTCMonth()}`;
      const label = `${monthNames[so.createdAt.getUTCMonth()]} ${so.createdAt.getUTCFullYear()}`;
      const cur = monthlyMap.get(key) || { month: label, revenue: 0, purchases: 0 };
      cur.revenue += Number(so.totalAmount);
      monthlyMap.set(key, cur);
    }
    for (const po of pos) {
      const key = `${po.createdAt.getUTCFullYear()}-${po.createdAt.getUTCMonth()}`;
      const label = `${monthNames[po.createdAt.getUTCMonth()]} ${po.createdAt.getUTCFullYear()}`;
      const cur = monthlyMap.get(key) || { month: label, revenue: 0, purchases: 0 };
      cur.purchases += Number(po.totalAmount);
      monthlyMap.set(key, cur);
    }

    sendSuccess(res, {
      kpi: {
        totalRevenue: Number(soSum._sum.totalAmount || 0),
        totalPurchases: Number(poSum._sum.totalAmount || 0),
        inventoryValuation: Number(totalStockValuation.toFixed(2)),
        accountsPayable: Number(accountsPayable.toFixed(2)),
        accountsReceivable: Number(accountsReceivable.toFixed(2)),
        pendingApprovals,
        totalSalesOrders: soCount,
        totalPurchaseOrders: poCount,
      },
      trends: Array.from(monthlyMap.values()),
      recentActivities: recentAuditLogs,
    });
  } catch (e) { next(e); }
});

router.get('/trial-balance', authorize('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId },
      include: {
        journalLines: {
          where: { journalEntry: { isPosted: true } },
          select: { debitAmount: true, creditAmount: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    let totalDebits = ZERO;
    let totalCredits = ZERO;
    const reportData = accounts.map((acc) => {
      const debits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.debitAmount)), ZERO);
      const credits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.creditAmount)), ZERO);
      totalDebits = totalDebits.plus(debits);
      totalCredits = totalCredits.plus(credits);
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.accountType,
        debits: Number(debits.toFixed(2)),
        credits: Number(credits.toFixed(2)),
        netBalance: Number(debits.minus(credits).toFixed(2)),
      };
    });

    sendSuccess(res, {
      accounts: reportData,
      totals: {
        totalDebits: Number(totalDebits.toFixed(2)),
        totalCredits: Number(totalCredits.toFixed(2)),
        isBalanced: totalDebits.minus(totalCredits).abs().lessThan(toDecimal('0.01')),
      },
    });
  } catch (e) { next(e); }
});

router.get('/profit-loss', authorize('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId, accountType: { in: ['REVENUE', 'EXPENSE'] } },
      include: {
        journalLines: {
          where: { journalEntry: { isPosted: true } },
          select: { debitAmount: true, creditAmount: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    let totalRevenue = ZERO;
    let totalExpenses = ZERO;
    const breakdown = accounts.map((acc) => {
      const debits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.debitAmount)), ZERO);
      const credits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.creditAmount)), ZERO);
      const balance = acc.accountType === 'REVENUE' ? credits.minus(debits) : debits.minus(credits);
      if (acc.accountType === 'REVENUE') totalRevenue = totalRevenue.plus(balance);
      else totalExpenses = totalExpenses.plus(balance);
      return { code: acc.code, name: acc.name, type: acc.accountType, amount: Number(balance.toFixed(2)) };
    });

    sendSuccess(res, {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalExpenses: Number(totalExpenses.toFixed(2)),
      netProfit: Number(totalRevenue.minus(totalExpenses).toFixed(2)),
      breakdown,
    });
  } catch (e) { next(e); }
});

router.get('/export/:reportType', authorize('reports:export'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const format = (req.query.format as string) || 'json';
    const reportType = req.params.reportType;

    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId },
      include: {
        journalLines: {
          where: { journalEntry: { isPosted: true } },
          select: { debitAmount: true, creditAmount: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    const rows = accounts.map((acc) => {
      const debits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.debitAmount)), ZERO);
      const credits = acc.journalLines.reduce((s, l) => s.plus(toDecimal(l.creditAmount)), ZERO);
      return {
        code: acc.code,
        name: acc.name,
        type: acc.accountType,
        debits: debits.toFixed(2),
        credits: credits.toFixed(2),
      };
    });

    if (format === 'csv') {
      const header = 'code,name,type,debits,credits';
      const csvRows = rows.map((r) => `${r.code},"${r.name.replace(/"/g, '""')}",${r.type},${r.debits},${r.credits}`);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="enterprisex-${reportType}.csv"`);
      res.send([header, ...csvRows].join('\n'));
      return;
    }

    sendSuccess(res, { reportType, generatedAt: new Date().toISOString(), rows });
  } catch (e) { next(e); }
});

export default router;
