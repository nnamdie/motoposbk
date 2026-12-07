import {
  BaseResponseDto,
  PaginatedResponseDto,
} from '../models/base-response.dto';
import { PaginatedQueryDto } from '../models/paginated-query.dto';
import { calculatePaginationMeta } from './helpers';

/** Wrap a payload in the standard success envelope. */
export function ok<T>(data: T, message?: string): BaseResponseDto<T> {
  return {
    success: true,
    data,
    ...(message && { message }),
    timestamp: new Date().toISOString(),
  };
}

/** Wrap a page of results in the standard paginated envelope. */
export function paginated<T>(
  data: T[],
  total: number,
  query: PaginatedQueryDto,
  message?: string,
): PaginatedResponseDto<T> {
  return {
    success: true,
    data,
    ...(message && { message }),
    meta: calculatePaginationMeta(total, query.page || 1, query.limit || 10),
    timestamp: new Date().toISOString(),
  };
}
