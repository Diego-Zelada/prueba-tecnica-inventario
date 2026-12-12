export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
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
