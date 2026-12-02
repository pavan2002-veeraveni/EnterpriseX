import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../database/client';
import { logger } from '../config/logger';

type DbClient = Prisma.TransactionClient | PrismaClient;

export interface AuditEntryInput {
  organizationId?: string | null;
  userId?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

const REDACTED_KEYS = new Set(['password', 'passwordHash', 'refreshToken', 'tokenHash', 'secret']);

function sanitize(obj: Record<string, unknown> | null | undefined): Prisma.InputJsonValue | undefined {
  if (!obj) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    clean[k] = REDACTED_KEYS.has(k) ? '[REDACTED]' : v;
  }
  return clean as Prisma.InputJsonValue;
}

export async function recordAuditLog(input: AuditEntryInput, db: DbClient = prisma): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        organizationId: input.organizationId ?? null,
        userId: input.userId ?? null,
        action: input.action,
        resource: input.resource,
        resourceId: input.resourceId ?? null,
        oldValues: sanitize(input.oldValues),
        newValues: sanitize(input.newValues),
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        requestId: input.requestId,
      },
    });
  } catch (error) {
    // Audit failures should be logged prominently; inside transactions callers can pass tx
    logger.error('Failed to write audit log:', error);
  }
}
