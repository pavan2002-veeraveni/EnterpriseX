import { Request, Response, NextFunction } from 'express';
import { AuthorizationError } from '../common/errors';
import { prisma } from '../database/client';

/**
 * Middleware factory that checks if the authenticated user has the required permission.
 * Usage: router.get('/resource', authenticate, authorize('resource:action'), handler)
 */
export function authorize(...requiredPermissions: string[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AuthorizationError('User not authenticated');
      }

      // ERP_ADMIN bypass
      if (req.user.roles.includes('ERP_ADMIN')) {
        next();
        return;
      }

      // Fetch user's effective permissions
      const userRoles = await prisma.userRole.findMany({
        where: { userId: req.user.sub, role: { isActive: true } },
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

      const userPermissions = new Set<string>();
      for (const userRole of userRoles) {
        for (const rp of userRole.role.rolePermissions) {
          userPermissions.add(`${rp.permission.resource}:${rp.permission.action}`);
        }
      }

      const hasAll = requiredPermissions.every((p) => userPermissions.has(p));
      if (!hasAll) {
        throw new AuthorizationError(
          `Missing required permissions: ${requiredPermissions.filter((p) => !userPermissions.has(p)).join(', ')}`
        );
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
