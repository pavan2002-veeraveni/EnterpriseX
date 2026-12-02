import { Express } from 'express';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'EnterpriseX ERP API',
    version: '1.0.0',
    description: 'Integrated Finance, Procurement, Inventory & Sales REST API with RBAC, Double-Entry Accounting, Three-Way Matching, and Idempotency.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/register': { post: { tags: ['Auth'], summary: 'Register a new user account', responses: { '201': { description: 'Account created' }, '400': { description: 'Validation error' }, '409': { description: 'Email already exists' } } } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Authenticate user and obtain JWT + refresh tokens', responses: { '200': { description: 'Authenticated' }, '401': { description: 'Invalid credentials' } } } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate refresh token', responses: { '200': { description: 'Rotated' } } } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke refresh token(s)', responses: { '200': { description: 'Logged out' } } } },
    '/auth/profile': { get: { tags: ['Auth'], summary: 'Current user profile, roles & permissions', responses: { '200': { description: 'OK' } } } },
    '/auth/change-password': { patch: { tags: ['Auth'], summary: 'Change password and revoke existing sessions', responses: { '200': { description: 'Updated' } } } },
    '/users': { get: { tags: ['Users'], summary: 'List organization users', responses: { '200': { description: 'Paginated list' } } }, post: { tags: ['Users'], summary: 'Create user with roles', responses: { '201': { description: 'Created' } } } },
    '/users/roles': { get: { tags: ['Users'], summary: 'List roles and permissions', responses: { '200': { description: 'OK' } } } },
    '/organizations': { get: { tags: ['Organization'], summary: 'Get current organization', responses: { '200': { description: 'OK' } } } },
    '/branches': { get: { tags: ['Organization'], summary: 'List branches', responses: { '200': { description: 'OK' } } }, post: { tags: ['Organization'], summary: 'Create branch', responses: { '201': { description: 'Created' } } } },
    '/departments': { get: { tags: ['Organization'], summary: 'List departments', responses: { '200': { description: 'OK' } } }, post: { tags: ['Organization'], summary: 'Create department', responses: { '201': { description: 'Created' } } } },
    '/warehouses': { get: { tags: ['Organization'], summary: 'List warehouses', responses: { '200': { description: 'OK' } } }, post: { tags: ['Organization'], summary: 'Create warehouse', responses: { '201': { description: 'Created' } } } },
    '/vendors': { get: { tags: ['Vendors'], summary: 'List vendors', responses: { '200': { description: 'OK' } } }, post: { tags: ['Vendors'], summary: 'Create vendor', responses: { '201': { description: 'Created' } } } },
    '/customers': { get: { tags: ['Customers'], summary: 'List customers', responses: { '200': { description: 'OK' } } }, post: { tags: ['Customers'], summary: 'Create customer', responses: { '201': { description: 'Created' } } } },
    '/products': { get: { tags: ['Products'], summary: 'List products', responses: { '200': { description: 'OK' } } }, post: { tags: ['Products'], summary: 'Create product', responses: { '201': { description: 'Created' } } } },
    '/products/categories': { get: { tags: ['Products'], summary: 'List product categories', responses: { '200': { description: 'OK' } } }, post: { tags: ['Products'], summary: 'Create category', responses: { '201': { description: 'Created' } } } },
    '/purchase-requisitions': { get: { tags: ['Procurement'], summary: 'List PRs', responses: { '200': { description: 'OK' } } }, post: { tags: ['Procurement'], summary: 'Create PR', responses: { '201': { description: 'Created' } } } },
    '/purchase-requisitions/{id}/submit': { post: { tags: ['Procurement'], summary: 'Submit PR (DRAFT -> PENDING_APPROVAL)', responses: { '200': { description: 'Submitted' } } } },
    '/purchase-requisitions/{id}/approve': { post: { tags: ['Procurement'], summary: 'Approve PR (limit checked)', responses: { '200': { description: 'Approved' } } } },
    '/purchase-requisitions/{id}/convert-to-po': { post: { tags: ['Procurement'], summary: 'Convert approved PR into PO', responses: { '201': { description: 'Converted' } } } },
    '/purchase-orders': { get: { tags: ['Procurement'], summary: 'List POs', responses: { '200': { description: 'OK' } } }, post: { tags: ['Procurement'], summary: 'Create PO (idempotent)', responses: { '201': { description: 'Created' } } } },
    '/purchase-orders/{id}/submit': { post: { tags: ['Procurement'], summary: 'Submit PO', responses: { '200': { description: 'OK' } } } },
    '/purchase-orders/{id}/approve': { post: { tags: ['Procurement'], summary: 'Approve PO (limit checked)', responses: { '200': { description: 'OK' } } } },
    '/purchase-orders/{id}/send': { post: { tags: ['Procurement'], summary: 'Mark PO SENT_TO_VENDOR', responses: { '200': { description: 'OK' } } } },
    '/goods-receipts': { get: { tags: ['Procurement'], summary: 'List GRNs', responses: { '200': { description: 'OK' } } }, post: { tags: ['Procurement'], summary: 'Post GRN, update weighted-avg stock & GL Inventory/GRNI journal', responses: { '201': { description: 'Posted' } } } },
    '/inventory/balances': { get: { tags: ['Inventory'], summary: 'List warehouse stock balances', responses: { '200': { description: 'OK' } } } },
    '/inventory/alerts/low-stock': { get: { tags: ['Inventory'], summary: 'Low stock alerts', responses: { '200': { description: 'OK' } } } },
    '/inventory/adjust': { post: { tags: ['Inventory'], summary: 'Adjust stock with optimistic concurrency lock', responses: { '200': { description: 'OK' } } } },
    '/stock-ledger': { get: { tags: ['Inventory'], summary: 'Immutable stock movement history', responses: { '200': { description: 'OK' } } } },
    '/stock-transfers': { get: { tags: ['Inventory'], summary: 'List transfers', responses: { '200': { description: 'OK' } } }, post: { tags: ['Inventory'], summary: 'Create transfer', responses: { '201': { description: 'Created' } } } },
    '/stock-transfers/{id}/complete': { post: { tags: ['Inventory'], summary: 'Complete transfer & update both warehouses', responses: { '200': { description: 'Completed' } } } },
    '/sales-orders': { get: { tags: ['Sales'], summary: 'List SOs', responses: { '200': { description: 'OK' } } }, post: { tags: ['Sales'], summary: 'Create SO', responses: { '201': { description: 'Created' } } } },
    '/sales-orders/{id}/submit': { post: { tags: ['Sales'], summary: 'Submit SO', responses: { '200': { description: 'OK' } } } },
    '/sales-orders/{id}/approve': { post: { tags: ['Sales'], summary: 'Approve SO & reserve stock', responses: { '200': { description: 'OK' } } } },
    '/sales-orders/{id}/fulfill': { post: { tags: ['Sales'], summary: 'Fulfill SO, deduct stock, post COGS & Sales Invoice', responses: { '200': { description: 'Fulfilled' } } } },
    '/invoices': { get: { tags: ['Invoices'], summary: 'List invoices', responses: { '200': { description: 'OK' } } }, post: { tags: ['Invoices'], summary: 'Create invoice (3-way match + idempotency)', responses: { '201': { description: 'Created' } } } },
    '/invoices/{id}/post': { post: { tags: ['Invoices'], summary: 'Post invoice & generate GL journal', responses: { '200': { description: 'Posted' } } } },
    '/invoices/{id}/cancel': { post: { tags: ['Invoices'], summary: 'Cancel/reverse invoice with GL reversal', responses: { '200': { description: 'Reversed' } } } },
    '/payments': { get: { tags: ['Payments'], summary: 'List payments', responses: { '200': { description: 'OK' } } }, post: { tags: ['Payments'], summary: 'Record payment allocation & GL journal', responses: { '201': { description: 'Created' } } } },
    '/payments/{id}/reverse': { post: { tags: ['Payments'], summary: 'Reverse posted payment', responses: { '200': { description: 'Reversed' } } } },
    '/accounts': { get: { tags: ['Finance'], summary: 'Chart of Accounts', responses: { '200': { description: 'OK' } } }, post: { tags: ['Finance'], summary: 'Create GL account', responses: { '201': { description: 'Created' } } } },
    '/accounts/taxes': { get: { tags: ['Finance'], summary: 'List tax configurations', responses: { '200': { description: 'OK' } } }, post: { tags: ['Finance'], summary: 'Create tax config', responses: { '201': { description: 'Created' } } } },
    '/journals': { get: { tags: ['Finance'], summary: 'List journals', responses: { '200': { description: 'OK' } } }, post: { tags: ['Finance'], summary: 'Create balanced double-entry journal', responses: { '201': { description: 'Created' } } } },
    '/journals/{id}/post': { post: { tags: ['Finance'], summary: 'Post journal entry', responses: { '200': { description: 'Posted' } } } },
    '/journals/{id}/reverse': { post: { tags: ['Finance'], summary: 'Reverse posted journal entry', responses: { '200': { description: 'Reversed' } } } },
    '/financial-periods': { get: { tags: ['Finance'], summary: 'List financial periods', responses: { '200': { description: 'OK' } } }, post: { tags: ['Finance'], summary: 'Create financial period', responses: { '201': { description: 'Created' } } } },
    '/approvals/pending': { get: { tags: ['Approvals'], summary: 'List pending approval requests', responses: { '200': { description: 'OK' } } } },
    '/approvals/{id}/action': { post: { tags: ['Approvals'], summary: 'Approve/reject with monetary limit check', responses: { '200': { description: 'Updated' } } } },
    '/reports/dashboard': { get: { tags: ['Reporting'], summary: 'Executive KPI metrics & trends', responses: { '200': { description: 'OK' } } } },
    '/reports/trial-balance': { get: { tags: ['Reporting'], summary: 'General ledger trial balance', responses: { '200': { description: 'OK' } } } },
    '/reports/profit-loss': { get: { tags: ['Reporting'], summary: 'Profit & Loss statement', responses: { '200': { description: 'OK' } } } },
    '/reports/export/{reportType}': { get: { tags: ['Reporting'], summary: 'Export financial report (csv/json)', responses: { '200': { description: 'Exported' } } } },
    '/integrations/logs': { get: { tags: ['Integrations'], summary: 'List integration logs', responses: { '200': { description: 'OK' } } } },
    '/integrations/notifications/email': { post: { tags: ['Integrations'], summary: 'Queue mock email notification', responses: { '200': { description: 'Queued' } } } },
    '/integrations/documents': { post: { tags: ['Integrations'], summary: 'Upload vendor document', responses: { '201': { description: 'Uploaded' } } } },
    '/integrations/vendors/sync-po/{poId}': { post: { tags: ['Integrations'], summary: 'Sync PO to mock vendor API', responses: { '200': { description: 'Synced' } } } },
    '/integrations/webhooks/vendor': { post: { tags: ['Integrations'], summary: 'Receive HMAC-SHA256 verified vendor webhook', responses: { '200': { description: 'Verified' } } } },
    '/integrations/accounting/import': { post: { tags: ['Integrations'], summary: 'Import balanced journal batch', responses: { '201': { description: 'Imported' } } } },
    '/audit-logs': { get: { tags: ['Audit'], summary: 'List immutable audit logs', responses: { '200': { description: 'OK' } } } },
  },
};

export function registerSwagger(app: Express): void {
  app.get('/api/v1/docs/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.get('/api/v1/docs', (_req, res) => {
    res.type('html').send(`<!DOCTYPE html>
<html>
<head><title>EnterpriseX API Docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" /></head>
<body>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/api/v1/docs/openapi.json', dom_id: '#swagger-ui' });</script>
</body></html>`);
  });
}
