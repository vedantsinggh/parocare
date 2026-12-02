import { ApiError, type ApiEnvelope, type ErrorEnvelope, type PaginatedEnvelope } from './envelope';

export type TokenProvider = () => string | null | Promise<string | null>;

export type ApiClientOptions = {
  baseUrl: string;
  getToken: TokenProvider;
  /** Called on a 401. Resolve true if a new token is ready, and the request runs once more. */
  onUnauthorized?: () => Promise<boolean>;
  /** Set to include to send cookies to the API origin. */
  credentials?: RequestCredentials;
};

export type QueryParams = Record<string, string | number | boolean | undefined>;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: QueryParams;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Send the same key when retrying a write so it happens once. */
  idempotencyKey?: string;
};

export type Page<T> = {
  items: T[];
  pagination: PaginatedEnvelope<T>['pagination'];
};

type ReadOptions = Omit<RequestOptions, 'method' | 'body'>;

function isEnvelope(value: unknown): value is { success: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    typeof value.success === 'boolean'
  );
}

function withQuery(path: string, query: QueryParams | undefined): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') {
      params.set(name, String(value));
    }
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

export function createApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/$/, '');

  /** Resolves with a success envelope. Every failure is an ApiError, except an abort. */
  async function send<E>(path: string, requestOptions: RequestOptions): Promise<E> {
    try {
      return await attempt<E>(path, requestOptions);
    } catch (error) {
      const expired = error instanceof ApiError && error.status === 401;
      if (expired && (await options.onUnauthorized?.())) {
        return attempt<E>(path, requestOptions);
      }
      throw error;
    }
  }

  async function attempt<E>(path: string, requestOptions: RequestOptions): Promise<E> {
    const token = await options.getToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...requestOptions.headers,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (requestOptions.idempotencyKey) {
      headers['Idempotency-Key'] = requestOptions.idempotencyKey;
    }

    const init: RequestInit = { method: requestOptions.method ?? 'GET', headers };
    if (requestOptions.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(requestOptions.body);
    }
    if (options.credentials) {
      init.credentials = options.credentials;
    }
    if (requestOptions.signal) {
      init.signal = requestOptions.signal;
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${withQuery(path, requestOptions.query)}`, init);
    } catch (error) {
      if (requestOptions.signal?.aborted) {
        throw error;
      }
      throw new ApiError('NETWORK_ERROR', 'Could not reach the server');
    }

    const payload: unknown = await response.json().catch(() => null);
    if (isEnvelope(payload) && !payload.success) {
      const { error, meta } = payload as ErrorEnvelope;
      throw new ApiError(error.code, error.message, meta.requestId, response.status);
    }
    if (!response.ok || !isEnvelope(payload)) {
      throw new ApiError(
        'INVALID_RESPONSE',
        `Unexpected response with status ${response.status}`,
        null,
        response.status,
      );
    }
    return payload as E;
  }

  async function request<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const envelope = await send<Extract<ApiEnvelope<T>, { success: true }>>(path, requestOptions);
    return envelope.data;
  }

  return {
    request,
    get: <T>(path: string, init?: ReadOptions) => request<T>(path, { ...init, method: 'GET' }),
    getPage: async <T>(path: string, init?: ReadOptions): Promise<Page<T>> => {
      const envelope = await send<PaginatedEnvelope<T>>(path, { ...init, method: 'GET' });
      return { items: envelope.data, pagination: envelope.pagination };
    },
    post: <T>(path: string, body?: unknown, init?: ReadOptions) =>
      request<T>(path, { ...init, method: 'POST', body }),
    put: <T>(path: string, body?: unknown, init?: ReadOptions) =>
      request<T>(path, { ...init, method: 'PUT', body }),
    patch: <T>(path: string, body?: unknown, init?: ReadOptions) =>
      request<T>(path, { ...init, method: 'PATCH', body }),
    delete: <T>(path: string, init?: ReadOptions) =>
      request<T>(path, { ...init, method: 'DELETE' }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
