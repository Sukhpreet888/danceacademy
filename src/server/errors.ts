export class AppError extends Error {
  constructor(message: string, public code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "UNAUTHENTICATED" | "RATE_LIMITED" = "BAD_REQUEST", public fieldErrors?: Record<string, string>) {
    super(message);
  }
}
export const notFound = (what = "Record") => new AppError(`${what} not found`, "NOT_FOUND");
export const forbidden = (msg = "You don't have permission to do that") => new AppError(msg, "FORBIDDEN");
export const conflict = (msg: string) => new AppError(msg, "CONFLICT");
export const badRequest = (msg: string, fieldErrors?: Record<string, string>) => new AppError(msg, "BAD_REQUEST", fieldErrors);
