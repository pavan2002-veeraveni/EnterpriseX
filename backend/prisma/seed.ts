import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting EnterpriseX database seed...');

  // Organization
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
  console.log(`✅ Organization: ${org.name}`);

  // Branches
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

  // Warehouses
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

  const eastWarehouse = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'WH-EAST' } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: eastBranch.id,
      name: 'East Warehouse',
      code: 'WH-EAST',
    },
  });

  // Permissions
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

  for (const perm of permissionDefs) {
    await prisma.permission.upsert({
      where: { resource_action: { resource: perm.resource, action: perm.action } },
      update: {},
      create: { resource: perm.resource, action: perm.action, description: `${perm.action} ${perm.resource}` },
    });
  }

  // Roles & Users
  const roles = [
    { code: 'ERP_ADMIN', name: 'ERP Administrator' },
    { code: 'FINANCE_OFFICER', name: 'Finance Officer' },
    { code: 'PROCUREMENT_OFFICER', name: 'Procurement Officer' },
    { code: 'WAREHOUSE_OPERATOR', name: 'Warehouse Operator' },
    { code: 'SALES_USER', name: 'Sales User' },
    { code: 'DEPARTMENT_MANAGER', name: 'Department Manager' },
  ];

  const roleMap: Record<string, string> = {};
  for (const r of roles) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code: r.code } },
      update: {},
      create: { organizationId: org.id, code: r.code, name: r.name, isSystem: true }
    });
    roleMap[r.code] = role.id;
  }

  const users = [
    { email: 'admin@enterprisex.com', pass: 'Admin@123456', first: 'System', last: 'Administrator', role: 'ERP_ADMIN' },
    { email: 'finance@enterprisex.com', pass: 'Finance@123', first: 'Sarah', last: 'Finance', role: 'FINANCE_OFFICER' },
    { email: 'procurement@enterprisex.com', pass: 'Procure@123', first: 'John', last: 'Procurement', role: 'PROCUREMENT_OFFICER' },
    { email: 'warehouse@enterprisex.com', pass: 'Warehouse@1', first: 'Mike', last: 'Warehouse', role: 'WAREHOUSE_OPERATOR' },
    { email: 'sales@enterprisex.com', pass: 'Sales@12345', first: 'Emma', last: 'Sales', role: 'SALES_USER' },
    { email: 'manager@enterprisex.com', pass: 'Manager@123', first: 'David', last: 'Manager', role: 'DEPARTMENT_MANAGER' },
  ];

  for (const u of users) {
    const passwordHash = await bcrypt.hash(u.pass, 10);
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        organizationId: org.id,
        email: u.email,
        passwordHash,
        firstName: u.first,
        lastName: u.last,
      }
    });

    const roleId = roleMap[u.role];
    if (roleId) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId } },
        update: {},
        create: { userId: user.id, roleId }
      });
    }

    if (['ERP_ADMIN', 'DEPARTMENT_MANAGER', 'FINANCE_OFFICER'].includes(u.role)) {
      for (const mod of ['PURCHASE_ORDER', 'INVOICE', 'PAYMENT']) {
        await prisma.userApprovalLimit.upsert({
          where: { userId_module: { userId: user.id, module: mod } },
          update: {},
          create: {
            userId: user.id,
            module: mod,
            limitAmount: u.role === 'ERP_ADMIN' ? 9999999 : 50000
          }
        });
      }
    }
  }

  // Categories & Products
  const cat = await prisma.productCategory.create({
    data: { organizationId: org.id, code: 'ELECTRONICS', name: 'Electronics' }
  }).catch(() => null);

  const catId = cat ? cat.id : undefined;

  const products = [
    { sku: 'LAPTOP-001', name: 'Business Laptop 15"', cost: 800, price: 1200, reorder: 5 },
    { sku: 'MOUSE-001', name: 'Wireless Mouse', cost: 15, price: 35, reorder: 20 },
    { sku: 'KEYBOARD-001', name: 'Mechanical Keyboard', cost: 50, price: 120, reorder: 10 },
  ];

  for (const p of products) {
    const prod = await prisma.product.upsert({
      where: { organizationId_sku: { organizationId: org.id, sku: p.sku } },
      update: {},
      create: {
        organizationId: org.id,
        sku: p.sku,
        name: p.name,
        categoryId: catId,
        standardCost: p.cost,
        sellingPrice: p.price,
        reorderLevel: p.reorder,
        unitOfMeasure: 'EA'
      }
    });

    await prisma.stockBalance.upsert({
      where: { productId_warehouseId: { productId: prod.id, warehouseId: mainWarehouse.id } },
      update: {},
      create: {
        productId: prod.id,
        warehouseId: mainWarehouse.id,
        quantityOnHand: p.reorder * 3,
        averageCost: p.cost
      }
    });
  }

  // Vendors & Customers
  await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'VENDOR-TECH' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'VENDOR-TECH',
      name: 'TechPro Supplies Inc.',
      paymentTerms: 30,
      currency: 'USD'
    }
  });

  await prisma.customer.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'CUST-001' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'CUST-001',
      name: 'Acme Corporation',
      paymentTerms: 30,
      creditLimit: 50000,
      currency: 'USD'
    }
  });

  // Chart of accounts
  const accounts = [
    { code: '1000', name: 'Cash and Cash Equivalents', type: 'ASSET', normal: 'DEBIT' },
    { code: '1100', name: 'Accounts Receivable', type: 'ASSET', normal: 'DEBIT' },
    { code: '1200', name: 'Inventory', type: 'ASSET', normal: 'DEBIT' },
    { code: '2000', name: 'Accounts Payable', type: 'LIABILITY', normal: 'CREDIT' },
    { code: '3000', name: 'Retained Earnings', type: 'EQUITY', normal: 'CREDIT' },
    { code: '4000', name: 'Sales Revenue', type: 'REVENUE', normal: 'CREDIT' },
    { code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE', normal: 'DEBIT' },
  ];

  for (const acc of accounts) {
    await prisma.chartOfAccount.upsert({
      where: { organizationId_code: { organizationId: org.id, code: acc.code } },
      update: {},
      create: {
        organizationId: org.id,
        code: acc.code,
        name: acc.name,
        accountType: acc.type as any,
        normalBalance: acc.normal as any,
        isSystem: true
      }
    });
  }

  // Financial Period
  const year = new Date().getFullYear();
  await prisma.financialPeriod.create({
    data: {
      organizationId: org.id,
      name: `FY ${year}`,
      startDate: new Date(`${year}-01-01`),
      endDate: new Date(`${year}-12-31`),
      status: 'OPEN'
    }
  }).catch(() => null);

  console.log('🎉 EnterpriseX database seed completed!');
}

main()
  .catch((e) => { console.error('❌ Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
