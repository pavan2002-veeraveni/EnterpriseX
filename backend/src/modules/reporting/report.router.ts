import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess } from '../../common/response';
import { prisma } from '../../database/client';

const router = Router();
router.use(authenticate);

// Executive Dashboard KPI metrics
router.get('/dashboard', authorize('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;

    const [
      poCount, poSum,
      soCount, soSum,
      unpaidInvoices,
      stockValue,
      pendingApprovals
    ] = await Promise.all([
      prisma.purchaseOrder.count({ where: { organizationId: orgId } }),
      prisma.purchaseOrder.aggregate({ where: { organizationId: orgId }, _sum: { totalAmount: true } }),
      prisma.salesOrder.count({ where: { organizationId: orgId } }),
      prisma.salesOrder.aggregate({ where: { organizationId: orgId }, _sum: { totalAmount: true } }),
      prisma.invoice.findMany({
        where: { organizationId: orgId, status: { in: ['POSTED', 'PARTIALLY_PAID'] } },
        select: { invoiceType: true, totalAmount: true, paidAmount: true }
      }),
      prisma.stockBalance.findMany({
        where: { product: { organizationId: orgId } },
        select: { quantityOnHand: true, averageCost: true }
      }),
      prisma.approvalRequest.count({ where: { organizationId: orgId, status: 'PENDING' } })
    ]);

    let accountsPayable = 0;
    let accountsReceivable = 0;
    unpaidInvoices.forEach(inv => {
      const remaining = Number(inv.totalAmount) - Number(inv.paidAmount);
      if (inv.invoiceType === 'PURCHASE') accountsPayable += remaining;
      if (inv.invoiceType === 'SALES') accountsReceivable += remaining;
    });

    const totalStockValuation = stockValue.reduce((s, b) => s + (Number(b.quantityOnHand) * Number(b.averageCost)), 0);

    sendSuccess(res, {
      kpi: {
        totalRevenue: Number(soSum._sum.totalAmount || 0),
        totalPurchases: Number(poSum._sum.totalAmount || 0),
        inventoryValuation: totalStockValuation,
        accountsPayable,
        accountsReceivable,
        pendingApprovals,
        totalSalesOrders: soCount,
        totalPurchaseOrders: poCount
      }
    });
  } catch (e) { next(e); }
});

// Financial Trial Balance
router.get('/trial-balance', authorize('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const accounts = await prisma.chartOfAccount.findMany({
      where: { organizationId: orgId },
      include: {
        journalLines: {
          where: { journalEntry: { isPosted: true } },
          select: { debitAmount: true, creditAmount: true }
        }
      },
      orderBy: { code: 'asc' }
    });

    let totalDebits = 0;
    let totalCredits = 0;
    const reportData = accounts.map(acc => {
      const debits = acc.journalLines.reduce((s, l) => s + Number(l.debitAmount), 0);
      const credits = acc.journalLines.reduce((s, l) => s + Number(l.creditAmount), 0);
      totalDebits += debits;
      totalCredits += credits;
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.accountType,
        debits,
        credits,
        netBalance: debits - credits
      };
    });

    sendSuccess(res, {
      accounts: reportData,
      totals: { totalDebits, totalCredits, isBalanced: Math.abs(totalDebits - totalCredits) < 0.01 }
    });
  } catch (e) { next(e); }
});

export default router;
