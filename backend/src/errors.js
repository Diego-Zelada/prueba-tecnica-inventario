export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function isRetryableDatabaseError(error) {
  if (error instanceof HttpError) return false;
  return [
    1, 2, 4, 8, 10, 13, 14, 16, 409,
    "CANCELLED", "UNKNOWN", "DEADLINE_EXCEEDED", "RESOURCE_EXHAUSTED",
    "ABORTED", "INTERNAL", "UNAVAILABLE", "UNAUTHENTICATED",
  ].includes(error?.code) ||
    ((error?.code === 3 || error?.code === "INVALID_ARGUMENT") &&
      /transaction has expired/i.test(error.message || "")) ||
    error?.message === "Exceeded maximum number of retries allowed.";
}
export function requireAccess(profile, roles = ["admin", "operator"]) {
  if (!profile?.active || !roles.includes(profile.role)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Tu usuario no tiene permiso para esta operación.",
    );
  }
}
