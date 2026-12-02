import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize, enforceApprovalLimit, enforceWarehouseBranchScope } from '../../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../../common/response';
import { getPagination } from '../../../common/pagination';
import { prisma } from '../../../database/client';
import { NotFoundError, BusinessRuleError, ConflictError } from '../../../common/errors';
import { toDecimal, roundMoney, ZERO } from '../../../common/decimal';
import { postSystemJournal } from '../../../common/accounting';
import { recordAuditLog } from '../../../common/audit';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

const soSchema = z.object({
  soNumber: z.string().min(1),
  customerId: z.string().uuid(),
  requiredDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
    discountPct: z.number().min(0).max(1).default(0),
    taxRate: z.number().min(0).max(1).default(0.10),
  })).min(1),
});

const fulfillSchema = z.object({
  warehouseId: z.string().uuid(),
  generateInvoice: z.boolean().default(true),
});

router.get('/', authorize('sales_orders:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const status = req.query.status as string | undefined;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.salesOrder.findMany({
        where, skip, take,
        include: { customer: true, items: { include: { product: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.salesOrder.count({ where }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.get('/:id', authorize('sales_orders:read'), async (req, res, next) => {
  try {
    const so = await prisma.salesOrder.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { customer: true, items: { include: { product: true } }, invoices: true },
    });
    if (!so) throw new NotFoundError('SalesOrder', req.params.id);
    sendSuccess(res, so);
  } catch (e) { next(e); }
});

router.post('/', authorize('sales_orders:create'), async (req, res, next) => {
  try {
    const dto = soSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;

    if (idempotencyKey) {
      const existing = await prisma.salesOrder.findUnique({ where: { idempotencyKey }, include: { items: true } });
      if (existing) {
        sendSuccess(res, existing, 'Existing Sales Order retrieved (idempotent)');
        return;
      }
    }

    const customer = await prisma.customer.findFirst({
      where: { id: dto.customerId, organizationId: orgId, deletedAt: null },
    });
    if (!customer) throw new NotFoundError('Customer', dto.customerId);

    let subtotal = ZERO;
    let discountAmount = ZERO;
    let taxAmount = ZERO;

    const itemsData = dto.items.map((i) => {
      const qty = toDecimal(i.quantity);
      const price = toDecimal(i.unitPrice);
      const discPct = toDecimal(i.discountPct);
      const taxRate = toDecimal(i.taxRate);
      const gross = roundMoney(qty.times(price));
      const discount = roundMoney(gross.times(discPct));
      const taxable = gross.minus(discount);
      const tax = roundMoney(taxable.times(taxRate));
      subtotal = subtotal.plus(gross);
      discountAmount = discountAmount.plus(discount);
      taxAmount = taxAmount.plus(tax);

      return {
        productId: i.productId,
        description: i.description,
        quantity: qty,
        unitPrice: price,
        discountPct: discPct,
        discountAmt: discount,
        taxRate,
        taxAmount: tax,
        totalPrice: taxable.plus(tax),
      };
    });

    const so = await prisma.salesOrder.create({
      data: {
        organizationId: orgId,
        soNumber: dto.soNumber,
        customerId: dto.customerId,
        createdById: userId,
        subtotal,
        discountAmount,
        taxAmount,
        totalAmount: subtotal.minus(discountAmount).plus(taxAmount),
        status: 'DRAFT',
        requiredDate: dto.requiredDate ? new Date(dto.requiredDate) : null,
        notes: dto.notes,
        idempotencyKey,
        items: { create: itemsData },
      },
      include: { items: true, customer: true },
    });
    sendCreated(res, so, 'Sales Order created');
  } catch (e) { next(e); }
});

router.post('/:id/submit', authorize('sales_orders:create'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const so = await prisma.salesOrder.findFirst({ where: { id: req.params.id, organizationId: orgId } });
    if (!so) throw new NotFoundError('SalesOrder', req.params.id);
    if (so.status !== 'DRAFT') throw new BusinessRuleError('Only DRAFT sales orders can be submitted');

    const updated = await prisma.salesOrder.update({
      where: { id: so.id },
      data: { status: 'PENDING_APPROVAL' },
    });
    sendSuccess(res, updated, 'Sales order submitted');
  } catch (e) { next(e); }
});

router.post('/:id/approve', authorize('sales_orders:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const warehouseId = req.body?.warehouseId as string | undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const so = await tx.salesOrder.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true },
      });
      if (!so) throw new NotFoundError('SalesOrder', req.params.id);
      if (so.status !== 'PENDING_APPROVAL' && so.status !== 'SUBMITTED') {
        throw new BusinessRuleError('Sales Order is not awaiting approval');
      }

      await enforceApprovalLimit(userId, 'SALES_ORDER', so.totalAmount.toString());

      // Reserve stock if warehouseId provided, otherwise validate total available across org warehouses
      for (const item of so.items) {
        const reqQty = toDecimal(item.quantity);
        if (warehouseId) {
          const bal = await tx.stockBalance.findUnique({
            where: { productId_warehouseId: { productId: item.productId, warehouseId } },
          });
          const avail = bal ? toDecimal(bal.quantityOnHand).minus(toDecimal(bal.quantityReserved)) : ZERO;
          if (!bal || avail.lessThan(reqQty)) {
            throw new BusinessRuleError(`Insufficient available stock to reserve for product ${item.productId}`);
          }
          await tx.stockBalance.update({
            where: { id: bal.id },
            data: { quantityReserved: { increment: reqQty }, version: { increment: 1 } },
          });
          await tx.stockReservation.create({
            data: {
              productId: item.productId,
              warehouseId,
              referenceType: 'SALES_ORDER',
              referenceId: so.id,
              quantity: reqQty,
              status: 'ACTIVE',
            },
          });
        } else {
          const balances = await tx.stockBalance.findMany({
            where: { productId: item.productId, warehouse: { organizationId: orgId } },
          });
          const totalAvail = balances.reduce(
            (sum, b) => sum.plus(toDecimal(b.quantityOnHand).minus(toDecimal(b.quantityReserved))),
            ZERO
          );
          if (totalAvail.lessThan(reqQty)) {
            throw new BusinessRuleError(`Insufficient available stock for product ${item.productId}`);
          }
        }
      }

      return tx.salesOrder.update({
        where: { id: so.id },
        data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date() },
      });
    });

    sendSuccess(res, updated, 'Sales order approved');
  } catch (e) { next(e); }
});

