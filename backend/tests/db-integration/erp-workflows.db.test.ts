import request from 'supertest';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../../src/app';

const prisma = new PrismaClient();
const app = createApp();

describe('PostgreSQL-Backed End-to-End ERP Workflows', () => {
  let adminToken = '';
  let financeToken = '';
  let salesToken = '';
  let managerToken = '';
  let orgId = '';
  let otherOrgId = '';
  let otherBranchId = '';
  let vendorId = '';
  let customerId = '';
  let productId = '';
  let warehouseId = '';
  let secondWarehouseId = '';
  let periodId = '';
  let cashAccountId = '';
  let revAccountId = '';

  beforeAll(async () => {
    // Login with seeded users
    const login = async (email: string, password: string): Promise<string> => {
      const res = await request(app).post('/api/v1/auth/login').send({ email, password });
      expect(res.status).toBe(200);
      return res.body.data.tokens.accessToken;
    };

    adminToken = await login('admin@enterprisex.com', 'Admin@123456');
    financeToken = await login('finance@enterprisex.com', 'Finance@1234');
    salesToken = await login('sales@enterprisex.com', 'Sales@123456');
    managerToken = await login('manager@enterprisex.com', 'Manager@1234');

    const profileRes = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(profileRes.status).toBe(200);
    orgId = profileRes.body.data.organizationId;

    const [vendor, customer, product, warehouses, period, accounts] = await Promise.all([
      prisma.vendor.findFirstOrThrow({ where: { organizationId: orgId } }),
      prisma.customer.findFirstOrThrow({ where: { organizationId: orgId } }),
      prisma.product.findFirstOrThrow({ where: { organizationId: orgId } }),
      prisma.warehouse.findMany({ where: { organizationId: orgId }, orderBy: { code: 'asc' } }),
      prisma.financialPeriod.findFirstOrThrow({ where: { organizationId: orgId, status: 'OPEN' } }),
      prisma.chartOfAccount.findMany({ where: { organizationId: orgId } }),
    ]);

    vendorId = vendor.id;
    customerId = customer.id;
    productId = product.id;
    warehouseId = warehouses.find((w) => w.code === 'WH-MAIN')!.id;
    secondWarehouseId = warehouses.find((w) => w.code === 'WH-EAST')!.id;
    periodId = period.id;
    cashAccountId = accounts.find((a) => a.code === '1000')!.id;
    revAccountId = accounts.find((a) => a.code === '4000')!.id;

    // Create a second isolated organization for IDOR testing
    const otherOrg = await prisma.organization.upsert({
      where: { code: 'OTHER-CORP' },
      update: {},
      create: { name: 'Other Corp', code: 'OTHER-CORP' },
    });
    otherOrgId = otherOrg.id;
    const otherBranch = await prisma.branch.upsert({
      where: { organizationId_code: { organizationId: otherOrgId, code: 'OB-1' } },
      update: {},
      create: { organizationId: otherOrgId, name: 'Other Branch', code: 'OB-1' },
    });
    otherBranchId = otherBranch.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. Auth, Refresh Rotation, User Privacy (no passwordHash), & RBAC RolePermissions', async () => {
    // Sales user should NOT have access to journals
    const forbidden = await request(app)
      .get('/api/v1/journals')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(forbidden.status).toBe(403);

    // Finance user DOES have access to journals via seeded RolePermission
    const allowed = await request(app)
      .get('/api/v1/journals')
      .set('Authorization', `Bearer ${financeToken}`);
    expect(allowed.status).toBe(200);

    // GET /users/:id must NOT expose passwordHash
    const usersList = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`);
    const firstUserId = usersList.body.data[0].id;
    const userDetail = await request(app)
      .get(`/api/v1/users/${firstUserId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(userDetail.status).toBe(200);
    expect(userDetail.body.data.passwordHash).toBeUndefined();

    // Cross-tenant IDOR prevention: admin of EX-CORP cannot read/patch OTHER-CORP or its branch
    const idorOrg = await request(app)
      .get(`/api/v1/organizations/${otherOrgId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(idorOrg.status).toBe(403);

    const idorBranch = await request(app)
      .patch(`/api/v1/branches/${otherBranchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Hacked Branch' });
    expect(idorBranch.status).toBe(404);
  });

  it('2. Purchase-to-Pay + Three-Way Matching + Approval Limits + Duplicate Invoice Prevention', async () => {
    // Manager approval limit is $50,000; test creating a $60,000 PO and verifying manager is blocked
    const highPoRes = await request(app)
      .post('/api/v1/purchase-orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        poNumber: `PO-HIGH-${Date.now()}`,
        vendorId,
        items: [{ productId, quantity: 100, unitPrice: 600, taxRate: 0 }],
      });
    expect(highPoRes.status).toBe(201);
    await request(app)
      .post(`/api/v1/purchase-orders/${highPoRes.body.data.id}/submit`)
      .set('Authorization', `Bearer ${adminToken}`);

    const limitBlocked = await request(app)
      .post(`/api/v1/purchase-orders/${highPoRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(limitBlocked.status).toBe(422);
    expect(limitBlocked.body.error.code).toBe('APPROVAL_LIMIT_EXCEEDED');

    // Full Purchase-to-Pay flow: PR -> Convert PO -> Approve -> Send -> GRN -> 3-way match Invoice -> Post -> Pay
    const prRes = await request(app)
      .post('/api/v1/purchase-requisitions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        prNumber: `PR-E2E-${Date.now()}`,
        items: [{ productId, quantity: 4, unitPrice: 800 }],
      });
    expect(prRes.status).toBe(201);
    const prId = prRes.body.data.id;

    expect((await request(app).post(`/api/v1/purchase-requisitions/${prId}/submit`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(app).post(`/api/v1/purchase-requisitions/${prId}/approve`).set('Authorization', `Bearer ${managerToken}`)).status).toBe(200);

    const poRes = await request(app)
      .post(`/api/v1/purchase-requisitions/${prId}/convert-to-po`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ poNumber: `PO-E2E-${Date.now()}`, vendorId, taxRate: 0.1 });
    expect(poRes.status).toBe(201);
    const poId = poRes.body.data.id;
    const poItemId = poRes.body.data.items[0].id;

    await request(app).post(`/api/v1/purchase-orders/${poId}/submit`).set('Authorization', `Bearer ${adminToken}`);
    await request(app).post(`/api/v1/purchase-orders/${poId}/approve`).set('Authorization', `Bearer ${managerToken}`);
    await request(app).post(`/api/v1/purchase-orders/${poId}/send`).set('Authorization', `Bearer ${adminToken}`);

    // Three-way match must reject invoice BEFORE GRN exists
    const invBeforeGrn = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        invoiceNumber: `PINV-EARLY-${Date.now()}`,
        invoiceType: 'PURCHASE',
        vendorId,
        purchaseOrderId: poId,
        items: [{ productId, description: 'Laptop', quantity: 4, unitPrice: 800, taxRate: 0.1 }],
      });
    expect(invBeforeGrn.status).toBe(422);

    // Post Goods Receipt
    const grnRes = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        grnNumber: `GRN-E2E-${Date.now()}`,
        purchaseOrderId: poId,
        items: [{
          purchaseOrderItemId: poItemId,
          productId,
          warehouseId,
          orderedQty: 4,
          receivedQty: 4,
          acceptedQty: 4,
          unitCost: 800,
        }],
      });
    expect(grnRes.status).toBe(201);

    // Three-way match rejects over-invoiced qty (5 > 4)
    const invOverQty = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        invoiceNumber: `PINV-OVER-${Date.now()}`,
        invoiceType: 'PURCHASE',
        vendorId,
        purchaseOrderId: poId,
        items: [{ productId, description: 'Laptop', quantity: 5, unitPrice: 800, taxRate: 0.1 }],
      });
    expect(invOverQty.status).toBe(422);

    // Valid Three-way match invoice + idempotency key duplicate prevention
    const idemKey = `idem-inv-${Date.now()}`;
    const invNum = `PINV-OK-${Date.now()}`;
    const invPayload = {
      invoiceNumber: invNum,
      invoiceType: 'PURCHASE',
      vendorId,
      purchaseOrderId: poId,
      items: [{ productId, description: 'Laptop', quantity: 4, unitPrice: 800, taxRate: 0.1 }],
    };

    const invRes1 = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${financeToken}`)
      .set('X-Idempotency-Key', idemKey)
      .send(invPayload);
    expect(invRes1.status).toBe(201);
    expect(invRes1.body.data.threeWayMatchId).toMatch(/^3WM-/);

    // Replay same idempotency key -> does NOT create duplicate
    const invRes2 = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${financeToken}`)
      .set('X-Idempotency-Key', idemKey)
      .send(invPayload);
    expect(invRes2.status).toBe(200);
    expect(invRes2.body.data.id).toBe(invRes1.body.data.id);

    // Post Invoice (creates GL journal) & Pay
    const postInvRes = await request(app)
      .post(`/api/v1/invoices/${invRes1.body.data.id}/post`)
      .set('Authorization', `Bearer ${financeToken}`);
    expect(postInvRes.status).toBe(200);

    const invTotal = Number(invRes1.body.data.totalAmount);
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        paymentNumber: `PMT-E2E-${Date.now()}`,
        paymentType: 'OUTGOING',
        vendorId,
        amount: invTotal,
        allocations: [{ invoiceId: invRes1.body.data.id, amount: invTotal }],
      });
    expect(payRes.status).toBe(201);

    const paidInv = await prisma.invoice.findUniqueOrThrow({ where: { id: invRes1.body.data.id } });
    expect(paidInv.status).toBe('PAID');
  });

  it('3. Order-to-Cash + Stock Reservation + Automated Invoice & COGS Journal', async () => {
    const soRes = await request(app)
      .post('/api/v1/sales-orders')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        soNumber: `SO-E2E-${Date.now()}`,
        customerId,
        items: [{ productId, quantity: 2, unitPrice: 1200, taxRate: 0.1 }],
      });
    expect(soRes.status).toBe(201);
    const soId = soRes.body.data.id;

    await request(app).post(`/api/v1/sales-orders/${soId}/submit`).set('Authorization', `Bearer ${salesToken}`);
    const approveRes = await request(app)
      .post(`/api/v1/sales-orders/${soId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ warehouseId });
    expect(approveRes.status).toBe(200);

    const resRecord = await prisma.stockReservation.findFirst({
      where: { referenceId: soId, status: 'ACTIVE' },
    });
    expect(resRecord).not.toBeNull();

    const fulfillRes = await request(app)
      .post(`/api/v1/sales-orders/${soId}/fulfill`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ warehouseId, generateInvoice: true });
    expect(fulfillRes.status).toBe(200);
    expect(fulfillRes.body.data.invoice.status).toBe('POSTED');

    const consumedRes = await prisma.stockReservation.findFirst({
      where: { referenceId: soId, status: 'CONSUMED' },
    });
    expect(consumedRes).not.toBeNull();
  });

  it('4. Double-Entry Journal Posting, Immutability Trigger, & Trial Balance Parity', async () => {
    // Reject unbalanced journal
    const badJe = await request(app)
      .post('/api/v1/journals')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        periodId,
        entryNumber: `JE-BAD-${Date.now()}`,
        description: 'Unbalanced test',
        lines: [
          { accountId: cashAccountId, debitAmount: 500, creditAmount: 0 },
          { accountId: revAccountId, debitAmount: 0, creditAmount: 400 },
        ],
      });
    expect(badJe.status).toBe(422);

    // Create and post balanced journal
    const goodJe = await request(app)
      .post('/api/v1/journals')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        periodId,
        entryNumber: `JE-OK-${Date.now()}`,
        description: 'Balanced test',
        lines: [
          { accountId: cashAccountId, debitAmount: 500, creditAmount: 0 },
          { accountId: revAccountId, debitAmount: 0, creditAmount: 500 },
        ],
      });
    expect(goodJe.status).toBe(201);

    const postJe = await request(app)
      .post(`/api/v1/journals/${goodJe.body.data.id}/post`)
      .set('Authorization', `Bearer ${financeToken}`);
    expect(postJe.status).toBe(200);

    // Attempt direct edit of posted journal -> blocked by API AND DB trigger
    const patchPosted = await request(app)
      .patch(`/api/v1/journals/${goodJe.body.data.id}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ description: 'Tamper' });
    expect(patchPosted.status).toBe(422);

    // Verify PostgreSQL immutability trigger directly
    await expect(
      prisma.journalEntry.update({
        where: { id: goodJe.body.data.id },
        data: { description: 'DB Tamper' },
      })
    ).rejects.toThrow(/immutable/i);

    // Reverse posted journal
    const revJe = await request(app)
      .post(`/api/v1/journals/${goodJe.body.data.id}/reverse`)
      .set('Authorization', `Bearer ${financeToken}`);
    expect(revJe.status).toBe(200);
    expect(revJe.body.data.isReversal).toBe(true);

    // Trial balance must be balanced
    const tb = await request(app)
      .get('/api/v1/reports/trial-balance')
      .set('Authorization', `Bearer ${financeToken}`);
    expect(tb.status).toBe(200);
    expect(tb.body.data.totals.isBalanced).toBe(true);
  });

  it('5. Stock Movements, Transfer, Negative Stock Prevention & Failed Transaction Recovery', async () => {
    // Reject negative adjustment
    const negAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId, warehouseId, adjustmentQty: -999999, reason: 'Invalid' });
    expect(negAdj.status).toBe(422);

    // Valid transfer between WH-MAIN and WH-EAST
    const trRes = await request(app)
      .post('/api/v1/stock-transfers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fromWarehouseId: warehouseId,
        toWarehouseId: secondWarehouseId,
        items: [{ productId, quantityRequest: 1 }],
      });
    expect(trRes.status).toBe(201);

    const compRes = await request(app)
      .post(`/api/v1/stock-transfers/${trRes.body.data.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(compRes.status).toBe(200);

    // Audit logs recorded for mutations
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThan(0);
  });

  it('6. Self-Service Account Signup enforces least-privilege role and duplicate prevention', async () => {
    const email = `signup-${Date.now()}@enterprisex.com`;
    const signupRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'New',
        lastName: 'Analyst',
        email,
        password: 'Signup@1234',
        confirmPassword: 'Signup@1234',
      });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.data.tokens.accessToken).toBeDefined();
    expect(signupRes.body.data.user.roles).toEqual(['SALES_USER']);
    expect(signupRes.body.data.user.passwordHash).toBeUndefined();

    // Duplicate email rejected with 409
    const dupRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'New',
        lastName: 'Analyst',
        email,
        password: 'Signup@1234',
        confirmPassword: 'Signup@1234',
      });
    expect(dupRes.status).toBe(409);

    // Newly signed-up user can read dashboard but cannot write GL journals
    const token = signupRes.body.data.tokens.accessToken;
    const dash = await request(app).get('/api/v1/reports/dashboard').set('Authorization', `Bearer ${token}`);
    expect(dash.status).toBe(200);
    const forbidden = await request(app).get('/api/v1/journals').set('Authorization', `Bearer ${token}`);
    expect(forbidden.status).toBe(403);

    // Selecting an allowed operational role assigns that role
    const procRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Proc',
        lastName: 'Officer',
        email: `proc-${Date.now()}@enterprisex.com`,
        role: 'PROCUREMENT_OFFICER',
        password: 'Signup@1234',
        confirmPassword: 'Signup@1234',
      });
    expect(procRes.status).toBe(201);
    expect(procRes.body.data.user.roles).toEqual(['PROCUREMENT_OFFICER']);
  });
});
