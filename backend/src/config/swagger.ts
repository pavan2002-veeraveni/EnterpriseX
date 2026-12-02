import { Express } from 'express';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'EnterpriseX ERP API',
    version: '1.0.0',
    description: 'Integrated Finance, Procurement, Inventory & Sales REST API',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': { post: { tags: ['Auth'], summary: 'Authenticate user and obtain JWT pair', responses: { '200': { description: 'OK' } } } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate refresh token', responses: { '200': { description: 'OK' } } } },
    '/users': { get: { tags: ['Users'], summary: 'List organization users', responses: { '200': { description: 'OK' } } } },
    '/purchase-requisitions': { get: { tags: ['Procurement'], summary: 'List requisitions', responses: { '200': { description: 'OK' } } }, post: { tags: ['Procurement'], summary: 'Create requisition', responses: { '201': { description: 'Created' } } } },
    '/purchase-orders': { get: { tags: ['Procurement'], summary: 'List POs', responses: { '200': { description: 'OK' } } }, post: { tags: ['Procurement'], summary: 'Create PO', responses: { '201': { description: 'Created' } } } },
    '/goods-receipts': { post: { tags: ['Procurement'], summary: 'Post Goods Receipt & Inventory/GRNI Journal', responses: { '201': { description: 'Created' } } } },
    '/inventory/balances': { get: { tags: ['Inventory'], summary: 'List stock balances', responses: { '200': { description: 'OK' } } } },
    '/inventory/adjust': { post: { tags: ['Inventory'], summary: 'Adjust stock with optimistic lock', responses: { '200': { description: 'OK' } } } },
    '/stock-transfers': { post: { tags: ['Inventory'], summary: 'Create inter-warehouse transfer', responses: { '201': { description: 'Created' } } } },
    '/sales-orders': { post: { tags: ['Sales'], summary: 'Create sales order', responses: { '201': { description: 'Created' } } } },
    '/sales-orders/{id}/fulfill': { post: { tags: ['Sales'], summary: 'Fulfill SO, deduct stock, post COGS & Sales Invoice', responses: { '200': { description: 'OK' } } } },
    '/invoices': { post: { tags: ['Invoices'], summary: 'Create invoice with 3-way match & idempotency', responses: { '201': { description: 'Created' } } } },
    '/invoices/{id}/post': { post: { tags: ['Invoices'], summary: 'Post invoice & create double-entry GL journal', responses: { '200': { description: 'OK' } } } },
    '/payments': { post: { tags: ['Payments'], summary: 'Record payment allocation & post GL journal', responses: { '201': { description: 'Created' } } } },
    '/journals': { post: { tags: ['Finance'], summary: 'Create balanced double-entry journal', responses: { '201': { description: 'Created' } } } },
    '/journals/{id}/post': { post: { tags: ['Finance'], summary: 'Post journal entry', responses: { '200': { description: 'OK' } } } },
    '/journals/{id}/reverse': { post: { tags: ['Finance'], summary: 'Reverse posted journal entry', responses: { '200': { description: 'OK' } } } },
    '/approvals/pending': { get: { tags: ['Approvals'], summary: 'List pending approval requests', responses: { '200': { description: 'OK' } } } },
    '/reports/dashboard': { get: { tags: ['Reporting'], summary: 'Executive KPI metrics & trends', responses: { '200': { description: 'OK' } } } },
    '/reports/trial-balance': { get: { tags: ['Reporting'], summary: 'General ledger trial balance', responses: { '200': { description: 'OK' } } } },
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
