import { auth } from "./firebase";
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public body?: unknown,
  ) {
    super(message);
  }
}
export async function request(path: string, init: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user)
    throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión para continuar.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  if (init.body) headers.set("Content-Type", "application/json");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    return await fetch(`/api${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "No se pudo confirmar la respuesta. Reintenta conservando el identificador de la operación.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  const body = await response.json();
  if (!response.ok)
    throw new ApiError(
      response.status,
      body.error?.code || "HTTP_ERROR",
      body.error?.message || "No fue posible completar la solicitud.",
      body,
    );
  return body as T;
}
export function query(values: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => {
    if (v) q.set(k, v);
  });
  return q.toString();
}
export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Ocurrió un error. Intenta de nuevo.";
}
export async function downloadCsv(params: string) {
  const response = await request(`/reports/movements.csv?${params}`);
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error?.message || "No fue posible exportar.");
  }
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "movimientos.csv";
  a.click();
  URL.revokeObjectURL(url);
}
