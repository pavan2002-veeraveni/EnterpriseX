import bcrypt from 'bcryptjs';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';
import { config } from '../../config';
import { recordAuditLog } from '../../common/audit';
import { z } from 'zod';

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().optional(),
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
});

const updateUserSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  branchId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
});

const assignRolesSchema = z.object({
  roleIds: z.array(z.string().uuid()),
});

const SAFE_USER_SELECT = {
  id: true,
  organizationId: true,
  branchId: true,
  departmentId: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
};

export class UserService {
  async list(orgId: string, opts: { skip: number; take: number; search?: string }) {
    const where = {
      organizationId: orgId,
      deletedAt: null,
      ...(opts.search && {
        OR: [
          { email: { contains: opts.search, mode: 'insensitive' as const } },
          { firstName: { contains: opts.search, mode: 'insensitive' as const } },
          { lastName: { contains: opts.search, mode: 'insensitive' as const } },
        ],
      }),
    };
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: opts.skip,
        take: opts.take,
        select: {
          ...SAFE_USER_SELECT,
          userRoles: { include: { role: { select: { id: true, name: true, code: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  async getById(id: string, orgId: string) {
    const user = await prisma.user.findFirst({
      where: { id, organizationId: orgId, deletedAt: null },
      select: {
        ...SAFE_USER_SELECT,
        userRoles: { include: { role: true } },
        approvalLimits: true,
      },
    });
    if (!user) throw new NotFoundError('User', id);
    return user;
  }

  async create(orgId: string, data: unknown, createdById: string) {
    const dto = createUserSchema.parse(data);
    const existing = await prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictError('A user with this email already exists');

    if (dto.roleIds && dto.roleIds.length > 0) {
      const validRoles = await prisma.role.count({
        where: { id: { in: dto.roleIds }, organizationId: orgId },
      });
      if (validRoles !== dto.roleIds.length) {
        throw new NotFoundError('One or more roles');
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, config.BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      data: {
        organizationId: orgId,
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        branchId: dto.branchId,
        departmentId: dto.departmentId,
        ...(dto.roleIds && {
          userRoles: {
            create: dto.roleIds.map((roleId) => ({ roleId })),
          },
        }),
      },
      select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: createdById,
      action: 'CREATE',
      resource: 'users',
      resourceId: user.id,
      newValues: { email: user.email, firstName: user.firstName, lastName: user.lastName },
    });

    return user;
  }

  async update(id: string, orgId: string, data: unknown, actorId?: string) {
    const dto = updateUserSchema.parse(data);
    const user = await prisma.user.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!user) throw new NotFoundError('User', id);

    const updated = await prisma.user.update({
      where: { id },
      data: dto,
      select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: actorId,
      action: 'UPDATE',
      resource: 'users',
      resourceId: id,
      newValues: dto as Record<string, unknown>,
    });

    return updated;
  }

  async setActive(id: string, orgId: string, isActive: boolean, actorId?: string) {
    const user = await prisma.user.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!user) throw new NotFoundError('User', id);

    const updated = await prisma.user.update({
      where: { id },
      data: { isActive },
      select: SAFE_USER_SELECT,
    });

    if (!isActive) {
      await prisma.refreshToken.updateMany({
        where: { userId: id, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: actorId,
      action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
      resource: 'users',
      resourceId: id,
    });

    return updated;
  }

  async assignRoles(userId: string, orgId: string, body: unknown, actorId?: string) {
    const { roleIds } = assignRolesSchema.parse(body);
    const user = await prisma.user.findFirst({ where: { id: userId, organizationId: orgId } });
    if (!user) throw new NotFoundError('User', userId);

    if (roleIds.length > 0) {
      const validRoles = await prisma.role.count({
        where: { id: { in: roleIds }, organizationId: orgId },
      });
      if (validRoles !== roleIds.length) {
        throw new NotFoundError('One or more roles');
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId } });
      if (roleIds.length > 0) {
        await tx.userRole.createMany({
          data: roleIds.map((roleId) => ({ userId, roleId })),
          skipDuplicates: true,
        });
      }
      await recordAuditLog(
        {
          organizationId: orgId,
          userId: actorId,
          action: 'ASSIGN_ROLES',
          resource: 'users',
          resourceId: userId,
          newValues: { roleIds },
        },
        tx
      );
    });
  }

  async listRoles(orgId: string) {
    return prisma.role.findMany({
      where: { organizationId: orgId, isActive: true },
      include: {
        rolePermissions: { include: { permission: true } },
      },
      orderBy: { name: 'asc' },
    });
  }
}
