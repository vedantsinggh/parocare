export type ResponseMeta = {
  timestamp: string;
  requestId: string;
};

export type SuccessResponse<T> = {
  success: true;
  data: T;
  message: string;
  meta: ResponseMeta;
};

export type PaginatedResponse<T> = {
  success: true;
  data: T[];
  message: string;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
  };
  meta: ResponseMeta;
};

export type ErrorResponse = {
  success: false;
  error: {
    code: string;
    message: string;
  };
  meta: ResponseMeta;
};

function meta(requestId: string, now: Date): ResponseMeta {
  return {
    timestamp: now.toISOString(),
    requestId,
  };
}

export function success<T>(
  requestId: string,
  data: T,
  message = '',
  now = new Date(),
): SuccessResponse<T> {
  return {
    success: true,
    data,
    message,
    meta: meta(requestId, now),
  };
}

export function paginated<T>(
  requestId: string,
  data: T[],
  pagination: PaginatedResponse<T>['pagination'],
  message = '',
  now = new Date(),
): PaginatedResponse<T> {
  return {
    success: true,
    data,
    message,
    pagination,
    meta: meta(requestId, now),
  };
}

export function failure(
  requestId: string,
  code: string,
  message: string,
  now = new Date(),
): ErrorResponse {
  return {
    success: false,
    error: { code, message },
    meta: meta(requestId, now),
  };
}
