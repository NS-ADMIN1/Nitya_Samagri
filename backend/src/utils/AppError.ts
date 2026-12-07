// src/utils/AppError.ts
//
// An error we throw on purpose. `code` (optional) is a short machine-readable
// reason, e.g. "application_pending", so a frontend can pick the right screen
// without matching on the wording; `details` carries the few values that
// screen needs (e.g. the date an application was sent). Both are sent to the
// client by middlewares/error.middleware.ts, so never put anything private in them.
export class AppError extends Error {
  public statusCode:    number;
  public isOperational: boolean;
  public errors?:       Array<{ field: string; message: string }>;
  public code?:         string;
  public details?:      Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 500,
    errors?: Array<{ field: string; message: string }>,
    code?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.statusCode    = statusCode;
    this.isOperational = true;
    this.errors        = errors;
    this.code          = code;
    this.details       = details;
    Error.captureStackTrace(this, this.constructor);
  }
}