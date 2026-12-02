import { Router } from 'express';
import crypto from 'crypto';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, BusinessRuleError, ConflictError } from '../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../common/decimal';
import { postSystemJournal } from '../../common/accounting';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const invoiceSchema = z.object({
  invoiceNumber: z.string().min(1),
  invoiceType: z.enum(['PURCHASE', 'SALES', 'CREDIT_NOTE', 'DEBIT_NOTE']),
  vendorId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  purchaseOrderId: z.string().uuid().optional(),
  salesOrderId: z.string().uuid().optional(),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid().optional(),
    description: z.string().min(1),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
    taxRate: z.number().min(0).max(1).default(0.10),
  })).min(1),
});

router.get('/', authorize('invoices:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const { type, status } = req.query;

    const where: Record<string, unknown> = { organizationId: orgId };
    if (type) where.invoiceType = type;
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.invoice.findMany({
        where, skip, take,
        include: {
          vendor: true,
          customer: true,
          items: true,
          payments: { include: { payment: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.invoice.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('invoices:read'), async (req, res, next) => {
  try {
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: {
        vendor: true,
        customer: true,
        purchaseOrder: { include: { items: true, goodsReceipts: { include: { items: true } } } },
        salesOrder: true,
        items: true,
        payments: { include: { payment: true } },
      },
    });
    if (!invoice) throw new NotFoundError('Invoice', req.params.id);
    sendSuccess(res, invoice);
  } catch (e) { next(e); }
});

router.post('/', authorize('invoices:create'), async (req, res, next) => {
  try {
    const dto = invoiceSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;

    if (idempotencyKey) {
      const idemRecord = await prisma.idempotencyRecord.findUnique({ where: { key: idempotencyKey } });
      if (idemRecord && idemRecord.expiresAt > new Date()) {
        res.status(200).json(idemRecord.response);
        return;
      }
      const existingInv = await prisma.invoice.findUnique({ where: { idempotencyKey }, include: { items: true } });
      if (existingInv) {
        sendSuccess(res, existingInv, 'Duplicate invoice request prevented (idempotent)');
        return;
      }
    }

    const dupNumber = await prisma.invoice.findFirst({
      where: { organizationId: orgId, invoiceNumber: dto.invoiceNumber },
    });
    if (dupNumber) throw new ConflictError(`Invoice '${dto.invoiceNumber}' already exists in organization`);

    let threeWayMatchId: string | null = null;

    // Three-Way Match validation for Purchase Invoices linked to a PO
    if (dto.invoiceType === 'PURCHASE' && dto.purchaseOrderId) {
      const po = await prisma.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, organizationId: orgId },
        include: { items: true, goodsReceipts: { where: { status: 'POSTED' }, include: { items: true } } },
      });
      if (!po) throw new NotFoundError('PurchaseOrder', dto.purchaseOrderId);
      if (po.goodsReceipts.length === 0) {
        throw new BusinessRuleError('Three-way match failed: no posted Goods Receipt exists for this Purchase Order');
      }

      for (const invItem of dto.items) {
        if (!invItem.productId) {
          throw new BusinessRuleError('Three-way match failed: productId is required for PO-linked invoice lines');
        }
        const poItem = po.items.find((p) => p.productId === invItem.productId);
        if (!poItem) {
          throw new BusinessRuleError(`Three-way match failed: product ${invItem.productId} is not on Purchase Order ${po.poNumber}`);
        }

        const totalGrnAccepted = po.goodsReceipts
          .flatMap((gr) => gr.items)
          .filter((gi) => gi.productId === invItem.productId)
          .reduce((s, gi) => s.plus(toDecimal(gi.acceptedQty)), ZERO);

        const alreadyInvoiced = toDecimal(poItem.invoicedQty);
        const requestedQty = toDecimal(invItem.quantity);

        if (alreadyInvoiced.plus(requestedQty).greaterThan(totalGrnAccepted)) {
          throw new BusinessRuleError(
            `Three-way match failed: invoiced qty (${alreadyInvoiced.plus(requestedQty).toFixed(2)}) exceeds GRN accepted qty (${totalGrnAccepted.toFixed(2)})`
          );
        }

        if (toDecimal(invItem.unitPrice).greaterThan(toDecimal(poItem.unitPrice))) {
          throw new BusinessRuleError(
            `Three-way match failed: invoice unit price (${invItem.unitPrice}) exceeds PO unit price (${poItem.unitPrice.toString()})`
          );
        }
      }

      threeWayMatchId = `3WM-${po.poNumber}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }

    let subtotal = ZERO;
    let taxAmount = ZERO;
    const itemsData = dto.items.map((i) => {
      const qty = toDecimal(i.quantity);
      const price = toDecimal(i.unitPrice);
      const rate = toDecimal(i.taxRate);
      const lineSubtotal = roundMoney(qty.times(price));
      const lineTax = roundMoney(lineSubtotal.times(rate));
      subtotal = subtotal.plus(lineSubtotal);
      taxAmount = taxAmount.plus(lineTax);
      return {
        productId: i.productId,
        description: i.description,
        quantity: qty,
        unitPrice: price,
        taxRate: rate,
        taxAmount: lineTax,
        totalPrice: lineSubtotal.plus(lineTax),
      };
    });

    const invoice = await prisma.$transaction(async (tx) => {
      const created = await tx.invoice.create({
        data: {
          organizationId: orgId,
          invoiceNumber: dto.invoiceNumber,
          invoiceType: dto.invoiceType,
          vendorId: dto.vendorId,
          customerId: dto.customerId,
          purchaseOrderId: dto.purchaseOrderId,
          salesOrderId: dto.salesOrderId,
          subtotal,
          taxAmount,
          totalAmount: subtotal.plus(taxAmount),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          notes: dto.notes,
          idempotencyKey,
          threeWayMatchId,
          status: 'DRAFT',
          items: { create: itemsData },
        },
        include: { items: true },
      });

      if (dto.invoiceType === 'PURCHASE' && dto.purchaseOrderId) {
        for (const item of dto.items) {
          if (item.productId) {
            await tx.purchaseOrderItem.updateMany({
              where: { purchaseOrderId: dto.purchaseOrderId, productId: item.productId },
              data: { invoicedQty: { increment: toDecimal(item.quantity) } },
            });
          }
        }
      }

      if (idempotencyKey) {
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 24);
        await tx.idempotencyRecord.upsert({
          where: { key: idempotencyKey },
          create: {
            key: idempotencyKey,
            statusCode: 201,
            response: { success: true, data: created, message: 'Invoice created' },
            expiresAt,
          },
          update: {},
        });
      }

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'CREATE',
          resource: 'invoices',
          resourceId: created.id,
          newValues: { invoiceNumber: created.invoiceNumber, threeWayMatchId },
        },
        tx
      );

      return created;
    });

    sendCreated(res, invoice, 'Invoice created');
  } catch (e) { next(e); }
});

router.post('/:id/post', authorize('invoices:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const invoice = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true },
      });
      if (!inv) throw new NotFoundError('Invoice', req.params.id);
      if (inv.status !== 'DRAFT' && inv.status !== 'APPROVED') {
        throw new BusinessRuleError(`Cannot post invoice in '${inv.status}' status`);
      }

      const totalAmt = toDecimal(inv.totalAmount);
      const subAmt = toDecimal(inv.subtotal);
      const taxAmt = toDecimal(inv.taxAmount);

      if (inv.invoiceType === 'PURCHASE') {
        // Purchase invoice: Dr GRNI (2100) if PO-matched else Purchase Expense (5100), Dr Tax/or include in AP; Cr AP (2000)
        const debitAcct = inv.purchaseOrderId ? '2100' : '5100';
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-PINV-${inv.invoiceNumber}`,
          description: `Post Purchase Invoice ${inv.invoiceNumber}`,
          referenceType: 'INVOICE',
          referenceId: inv.id,
          invoiceId: inv.id,
          userId,
          lines: [
            { accountCode: debitAcct, description: `Purchase Invoice ${inv.invoiceNumber}`, debitAmount: totalAmt },
            { accountCode: '2000', description: `Accounts Payable ${inv.invoiceNumber}`, creditAmount: totalAmt },
          ],
        });
      } else if (inv.invoiceType === 'SALES') {
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-SINV-${inv.invoiceNumber}`,
          description: `Post Sales Invoice ${inv.invoiceNumber}`,
          referenceType: 'INVOICE',
          referenceId: inv.id,
          invoiceId: inv.id,
          userId,
          lines: [
            { accountCode: '1100', description: `Accounts Receivable ${inv.invoiceNumber}`, debitAmount: totalAmt },
            { accountCode: '4000', description: `Sales Revenue ${inv.invoiceNumber}`, creditAmount: subAmt },
            ...(taxAmt.greaterThan(ZERO)
              ? [{ accountCode: '2200', description: `Tax Payable ${inv.invoiceNumber}`, creditAmount: taxAmt }]
              : []),
          ],
        });
      }

      const posted = await tx.invoice.update({
        where: { id: inv.id },
        data: { status: 'POSTED', postedAt: new Date() },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'POST_INVOICE',
          resource: 'invoices',
          resourceId: inv.id,
          newValues: { invoiceNumber: inv.invoiceNumber, totalAmount: totalAmt.toString() },
        },
        tx
      );

      return posted;
    });

    sendSuccess(res, invoice, 'Invoice posted to financial ledger');
  } catch (e) { next(e); }
});

router.post('/:id/cancel', authorize('invoices:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const updated = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { journalEntries: { include: { lines: true } } },
      });
      if (!inv) throw new NotFoundError('Invoice', req.params.id);
      if (toDecimal(inv.paidAmount).greaterThan(ZERO)) {
        throw new BusinessRuleError('Cannot cancel an invoice that has payments allocated');
      }
      if (inv.status === 'CANCELLED' || inv.status === 'REVERSED') {
        throw new BusinessRuleError('Invoice is already cancelled/reversed');
      }

      for (const je of inv.journalEntries) {
        if (je.isPosted && !je.isReversal) {
          await tx.journalEntry.create({
            data: {
              organizationId: orgId,
              periodId: je.periodId,
              entryNumber: `REV-${je.entryNumber}-${Date.now()}`,
              description: `Reversal for cancelled invoice ${inv.invoiceNumber}`,
              referenceType: 'INVOICE_REVERSAL',
              referenceId: inv.id,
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

      return tx.invoice.update({
        where: { id: inv.id },
        data: { status: inv.status === 'POSTED' ? 'REVERSED' : 'CANCELLED' },
      });
    });

    sendSuccess(res, updated, 'Invoice reversed/cancelled');
  } catch (e) { next(e); }
});

export default router;