router.post('/:id/fulfill', authorize('sales_orders:approve'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;
    const { warehouseId, generateInvoice } = fulfillSchema.parse(req.body);

    await enforceWarehouseBranchScope(userId, warehouseId);

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: { include: { product: true } } },
      });
      if (!order) throw new NotFoundError('SalesOrder', req.params.id);
      if (order.status !== 'APPROVED' && order.status !== 'PROCESSING') {
        throw new BusinessRuleError('Can only fulfill APPROVED sales orders');
      }

      let totalCogs = ZERO;

      for (const item of order.items) {
        const balance = await tx.stockBalance.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId } },
        });
        const qty = toDecimal(item.quantity);
        if (!balance || toDecimal(balance.quantityOnHand).lessThan(qty)) {
          throw new BusinessRuleError(`Insufficient stock in warehouse for product ${item.productId}`);
        }

        const activeRes = await tx.stockReservation.findFirst({
          where: { referenceType: 'SALES_ORDER', referenceId: order.id, productId: item.productId, warehouseId, status: 'ACTIVE' },
        });

        const newQty = toDecimal(balance.quantityOnHand).minus(qty);
        const newReserved = activeRes
          ? toDecimal(balance.quantityReserved).minus(toDecimal(activeRes.quantity))
          : toDecimal(balance.quantityReserved);

        const updateBal = await tx.stockBalance.updateMany({
          where: { id: balance.id, version: balance.version },
          data: {
            quantityOnHand: newQty,
            quantityReserved: newReserved.lessThan(ZERO) ? ZERO : newReserved,
            version: { increment: 1 },
          },
        });
        if (updateBal.count === 0) throw new ConflictError('Concurrent stock modification detected');

        if (activeRes) {
          await tx.stockReservation.update({ where: { id: activeRes.id }, data: { status: 'CONSUMED' } });
        }

        const unitCost = toDecimal(balance.averageCost);
        const cogs = roundMoney(qty.times(unitCost));
        totalCogs = totalCogs.plus(cogs);

        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: item.productId,
            warehouseId,
            movementType: 'SALE_OUT',
            referenceType: 'SALES_ORDER',
            referenceId: order.id,
            quantity: qty,
            unitCost,
            totalCost: cogs,
            runningBalance: newQty,
            createdById: userId,
          },
        });

        await tx.salesOrderItem.update({
          where: { id: item.id },
          data: { fulfilledQty: qty },
        });
      }

      if (totalCogs.greaterThan(ZERO)) {
        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-COGS-${order.soNumber}`,
          description: `COGS for Sales Order ${order.soNumber}`,
          referenceType: 'SALES_ORDER',
          referenceId: order.id,
          userId,
          lines: [
            { accountCode: '5000', description: `COGS (${order.soNumber})`, debitAmount: totalCogs },
            { accountCode: '1200', description: `Inventory issued (${order.soNumber})`, creditAmount: totalCogs },
          ],
        });
      }

      let generatedInvoice = null;
      if (generateInvoice) {
        const netSubtotal = toDecimal(order.subtotal).minus(toDecimal(order.discountAmount));
        generatedInvoice = await tx.invoice.create({
          data: {
            organizationId: orgId,
            invoiceNumber: `INV-${order.soNumber}`,
            invoiceType: 'SALES',
            customerId: order.customerId,
            salesOrderId: order.id,
            subtotal: netSubtotal,
            taxAmount: order.taxAmount,
            totalAmount: order.totalAmount,
            status: 'POSTED',
            postedAt: new Date(),
            items: {
              create: order.items.map((item) => ({
                productId: item.productId,
                salesOrderItemId: item.id,
                description: item.description || item.product.name,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                taxRate: item.taxRate,
                taxAmount: item.taxAmount,
                totalPrice: item.totalPrice,
              })),
            },
          },
        });

        await postSystemJournal(tx, {
          organizationId: orgId,
          entryNumber: `JE-SINV-${order.soNumber}`,
          description: `Sales Invoice INV-${order.soNumber}`,
          referenceType: 'INVOICE',
          referenceId: generatedInvoice.id,
          invoiceId: generatedInvoice.id,
          userId,
          lines: [
            { accountCode: '1100', description: `AR for INV-${order.soNumber}`, debitAmount: toDecimal(order.totalAmount) },
            { accountCode: '4000', description: `Sales Revenue (${order.soNumber})`, creditAmount: netSubtotal },
            ...(toDecimal(order.taxAmount).greaterThan(ZERO)
              ? [{ accountCode: '2200', description: `Tax Payable (${order.soNumber})`, creditAmount: toDecimal(order.taxAmount) }]
              : []),
          ],
        });
      }

      const updatedOrder = await tx.salesOrder.update({
        where: { id: order.id },
        data: { status: generateInvoice ? 'INVOICED' : 'FULFILLED', fulfilledAt: new Date() },
      });

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'FULFILL_SO',
          resource: 'sales_orders',
          resourceId: order.id,
          newValues: { warehouseId, invoiceId: generatedInvoice?.id },
        },
        tx
      );

      return { salesOrder: updatedOrder, invoice: generatedInvoice };
    });

    sendSuccess(res, result, 'Sales order fulfilled, stock deducted, and accounting posted');
  } catch (e) { next(e); }
});

export default router;
