import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { NotFoundError, BusinessRuleError, ConflictError } from '../../common/errors';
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
    taxRate: z.number().min(0).max(1).default(0.10)
  })).min(1)
});

router.get('/', authorize('invoices:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const { type, status } = req.query;

    const where: any = { organizationId: orgId };
    if (type) where.invoiceType = type;
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.invoice.findMany({
        where, skip, take,
        include: {
          vendor: true,
          customer: true,
          items: true,
          payments: { include: { payment: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.invoice.count({ where })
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
        purchaseOrder: true,
        salesOrder: true,
        items: true,
        payments: { include: { payment: true } }
      }
    });
    if (!invoice) throw new NotFoundError('Invoice', req.params.id);
    sendSuccess(res, invoice);
  } catch (e) { next(e); }
});

router.post('/', authorize('invoices:create'), async (req, res, next) => {
  try {
    const dto = invoiceSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const idempotencyKey = req.headers['x-idempotency-key'] as string;

    // Idempotency check
    if (idempotencyKey) {
      const existing = await prisma.invoice.findUnique({ where: { idempotencyKey } });
      if (existing) return sendSuccess(res, existing, 'Duplicate invoice request prevented (idempotent)');
    }

    // Duplicate invoice number check per org
    const dupNumber = await prisma.invoice.findFirst({
      where: { organizationId: orgId, invoiceNumber: dto.invoiceNumber }
    });
    if (dupNumber) throw new ConflictError(`Invoice '${dto.invoiceNumber}' already exists in organization`);

    let subtotal = 0;
    let taxAmount = 0;
    const itemsData = dto.items.map(i => {
      const lineSubtotal = i.quantity * i.unitPrice;
      const lineTax = lineSubtotal * i.taxRate;
      subtotal += lineSubtotal;
      taxAmount += lineTax;
      return {
        productId: i.productId,
        description: i.description,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        taxRate: i.taxRate,
        taxAmount: lineTax,
        totalPrice: lineSubtotal + lineTax
      };
    });

    const invoice = await prisma.invoice.create({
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
        totalAmount: subtotal + taxAmount,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes,
        idempotencyKey,
        status: 'DRAFT',
        items: { create: itemsData }
      },
      include: { items: true }
    });
    sendCreated(res, invoice, 'Invoice created');
  } catch (e) { next(e); }
});

router.post('/:id/post', authorize('invoices:post'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const invoice = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id: req.params.id, organizationId: orgId },
        include: { items: true }
      });
      if (!inv) throw new NotFoundError('Invoice', req.params.id);
      if (inv.status === 'POSTED') throw new BusinessRuleError('Invoice is already posted');

      // Update invoice to POSTED
      return tx.invoice.update({
        where: { id: inv.id },
        data: { status: 'POSTED', postedAt: new Date() }
      });
    });

    sendSuccess(res, invoice, 'Invoice posted to financial ledger');
  } catch (e) { next(e); }
});

export default router;
