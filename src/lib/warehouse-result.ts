import type { WarehouseResult } from '../types';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function unwrapWarehouseResult<T>(result: WarehouseResult<T>): T {
  if (!result.ok) {
    throw new ApiError(result.status, result.message);
  }
  return result.data;
}
