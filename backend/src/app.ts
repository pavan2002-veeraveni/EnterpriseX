import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import { config } from './config';
import { logger } from './config/logger';
import { registerSwagger } from './config/swagger';
import { requestIdMiddleware } from './middleware/requestId';
import { generalRateLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';

import authRoutes from './modules/auth/auth.router';
import userRoutes from './modules/users/user.router';
import organizationRoutes from './modules/organizations/organization.router';
import branchRoutes from './modules/branches/branch.router';
import departmentRoutes from './modules/departments/department.router';
import warehouseRoutes from './modules/warehouses/warehouse.router';
import vendorRoutes from './modules/vendors/vendor.router';
import customerRoutes from './modules/customers/customer.router';
import productRoutes from './modules/products/product.router';
import purchaseRequisitionRoutes from './modules/procurement/purchase-requisitions/pr.router';
import purchaseOrderRoutes from './modules/procurement/purchase-orders/po.router';
import goodsReceiptRoutes from './modules/procurement/goods-receipts/gr.router';
import inventoryRoutes from './modules/inventory/inventory.router';
import stockLedgerRoutes from './modules/inventory/stock-ledger/stock-ledger.router';
import stockTransferRoutes from './modules/inventory/stock-transfers/stock-transfer.router';
import salesOrderRoutes from './modules/sales/sales-orders/so.router';
import invoiceRoutes from './modules/invoices/invoice.router';
import paymentRoutes from './modules/payments/payment.router';
import accountRoutes from './modules/finance/accounts/account.router';
import journalRoutes from './modules/finance/journals/journal.router';
import financialPeriodRoutes from './modules/finance/periods/period.router';
import approvalRoutes from './modules/approvals/approval.router';
import reportRoutes from './modules/reporting/report.router';
import auditRoutes from './modules/audit/audit.router';
import integrationRoutes from './modules/integrations/integration.router';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet({
    contentSecurityPolicy: false,
  }));
  app.use(cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        origin === config.FRONTEND_URL ||
        (process.env.VERCEL === '1' && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin))
      ) {
        callback(null, true);
        return;
      }
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'X-Idempotency-Key'],
  }));
  app.use(compression());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestIdMiddleware);
  app.use(morgan('combined', {
    stream: { write: (msg) => logger.http(msg.trim()) },
    skip: (req) => req.url === '/health',
  }));

  app.use('/api', generalRateLimiter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
  });

  registerSwagger(app);

  const apiRouter = express.Router();
  apiRouter.use('/auth', authRoutes);
  apiRouter.use('/users', userRoutes);
  apiRouter.use('/organizations', organizationRoutes);
  apiRouter.use('/branches', branchRoutes);
  apiRouter.use('/departments', departmentRoutes);
  apiRouter.use('/warehouses', warehouseRoutes);
  apiRouter.use('/vendors', vendorRoutes);
  apiRouter.use('/customers', customerRoutes);
  apiRouter.use('/products', productRoutes);
  apiRouter.use('/purchase-requisitions', purchaseRequisitionRoutes);
  apiRouter.use('/purchase-orders', purchaseOrderRoutes);
  apiRouter.use('/goods-receipts', goodsReceiptRoutes);
  apiRouter.use('/inventory', inventoryRoutes);
  apiRouter.use('/stock-ledger', stockLedgerRoutes);
  apiRouter.use('/stock-transfers', stockTransferRoutes);
  apiRouter.use('/sales-orders', salesOrderRoutes);
  apiRouter.use('/invoices', invoiceRoutes);
  apiRouter.use('/payments', paymentRoutes);
  apiRouter.use('/accounts', accountRoutes);
  apiRouter.use('/journals', journalRoutes);
  apiRouter.use('/financial-periods', financialPeriodRoutes);
  apiRouter.use('/approvals', approvalRoutes);
  apiRouter.use('/reports', reportRoutes);
  apiRouter.use('/audit-logs', auditRoutes);
  apiRouter.use('/integrations', integrationRoutes);

  app.use('/api/v1', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  app.use(errorHandler);

  return app;
}
