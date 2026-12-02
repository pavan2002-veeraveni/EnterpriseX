import { Prisma } from '@prisma/client';

export const ZERO = new Prisma.Decimal(0);
export const MONEY_TOLERANCE = new Prisma.Decimal('0.001');

export function toDecimal(value: Prisma.Decimal.Value | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return ZERO;
  return new Prisma.Decimal(value);
}

export function roundMoney(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

export function sumDecimals(values: Array<Prisma.Decimal.Value>): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, v) => acc.plus(toDecimal(v)), ZERO);
}
