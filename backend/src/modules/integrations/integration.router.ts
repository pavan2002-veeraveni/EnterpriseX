import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';
import { prisma } from '../../database/client';
import { addJob, QUEUE_NAMES } from '../../jobs/queue';
import { config } from '../../config';
import { BusinessRuleError, NotFoundError, AuthenticationError } from '../../common/errors';
import { toDecimal, ZERO, MONEY_TOLERANCE } from '../../common/decimal';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const router = Router();

// Ensure upload directory exists (use /tmp on read-only serverless filesystems)
const uploadDir = path.resolve(process.env.VERCEL === '1' ? '/tmp/uploads' : config.STORAGE_PATH);
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Webhook endpoint (HMAC-SHA256 verified, no user JWT required)
router.post('/webhooks/vendor', async (req, res, next) => {
  try {
    const signature = req.headers['x-webhook-signature'] as string | undefined;
    const secret = process.env.VENDOR_WEBHOOK_SECRET || 'sandbox_vendor_webhook_secret';
    const expected = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body || {}))
      .digest('hex');

    const sigBuf = signature ? Buffer.from(signature) : null;
    const expBuf = Buffer.from(expected);
    if (!sigBuf || sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new AuthenticationError('Invalid webhook signature');
    }

    const log = await prisma.integrationLog.create({
      data: {
        organizationId: (req.body?.organizationId as string) || null,
        integration: 'MOCK_VENDOR_WEBHOOK',
        direction: 'INBOUND',
        payload: req.body,
        response: { received: true },
        statusCode: 200,
        success: true,
      },
    });

    sendSuccess(res, log, 'Vendor webhook verified and recorded (sandbox)');
  } catch (e) { next(e); }
});

router.use(authenticate);

const mockEmailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

const accountingImportSchema = z.object({
  periodId: z.string().uuid(),
  entries: z.array(z.object({
    entryNumber: z.string().min(1),
    description: z.string().min(1),
    lines: z.array(z.object({
      accountCode: z.string().min(1),
      debitAmount: z.number().min(0).default(0),
      creditAmount: z.number().min(0).default(0),
    })).min(2),
  })).min(1),
});

router.get('/logs', authorize('reports:read'), async (req, res, next) => {
  try {
    const { skip, take, page, pageSize } = getPagination(req);
    const orgId = req.user!.orgId;
    const [items, total] = await Promise.all([
      prisma.integrationLog.findMany({
        where: { organizationId: orgId },
        skip, take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.integrationLog.count({ where: { organizationId: orgId } }),
    ]);
    sendPaginated(res, items, total, page, pageSize);
  } catch (e) { next(e); }
});

router.post('/notifications/email', authorize('reports:read'), async (req, res, next) => {
  try {
    const dto = mockEmailSchema.parse(req.body);
    const orgId = req.user!.orgId;

    await addJob(QUEUE_NAMES.NOTIFICATIONS, 'SEND_EMAIL', { ...dto, organizationId: orgId });
    const log = await prisma.integrationLog.create({
      data: {
        organizationId: orgId,
        integration: 'MOCK_SMTP_EMAIL',
        direction: 'OUTBOUND',
        payload: dto,
        response: { status: 'queued_mock', isMock: true },
        statusCode: 202,
        success: true,
      },
    });
    sendSuccess(res, log, 'Email notification queued (sandbox/mock integration)');
  } catch (e) { next(e); }
});

router.post('/documents', authorize('vendors:update'), upload.single('file'), async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) throw new BusinessRuleError('Document file is required');

    const vendorId = req.body.vendorId as string;
    const documentType = (req.body.documentType as string) || 'COMPLIANCE';
    if (!vendorId) throw new BusinessRuleError('vendorId is required');

    const vendor = await prisma.vendor.findFirst({
      where: { id: vendorId, organizationId: req.user!.orgId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundError('Vendor', vendorId);

    const doc = await prisma.vendorDocument.create({
      data: {
        vendorId,
        documentType,
        fileName: file.originalname,
        filePath: file.path,
      },
    });

    await prisma.integrationLog.create({
      data: {
        organizationId: req.user!.orgId,
        integration: 'LOCAL_DOCUMENT_STORAGE',
        direction: 'OUTBOUND',
        payload: { vendorId, fileName: file.originalname, size: file.size },
        response: { documentId: doc.id },
        statusCode: 201,
        success: true,
      },
    });

    sendCreated(res, doc, 'Document uploaded to local storage');
  } catch (e) { next(e); }
});

router.post('/vendors/sync-po/:poId', authorize('purchase_orders:read'), async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.poId, organizationId: orgId },
      include: { vendor: true, items: true },
    });
    if (!po) throw new NotFoundError('PurchaseOrder', req.params.poId);

    const mockResponse = {
      externalOrderRef: `EXT-${po.poNumber}`,
      vendorCode: po.vendor.code,
      acknowledgedAt: new Date().toISOString(),
      isMock: true,
    };

    const log = await prisma.integrationLog.create({
      data: {
        organizationId: orgId,
        integration: 'MOCK_VENDOR_API',
        direction: 'OUTBOUND',
        payload: { poNumber: po.poNumber, totalAmount: po.totalAmount.toString() },
        response: mockResponse,
        statusCode: 200,
        success: true,
      },
    });

    sendSuccess(res, { sync: mockResponse, logId: log.id }, 'PO synced with mock vendor API');
  } catch (e) { next(e); }
});

router.post('/accounting/import', authorize('journals:create'), async (req, res, next) => {
  try {
    const dto = accountingImportSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const userId = req.user!.sub;

    const period = await prisma.financialPeriod.findFirst({
      where: { id: dto.periodId, organizationId: orgId, status: 'OPEN' },
    });
    if (!period) throw new BusinessRuleError('Financial period not found or not OPEN');

    const imported = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const entry of dto.entries) {
        let debits = ZERO;
        let credits = ZERO;
        const linesData = [];

        for (let i = 0; i < entry.lines.length; i++) {
          const l = entry.lines[i];
          const account = await tx.chartOfAccount.findUnique({
            where: { organizationId_code: { organizationId: orgId, code: l.accountCode } },
          });
          if (!account) throw new NotFoundError(`Account code ${l.accountCode}`);

          const d = toDecimal(l.debitAmount);
          const c = toDecimal(l.creditAmount);
          debits = debits.plus(d);
          credits = credits.plus(c);
          linesData.push({
            accountId: account.id,
            debitAmount: d,
            creditAmount: c,
            lineOrder: i + 1,
          });
        }

        if (debits.minus(credits).abs().greaterThan(MONEY_TOLERANCE)) {
          throw new BusinessRuleError(`Imported entry ${entry.entryNumber} is unbalanced`);
        }

        const created = await tx.journalEntry.create({
          data: {
            organizationId: orgId,
            periodId: period.id,
            entryNumber: entry.entryNumber,
            description: entry.description,
            referenceType: 'ACCOUNTING_IMPORT',
            createdById: userId,
            isPosted: false,
            lines: { create: linesData },
          },
          include: { lines: true },
        });
        results.push(created);
      }

      await recordAuditLog(
        {
          organizationId: orgId,
          userId,
          action: 'ACCOUNTING_IMPORT',
          resource: 'journals',
          newValues: { importedCount: results.length },
        },
        tx
      );

      return results;
    });

    sendCreated(res, { count: imported.length, entries: imported }, 'Accounting entries imported');
  } catch (e) { next(e); }
});

export default router;
