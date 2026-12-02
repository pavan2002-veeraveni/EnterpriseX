import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../../database/client';
import { config } from '../../config';
import { logger } from '../../config/logger';
import { recordAuditLog } from '../../common/audit';
import {
  AuthenticationError,
  NotFoundError,
  BusinessRuleError,
  ConflictError,
} from '../../common/errors';
import type { LoginDto, RegisterDto, ChangePasswordDto } from './auth.schema';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  organizationId: string;
  branchId?: string | null;
  departmentId?: string | null;
  roles: string[];
  permissions: string[];
}

export class AuthService {
  async register(
    dto: RegisterDto,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ tokens: TokenPair; user: AuthUser }> {
    const email = dto.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const org = await prisma.organization.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!org) {
      throw new BusinessRuleError('No active organization available for registration');
    }

    const defaultBranch = await prisma.branch.findFirst({
      where: { organizationId: org.id, isActive: true },
      orderBy: { createdAt: 'asc' },
    });

    const passwordHash = await bcrypt.hash(dto.password, config.BCRYPT_ROUNDS);

    const createdUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          branchId: defaultBranch?.id ?? null,
          email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          isActive: true,
        },
      });

      const requestedRoleCode = dto.role || 'SALES_USER';
      const selectedRole = await tx.role.findFirst({
        where: { organizationId: org.id, code: requestedRoleCode, isActive: true },
      });
      if (!selectedRole) {
        throw new BusinessRuleError(`Selected role '${requestedRoleCode}' is not available`);
      }

      await tx.userRole.create({
        data: { userId: user.id, roleId: selectedRole.id },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: user.id },
        include: {
          userRoles: {
            where: { role: { isActive: true } },
            include: {
              role: {
                include: { rolePermissions: { include: { permission: true } } },
              },
            },
          },
        },
      });
    });

    const roles = createdUser.userRoles.map((ur) => ur.role.code);
    const permissions = this.extractPermissions(createdUser.userRoles);
    const tokens = await this.generateTokenPair(
      createdUser.id,
      createdUser.organizationId,
      createdUser.email,
      roles,
      ipAddress,
      userAgent
    );

    await prisma.loginAudit.create({
      data: {
        userId: createdUser.id,
        email: createdUser.email,
        success: true,
        ipAddress,
        userAgent,
      },
    });

    await recordAuditLog({
      organizationId: createdUser.organizationId,
      userId: createdUser.id,
      action: 'SIGNUP',
      resource: 'auth',
      resourceId: createdUser.id,
      newValues: { email: createdUser.email, roles },
      ipAddress,
      userAgent,
    });

    return {
      tokens,
      user: {
        id: createdUser.id,
        email: createdUser.email,
        firstName: createdUser.firstName,
        lastName: createdUser.lastName,
        organizationId: createdUser.organizationId,
        branchId: createdUser.branchId,
        departmentId: createdUser.departmentId,
        roles,
        permissions,
      },
    };
  }

  async login(
    dto: LoginDto,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ tokens: TokenPair; user: AuthUser }> {
    const user = await prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: {
        userRoles: {
          where: { role: { isActive: true } },
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    const logAttempt = async (success: boolean, reason?: string): Promise<void> => {
      await prisma.loginAudit.create({
        data: {
          userId: user?.id,
          email: dto.email.toLowerCase(),
          success,
          ipAddress,
          userAgent,
          failureReason: reason,
        },
      });
    };

    if (!user) {
      await logAttempt(false, 'USER_NOT_FOUND');
      throw new AuthenticationError('Invalid email or password');
    }

    if (!user.isActive || user.deletedAt) {
      await logAttempt(false, 'ACCOUNT_INACTIVE');
      throw new AuthenticationError('Your account has been deactivated. Contact your administrator.');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await logAttempt(false, 'INVALID_PASSWORD');
      throw new AuthenticationError('Invalid email or password');
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permissions = this.extractPermissions(user.userRoles);
    const tokens = await this.generateTokenPair(
      user.id,
      user.organizationId,
      user.email,
      roles,
      ipAddress,
      userAgent
    );

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await logAttempt(true);
    await recordAuditLog({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'LOGIN',
      resource: 'auth',
      resourceId: user.id,
      ipAddress,
      userAgent,
    });

    return {
      tokens,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        organizationId: user.organizationId,
        branchId: user.branchId,
        departmentId: user.departmentId,
        roles,
        permissions,
      },
    };
  }

  async refreshToken(refreshToken: string): Promise<{ tokens: TokenPair; user: AuthUser }> {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: {
              where: { role: { isActive: true } },
              include: {
                role: {
                  include: {
                    rolePermissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!stored || stored.isRevoked || stored.expiresAt < new Date()) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    if (!stored.user.isActive || stored.user.deletedAt) {
      throw new AuthenticationError('Account is inactive');
    }

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { isRevoked: true, revokedAt: new Date() },
    });

    const roles = stored.user.userRoles.map((ur) => ur.role.code);
    const permissions = this.extractPermissions(stored.user.userRoles);
    const tokens = await this.generateTokenPair(
      stored.user.id,
      stored.user.organizationId,
      stored.user.email,
      roles
    );

    return {
      tokens,
      user: {
        id: stored.user.id,
        email: stored.user.email,
        firstName: stored.user.firstName,
        lastName: stored.user.lastName,
        organizationId: stored.user.organizationId,
        branchId: stored.user.branchId,
        departmentId: stored.user.departmentId,
        roles,
        permissions,
      },
    };
  }

  async logout(userId: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash, userId },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    } else {
      await prisma.refreshToken.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    }
    logger.info(`User ${userId} logged out`);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User', userId);

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) throw new BusinessRuleError('Current password is incorrect');

    const passwordHash = await bcrypt.hash(dto.newPassword, config.BCRYPT_ROUNDS);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    await prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    });

    await recordAuditLog({
      organizationId: user.organizationId,
      userId,
      action: 'PASSWORD_CHANGE',
      resource: 'users',
      resourceId: userId,
    });
  }

  async getProfile(userId: string): Promise<AuthUser> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: {
          where: { role: { isActive: true } },
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundError('User', userId);

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      organizationId: user.organizationId,
      branchId: user.branchId,
      departmentId: user.departmentId,
      roles: user.userRoles.map((ur) => ur.role.code),
      permissions: this.extractPermissions(user.userRoles),
    };
  }

  private extractPermissions(
    userRoles: Array<{
      role: {
        rolePermissions: Array<{ permission: { resource: string; action: string } }>;
      };
    }>
  ): string[] {
    const perms = new Set<string>();
    for (const ur of userRoles) {
      for (const rp of ur.role.rolePermissions) {
        perms.add(`${rp.permission.resource}:${rp.permission.action}`);
      }
    }
    return Array.from(perms);
  }

  private async generateTokenPair(
    userId: string,
    orgId: string,
    email: string,
    roles: string[],
    ipAddress?: string,
    userAgent?: string
  ): Promise<TokenPair> {
    const payload = { sub: userId, orgId, email, roles };
    const accessToken = jwt.sign(payload, config.JWT_SECRET, {
      expiresIn: config.JWT_ACCESS_EXPIRY,
    } as jwt.SignOptions);

    const refreshTokenValue = crypto.randomBytes(64).toString('hex');
    const tokenHash = this.hashToken(refreshTokenValue);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: { userId, tokenHash, expiresAt, ipAddress, userAgent },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresIn: 15 * 60,
    };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

export const authService = new AuthService();
