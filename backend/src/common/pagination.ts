import { Request } from 'express';

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export interface SortParams {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

export function getPagination(req: Request, maxPageSize = 100): PaginationParams {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const pageSize = Math.min(
    maxPageSize,
    Math.max(1, parseInt(req.query.pageSize as string) || 20)
  );
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function getSort(req: Request, allowedFields: string[], defaultField = 'createdAt'): SortParams {
  const sortBy = allowedFields.includes(req.query.sortBy as string)
    ? (req.query.sortBy as string)
    : defaultField;
  const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
  return { sortBy, sortOrder };
}
