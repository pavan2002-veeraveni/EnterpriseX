import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../../database/client';
import { config } from '../../config';
import { logger } from '../../config/logger';
import {
  AuthenticationError,
  NotFoundError,
  BusinessRuleError,
} from '../../common/errors';
import type { LoginDto, ChangePasswordDto } from './auth.schema';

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
  roles: string[];
}

export class AuthService {
  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<{ tokens: TokenPair; user: AuthUser }> {
    // Find user
    const user = await prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: {
        userRoles: {
          include: { role: { select: { code: true } } },
        },
      },
    });

    // Audit the attempt
    const logAttempt = async (success: boolean, reason?: string) => {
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

    if (!user.isActive) {
      await logAttempt(false, 'ACCOUNT_INACTIVE');
      throw new AuthenticationError('Your account has been deactivated. Contact your administrator.');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await logAttempt(false, 'INVALID_PASSWORD');
      throw new AuthenticationError('Invalid email or password');
    }

    // Generate tokens
    const roles = user.userRoles.map((ur) => ur.role.code);
    const tokens = await this.generateTokenPair(user.id, user.organizationId, user.email, roles);

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await logAttempt(true);

    return {
      tokens,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        organizationId: user.organizationId,
        roles,
      },
    };
  }

  async refreshToken(refreshToken: string): Promise<TokenPair> {
    // Hash the provided token and find in DB
    const tokenHash = this.hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: {
              include: { role: { select: { code: true } } },
            },
          },
        },
      },
    });

    if (!stored || stored.isRevoked || stored.expiresAt < new Date()) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    if (!stored.user.isActive) {
      throw new AuthenticationError('Account is inactive');
    }

    // Rotate: revoke old token
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { isRevoked: true, revokedAt: new Date() },
    });

    // Issue new pair
    const roles = stored.user.userRoles.map((ur) => ur.role.code);
    return this.generateTokenPair(
      stored.user.id,
      stored.user.organizationId,
      stored.user.email,
      roles
    );
  }

  async logout(userId: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash, userId },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    } else {
      // Revoke all refresh tokens for the user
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

    // Revoke all existing refresh tokens
    await prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    });
  }

  async getProfile(userId: string): Promise<AuthUser & { branchId?: string | null; departmentId?: string | null }> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: {
          include: { role: { select: { code: true, name: true } } },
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
    };
  }

  private async generateTokenPair(
    userId: string,
    orgId: string,
    email: string,
    roles: string[]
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
      data: { userId, tokenHash, expiresAt },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresIn: 15 * 60, // 15 minutes in seconds
    };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

export const authService = new AuthService();
