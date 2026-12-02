import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Express API Contract & Security Smoke Tests (Supertest)', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('GET /api/v1/docs/openapi.json returns valid OpenAPI 3.0 spec', async () => {
    const res = await request(app).get('/api/v1/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/invoices/{id}/post']).toBeDefined();
  });

  it('GET /api/v1/docs serves Swagger UI HTML', async () => {
    const res = await request(app).get('/api/v1/docs');
    expect(res.status).toBe(200);
    expect(res.text).toContain('SwaggerUIBundle');
  });

  it('rejects unauthenticated access to protected ERP endpoints with 401', async () => {
    const endpoints = [
      '/api/v1/users',
      '/api/v1/purchase-orders',
      '/api/v1/sales-orders',
      '/api/v1/invoices',
      '/api/v1/journals',
      '/api/v1/inventory/balances',
      '/api/v1/reports/dashboard',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('validates login request body via Zod and returns 400 on malformed input', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validates signup request body via Zod and rejects weak/mismatched passwords or admin role escalation', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Test',
        lastName: 'User',
        email: 'bad-email',
        password: 'weak',
        confirmPassword: 'different',
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const adminRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Test',
        lastName: 'Admin',
        email: 'escalate@enterprisex.com',
        role: 'ERP_ADMIN',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      });
    expect(adminRes.status).toBe(400);
    expect(adminRes.body.error.code).toBe('VALIDATION_ERROR');
  });
});
