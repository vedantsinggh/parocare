export type ResponseMeta = {
  timestamp: string;
  requestId: string;
};

export type SuccessEnvelope<T> = {
  success: true;
  data: T;
  message: string;
  meta: ResponseMeta;
};

export type PaginatedEnvelope<T> = {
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

export type ErrorEnvelope = {
  success: false;
  error: {
    code: string;
    message: string;
  };
  meta: ResponseMeta;
};

export type ApiEnvelope<T> = SuccessEnvelope<T> | ErrorEnvelope;
export type ApiPageEnvelope<T> = PaginatedEnvelope<T> | ErrorEnvelope;

export class ApiError extends Error {
  readonly code: string;
  readonly requestId: string | null;
  /** HTTP status, or null when no response arrived. */
  readonly status: number | null;

  constructor(
    code: string,
    message: string,
    requestId: string | null = null,
    status: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.requestId = requestId;
    this.status = status;
  }
}
