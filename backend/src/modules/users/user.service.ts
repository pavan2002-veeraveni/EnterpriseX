import bcrypt from 'bcryptjs';
import { prisma } from '../../database/client';
import { NotFoundError, ConflictError } from '../../common/errors';
import { config } from '../../config';
import { z } from 'zod';

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  branchId: z.string().optional(),
  departmentId: z.string().optional(),
  roleIds: z.array(z.string()).optional(),
});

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
          id: true, email: true, firstName: true, lastName: true,
          isActive: true, lastLoginAt: true, createdAt: true,
          userRoles: { include: { role: { select: { name: true, code: true } } } },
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
      include: {
        userRoles: { include: { role: true } },
        approvalLimits: true,
      },
    });
    if (!user) throw new NotFoundError('User', id);
    return user;
  }

  async create(orgId: string, data: unknown, _createdById: string) {
    const dto = createUserSchema.parse(data);
    const existing = await prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictError('A user with this email already exists');

    const passwordHash = await bcrypt.hash(dto.password, config.BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      data: {
        organizationId: orgId,
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        branchId: dto.branchId,
        departmentId: dto.departmentId,
        ...(dto.roleIds && {
          userRoles: {
            create: dto.roleIds.map((roleId) => ({ roleId })),
          },
        }),
      },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        isActive: true, createdAt: true,
      },
    });
    return user;
  }

  async update(id: string, orgId: string, data: Partial<{ firstName: string; lastName: string; phone: string; branchId: string; departmentId: string }>) {
    const user = await prisma.user.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!user) throw new NotFoundError('User', id);
    return prisma.user.update({
      where: { id },
      data,
      select: { id: true, email: true, firstName: true, lastName: true, isActive: true },
    });
  }

  async setActive(id: string, orgId: string, isActive: boolean) {
    const user = await prisma.user.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!user) throw new NotFoundError('User', id);
    return prisma.user.update({ where: { id }, data: { isActive } });
  }

  async assignRoles(userId: string, orgId: string, roleIds: string[]) {
    const user = await prisma.user.findFirst({ where: { id: userId, organizationId: orgId } });
    if (!user) throw new NotFoundError('User', userId);
    await prisma.userRole.deleteMany({ where: { userId } });
    if (roleIds.length > 0) {
      await prisma.userRole.createMany({
        data: roleIds.map((roleId) => ({ userId, roleId })),
        skipDuplicates: true,
      });
    }
  }
}
