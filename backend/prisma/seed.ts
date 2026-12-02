import { PrismaClient, AccountType, NormalBalance } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting EnterpriseX database seed...');

  // 1. Organization
  const org = await prisma.organization.upsert({
    where: { code: 'EX-CORP' },
    update: {},
    create: {
      name: 'EnterpriseX Corporation',
      code: 'EX-CORP',
      taxId: 'TAX-123456789',
      currency: 'USD',
      address: {
        street: '100 Enterprise Way',
        city: 'San Francisco',
        state: 'CA',
        country: 'USA',
        postalCode: '94105',
      },
      email: 'info@enterprisex.com',
      phone: '+1-415-555-0100',
    },
  });

  // 2. Branches
  const hqBranch = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'HQ' } },
    update: {},
    create: {
      organizationId: org.id,
      name: 'Headquarters',
      code: 'HQ',
      address: { street: '100 Enterprise Way', city: 'San Francisco', state: 'CA' },
    },
  });

  const eastBranch = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'EAST' } },
    update: {},
    create: {
      organizationId: org.id,
      name: 'East Coast Branch',
      code: 'EAST',
      address: { street: '200 Business Ave', city: 'New York', state: 'NY' },
    },
  });

  // 3. Departments
  const existingDept = await prisma.department.findFirst({ where: { branchId: hqBranch.id, code: 'FIN' } });
  const finDept =
    existingDept ||
    (await prisma.department.create({
      data: { branchId: hqBranch.id, name: 'Finance & Accounting', code: 'FIN' },
    }));

  // 4. Warehouses
  const mainWarehouse = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'WH-MAIN' } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: hqBranch.id,
      name: 'Main Warehouse',
      code: 'WH-MAIN',
    },
  });

  await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'WH-EAST' } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: eastBranch.id,
      name: 'East Warehouse',
      code: 'WH-EAST',
    },
  });

  // 5. Permissions
  const permissionDefs = [
    { resource: 'users', action: 'read' },
    { resource: 'users', action: 'create' },
    { resource: 'users', action: 'update' },
    { resource: 'users', action: 'delete' },
    { resource: 'organizations', action: 'read' },
    { resource: 'organizations', action: 'update' },
    { resource: 'vendors', action: 'read' },
    { resource: 'vendors', action: 'create' },
    { resource: 'vendors', action: 'update' },
    { resource: 'vendors', action: 'delete' },
    { resource: 'customers', action: 'read' },
    { resource: 'customers', action: 'create' },
    { resource: 'customers', action: 'update' },
    { resource: 'products', action: 'read' },
    { resource: 'products', action: 'create' },
    { resource: 'products', action: 'update' },
    { resource: 'purchase_requisitions', action: 'read' },
    { resource: 'purchase_requisitions', action: 'create' },
    { resource: 'purchase_requisitions', action: 'update' },
    { resource: 'purchase_requisitions', action: 'approve' },
    { resource: 'purchase_orders', action: 'read' },
    { resource: 'purchase_orders', action: 'create' },
    { resource: 'purchase_orders', action: 'update' },
    { resource: 'purchase_orders', action: 'approve' },
    { resource: 'goods_receipts', action: 'read' },
    { resource: 'goods_receipts', action: 'create' },
    { resource: 'goods_receipts', action: 'verify' },
    { resource: 'inventory', action: 'read' },
    { resource: 'inventory', action: 'adjust' },
    { resource: 'stock_transfers', action: 'read' },
    { resource: 'stock_transfers', action: 'create' },
    { resource: 'stock_transfers', action: 'approve' },
    { resource: 'sales_orders', action: 'read' },
    { resource: 'sales_orders', action: 'create' },
    { resource: 'sales_orders', action: 'update' },
    { resource: 'sales_orders', action: 'approve' },
    { resource: 'invoices', action: 'read' },
    { resource: 'invoices', action: 'create' },
    { resource: 'invoices', action: 'approve' },
    { resource: 'invoices', action: 'post' },
    { resource: 'payments', action: 'read' },
    { resource: 'payments', action: 'create' },
    { resource: 'payments', action: 'approve' },
    { resource: 'journals', action: 'read' },
    { resource: 'journals', action: 'create' },
    { resource: 'journals', action: 'post' },
    { resource: 'accounts', action: 'read' },
    { resource: 'accounts', action: 'create' },
    { resource: 'accounts', action: 'update' },
    { resource: 'approvals', action: 'read' },
    { resource: 'approvals', action: 'approve' },
    { resource: 'reports', action: 'read' },
    { resource: 'reports', action: 'export' },
    { resource: 'audit_logs', action: 'read' },
  ];

  const permMap: Record<string, string> = {};
  for (const perm of permissionDefs) {
    const p = await prisma.permission.upsert({
      where: { resource_action: { resource: perm.resource, action: perm.action } },
      update: {},
      create: { resource: perm.resource, action: perm.action, description: `${perm.action} ${perm.resource}` },
    });
    permMap[`${perm.resource}:${perm.action}`] = p.id;
  }

  // 6. Roles + RolePermission mappings
  const roleDefinitions = [
    {
      code: 'ERP_ADMIN',
      name: 'ERP Administrator',
      permissions: permissionDefs.map((p) => `${p.resource}:${p.action}`),
    },
    {
      code: 'FINANCE_OFFICER',
      name: 'Finance Officer',
      permissions: [
        'accounts:read', 'accounts:create', 'accounts:update',
        'journals:read', 'journals:create', 'journals:post',
        'invoices:read', 'invoices:create', 'invoices:approve', 'invoices:post',
        'payments:read', 'payments:create', 'payments:approve',
        'reports:read', 'reports:export',
        'customers:read', 'vendors:read',
        'approvals:read', 'approvals:approve',
      ],
    },
    {
      code: 'PROCUREMENT_OFFICER',
      name: 'Procurement Officer',
      permissions: [
        'vendors:read', 'vendors:create', 'vendors:update',
        'purchase_requisitions:read', 'purchase_requisitions:create', 'purchase_requisitions:update',
        'purchase_orders:read', 'purchase_orders:create', 'purchase_orders:update',
        'goods_receipts:read', 'goods_receipts:create',
        'products:read', 'inventory:read', 'invoices:read', 'invoices:create',
        'reports:read',
      ],
    },
    {
      code: 'WAREHOUSE_OPERATOR',
      name: 'Warehouse Operator',
      permissions: [
        'inventory:read', 'inventory:adjust',
        'goods_receipts:read', 'goods_receipts:create', 'goods_receipts:verify',
        'stock_transfers:read', 'stock_transfers:create', 'stock_transfers:approve',
        'products:read', 'purchase_orders:read', 'sales_orders:read',
        'reports:read',
      ],
    },
    {
      code: 'SALES_USER',
      name: 'Sales User',
      permissions: [
        'customers:read', 'customers:create', 'customers:update',
        'sales_orders:read', 'sales_orders:create', 'sales_orders:update',
        'products:read', 'inventory:read', 'invoices:read',
        'reports:read',
      ],
    },
    {
      code: 'DEPARTMENT_MANAGER',
      name: 'Department Manager',
      permissions: [
        'purchase_requisitions:read', 'purchase_requisitions:create', 'purchase_requisitions:approve',
        'purchase_orders:read', 'purchase_orders:approve',
        'sales_orders:read', 'sales_orders:approve',
        'approvals:read', 'approvals:approve',
        'reports:read', 'inventory:read',
      ],
    },
  ];

  const roleMap: Record<string, string> = {};
  for (const r of roleDefinitions) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code: r.code } },
      update: { name: r.name, isActive: true },
      create: { organizationId: org.id, code: r.code, name: r.name, isSystem: true, isActive: true },
    });
    roleMap[r.code] = role.id;

    for (const permKey of r.permissions) {
      const permId = permMap[permKey];
      if (permId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }
  }

  // 7. Users
  const users = [
    { email: 'admin@enterprisex.com', pass: 'Admin@123456', first: 'System', last: 'Administrator', role: 'ERP_ADMIN', branchId: hqBranch.id },
    { email: 'finance@enterprisex.com', pass: 'Finance@1234', first: 'Sarah', last: 'Finance', role: 'FINANCE_OFFICER', branchId: hqBranch.id },
    { email: 'procurement@enterprisex.com', pass: 'Procure@1234', first: 'John', last: 'Procurement', role: 'PROCUREMENT_OFFICER', branchId: hqBranch.id },
    { email: 'warehouse@enterprisex.com', pass: 'Warehouse@12', first: 'Mike', last: 'Warehouse', role: 'WAREHOUSE_OPERATOR', branchId: hqBranch.id },
    { email: 'sales@enterprisex.com', pass: 'Sales@123456', first: 'Emma', last: 'Sales', role: 'SALES_USER', branchId: hqBranch.id },
    { email: 'manager@enterprisex.com', pass: 'Manager@1234', first: 'David', last: 'Manager', role: 'DEPARTMENT_MANAGER', branchId: hqBranch.id },
  ];

  let adminUserId = '';
  for (const u of users) {
    const passwordHash = await bcrypt.hash(u.pass, 10);
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { isActive: true },
      create: {
        organizationId: org.id,
        branchId: u.branchId,
        departmentId: finDept.id,
        email: u.email,
        passwordHash,
        firstName: u.first,
        lastName: u.last,
      },
    });
    if (u.role === 'ERP_ADMIN') adminUserId = user.id;

    const roleId = roleMap[u.role];
    if (roleId) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId } },
        update: {},
        create: { userId: user.id, roleId },
      });
    }

    if (['ERP_ADMIN', 'DEPARTMENT_MANAGER', 'FINANCE_OFFICER'].includes(u.role)) {
      for (const mod of ['PURCHASE_ORDER', 'SALES_ORDER', 'INVOICE', 'PAYMENT']) {
        await prisma.userApprovalLimit.upsert({
          where: { userId_module: { userId: user.id, module: mod } },
          update: {},
          create: {
            userId: user.id,
            module: mod,
            limitAmount: u.role === 'ERP_ADMIN' ? 9999999 : 50000,
          },
        });
      }
    }
  }

  // 8. Categories & Products
  let cat = await prisma.productCategory.findFirst({ where: { organizationId: org.id, code: 'ELECTRONICS' } });
  if (!cat) {
    cat = await prisma.productCategory.create({
      data: { organizationId: org.id, code: 'ELECTRONICS', name: 'Electronics' },
    });
  }

  const products = [
    { sku: 'LAPTOP-001', name: 'Business Laptop 15"', cost: 800, price: 1200, reorder: 5 },
    { sku: 'MOUSE-001', name: 'Wireless Mouse', cost: 15, price: 35, reorder: 20 },
    { sku: 'KEYBOARD-001', name: 'Mechanical Keyboard', cost: 50, price: 120, reorder: 10 },
  ];

  const productIds: string[] = [];
  for (const p of products) {
    const prod = await prisma.product.upsert({
      where: { organizationId_sku: { organizationId: org.id, sku: p.sku } },
      update: {},
      create: {
        organizationId: org.id,
        sku: p.sku,
        name: p.name,
        categoryId: cat.id,
        standardCost: p.cost,
        sellingPrice: p.price,
        reorderLevel: p.reorder,
        unitOfMeasure: 'EA',
      },
    });
    productIds.push(prod.id);

    await prisma.stockBalance.upsert({
      where: { productId_warehouseId: { productId: prod.id, warehouseId: mainWarehouse.id } },
      update: {},
      create: {
        productId: prod.id,
        warehouseId: mainWarehouse.id,
        quantityOnHand: p.reorder * 3,
        averageCost: p.cost,
      },
    });
  }

  // 9. Vendors & Customers
  const vendor = await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'VENDOR-TECH' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'VENDOR-TECH',
      name: 'TechPro Supplies Inc.',
      paymentTerms: 30,
      currency: 'USD',
    },
  });

  const customer = await prisma.customer.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'CUST-001' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'CUST-001',
      name: 'Acme Corporation',
      email: 'billing@acme-corp.example',
      paymentTerms: 30,
      creditLimit: 50000,
      currency: 'USD',
    },
  });

  // 10. Chart of Accounts (including 2100 GRNI & 2200 Tax Payable & 5100 Purchase Expense)
  const accounts: Array<{ code: string; name: string; type: AccountType; normal: NormalBalance }> = [
    { code: '1000', name: 'Cash and Cash Equivalents', type: 'ASSET', normal: 'DEBIT' },
    { code: '1100', name: 'Accounts Receivable', type: 'ASSET', normal: 'DEBIT' },
    { code: '1200', name: 'Inventory', type: 'ASSET', normal: 'DEBIT' },
    { code: '2000', name: 'Accounts Payable', type: 'LIABILITY', normal: 'CREDIT' },
    { code: '2100', name: 'Accrued Liabilities (GRNI)', type: 'LIABILITY', normal: 'CREDIT' },
    { code: '2200', name: 'Tax Payable', type: 'LIABILITY', normal: 'CREDIT' },
    { code: '3000', name: 'Retained Earnings', type: 'EQUITY', normal: 'CREDIT' },
    { code: '4000', name: 'Sales Revenue', type: 'REVENUE', normal: 'CREDIT' },
    { code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE', normal: 'DEBIT' },
    { code: '5100', name: 'Purchase Expenses', type: 'EXPENSE', normal: 'DEBIT' },
  ];

  for (const acc of accounts) {
    await prisma.chartOfAccount.upsert({
      where: { organizationId_code: { organizationId: org.id, code: acc.code } },
      update: {},
      create: {
        organizationId: org.id,
        code: acc.code,
        name: acc.name,
        accountType: acc.type,
        normalBalance: acc.normal,
        isSystem: true,
      },
    });
  }

  // 11. Financial Period
  const year = new Date().getUTCFullYear();
  let period = await prisma.financialPeriod.findFirst({ where: { organizationId: org.id, name: `FY ${year}` } });
  if (!period) {
    period = await prisma.financialPeriod.create({
      data: {
        organizationId: org.id,
        name: `FY ${year}`,
        startDate: new Date(`${year}-01-01T00:00:00.000Z`),
        endDate: new Date(`${year}-12-31T23:59:59.999Z`),
        status: 'OPEN',
      },
    });
  }

  // 12. Tax Configuration
  await prisma.taxConfiguration.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'STD-VAT' } },
    update: {},
    create: {
      organizationId: org.id,
      name: 'Standard VAT 10%',
      code: 'STD-VAT',
      rate: 0.10,
      taxType: 'VAT',
      isDefault: true,
    },
  });

  // 13. Sample Purchase Order & Sales Order
  if (productIds.length > 0 && adminUserId) {
    await prisma.purchaseOrder.upsert({
      where: { organizationId_poNumber: { organizationId: org.id, poNumber: 'PO-SEED-001' } },
      update: {},
      create: {
        organizationId: org.id,
        poNumber: 'PO-SEED-001',
        vendorId: vendor.id,
        createdById: adminUserId,
        subtotal: 4000,
        taxAmount: 400,
        totalAmount: 4400,
        status: 'APPROVED',
        approvedById: adminUserId,
        approvedAt: new Date(),
        items: {
          create: [{
            productId: productIds[0],
            description: 'Business Laptop 15"',
            quantity: 5,
            unitPrice: 800,
            taxRate: 0.1,
            taxAmount: 400,
            totalPrice: 4400,
          }],
        },
      },
    });

    await prisma.salesOrder.upsert({
      where: { organizationId_soNumber: { organizationId: org.id, soNumber: 'SO-SEED-001' } },
      update: {},
      create: {
        organizationId: org.id,
        soNumber: 'SO-SEED-001',
        customerId: customer.id,
        createdById: adminUserId,
        subtotal: 2400,
        discountAmount: 0,
        taxAmount: 240,
        totalAmount: 2640,
        status: 'APPROVED',
        approvedById: adminUserId,
        approvedAt: new Date(),
        items: {
          create: [{
            productId: productIds[0],
            description: 'Business Laptop 15"',
            quantity: 2,
            unitPrice: 1200,
            discountPct: 0,
            discountAmt: 0,
            taxRate: 0.1,
            taxAmount: 240,
            totalPrice: 2640,
          }],
        },
      },
    });
  }

  console.log('🎉 EnterpriseX database seed completed with full RBAC RolePermissions!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
