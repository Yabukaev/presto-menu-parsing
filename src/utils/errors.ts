export class AppError extends Error {
  status: number;
  details?: any;

  constructor(message: string, status = 400, details?: any) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function toAppError(e: any): AppError {
  if (e instanceof AppError) return e;

  if (e?.name === "ZodError") {
    return new AppError("Validation error", 400, e.errors);
  }

  const msg = typeof e?.message === "string" ? e.message : "Unexpected error";
  return new AppError(msg, 500, e);
}
