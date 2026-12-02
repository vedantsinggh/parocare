export class DomainError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, statusCode: number, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class NotFoundError extends DomainError {
  constructor(resource: string, id: string, options?: ErrorOptions) {
    super('NOT_FOUND', 404, `${resource} not found: ${id}`, options);
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, options?: ErrorOptions) {
    super('VALIDATION_ERROR', 422, message, options);
  }
}

export class DuplicateError extends DomainError {
  constructor(resource: string, field: string, options?: ErrorOptions) {
    super('DUPLICATE', 409, `${resource} already exists for ${field}`, options);
  }
}

export class ConcurrentModificationError extends DomainError {
  constructor(resource: string, id: string, options?: ErrorOptions) {
    super('CONFLICT', 409, `${resource} was modified concurrently: ${id}`, options);
  }
}

/** The actor holds the permission, but a business rule forbids this use of it. */
export class ForbiddenActionError extends DomainError {
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(code, 403, message, options);
  }
}

/** Valid on its own, but not in the current state of things. */
export class ConflictError extends DomainError {
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(code, 409, message, options);
  }
}

export class IdempotencyKeyReuseError extends DomainError {
  constructor(options?: ErrorOptions) {
    super(
      'IDEMPOTENCY_KEY_REUSED',
      422,
      'Idempotency-Key was already used for a different request',
      options,
    );
  }
}

export class AuthenticationError extends DomainError {
  constructor(message = 'Invalid or missing credentials', options?: ErrorOptions) {
    super('UNAUTHENTICATED', 401, message, options);
  }
}

export class AuthorizationError extends DomainError {
  constructor(permission: string, options?: ErrorOptions) {
    super('FORBIDDEN', 403, `Missing permission: ${permission}`, options);
  }
}
