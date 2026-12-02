import { Request, Response, NextFunction } from 'express';
import { AuthorizationError, BusinessRuleError } from '../common/errors';
import { prisma } from '../database/client';
import { toDecimal } from '../common/decimal';

/**
 * Checks that the authenticated user holds all required resource:action permissions in PostgreSQL.
 */
export function authorize(...requiredPermissions: string[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AuthorizationError('User not authenticated');
      }

      const userRoles = await prisma.userRole.findMany({
        where: { userId: req.user.sub, role: { isActive: true, organizationId: req.user.orgId } },
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: true },
              },
            },
          },
        },
      });

      const roleCodes = new Set(userRoles.map((ur) => ur.role.code));
      if (roleCodes.has('ERP_ADMIN')) {
        next();
        return;
      }

      const userPermissions = new Set<string>();
      for (const userRole of userRoles) {
        for (const rp of userRole.role.rolePermissions) {
          userPermissions.add(`${rp.permission.resource}:${rp.permission.action}`);
        }
      }

      const missing = requiredPermissions.filter((p) => !userPermissions.has(p));
      if (missing.length > 0) {
        throw new AuthorizationError(`Missing required permissions: ${missing.join(', ')}`);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Checks that the resource belongs to the user's organization.
 */
export function requireSameOrg(orgIdExtractor: (req: Request) => string | undefined) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const resourceOrgId = orgIdExtractor(req);
    if (resourceOrgId && resourceOrgId !== req.user?.orgId) {
      next(new AuthorizationError('Access to this resource is not permitted'));
      return;
    }
    next();
  };
}

/**
 * Enforces user-level approval monetary limits for a given module.
 */
export async function enforceApprovalLimit(
  userId: string,
  moduleName: string,
  amount: string | number
): Promise<void> {
  const userRoles = await prisma.userRole.findMany({
    where: { userId, role: { isActive: true } },
    include: { role: { select: { code: true } } },
  });
  if (userRoles.some((ur) => ur.role.code === 'ERP_ADMIN')) {
    return;
  }

  const limit = await prisma.userApprovalLimit.findUnique({
    where: { userId_module: { userId, module: moduleName } },
  });

  if (!limit) {
    throw new AuthorizationError(`No approval limit configured for module ${moduleName}`);
  }

  const reqAmount = toDecimal(amount);
  const maxLimit = toDecimal(limit.limitAmount);
  if (reqAmount.greaterThan(maxLimit)) {
    throw new BusinessRuleError(
      `Amount (${reqAmount.toFixed(2)}) exceeds your approval limit (${maxLimit.toFixed(2)}) for ${moduleName}`,
      'APPROVAL_LIMIT_EXCEEDED'
    );
  }
}

/**
 * Validates branch/warehouse access boundaries when a user is scoped to a specific branch.
 */
export async function enforceWarehouseBranchScope(userId: string, warehouseId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      branchId: true,
      organizationId: true,
      userRoles: { include: { role: { select: { code: true } } } },
    },
  });
  if (!user) throw new AuthorizationError('User not found');

  const isAdmin = user.userRoles.some((ur) => ur.role.code === 'ERP_ADMIN');
  const warehouse = await prisma.warehouse.findFirst({
    where: { id: warehouseId, organizationId: user.organizationId },
  });
  if (!warehouse) {
    throw new AuthorizationError('Warehouse does not belong to your organization');
  }

  if (!isAdmin && user.branchId && warehouse.branchId && warehouse.branchId !== user.branchId) {
    throw new AuthorizationError('Access denied: warehouse is outside your assigned branch');
  }
}
