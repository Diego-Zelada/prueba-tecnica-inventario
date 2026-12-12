import { createHash } from "node:crypto";
import { HttpError } from "./errors.js";

export const MAX_STOCK = 1_000_000_000;
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export const normalize = (value) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
export function prefixes(name, code) {
  const words = [
    normalize(name),
    ...normalize(name).split(/\s+/),
    normalize(code),
  ];
  return [
    ...new Set(
      words.flatMap((w) =>
        Array.from({ length: Math.min(w.length, 80) }, (_, i) =>
          w.slice(0, i + 1),
        ),
      ),
    ),
  ];
}
export function fingerprint(uid, movement) {
  return digest(
    JSON.stringify([
      uid,
      movement.productId,
      movement.type,
      movement.quantity,
      movement.note ?? "",
    ]),
  );
}
export function nextStock(stock, type, quantity) {
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > MAX_STOCK) {
    throw new HttpError(
      500,
      "INVALID_STOCK",
      "La existencia almacenada requiere revisión.",
    );
  }
  if (
    !["IN", "OUT"].includes(type) ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    quantity > MAX_STOCK
  ) {
    throw new HttpError(
      400,
      "INVALID_QUANTITY",
      "La cantidad debe ser un entero positivo válido.",
    );
  }
  const result = stock + (type === "IN" ? quantity : -quantity);
  if (result < 0)
    throw new HttpError(
      409,
      "INSUFFICIENT_STOCK",
      "No hay existencias suficientes para esta salida.",
    );
  if (result > MAX_STOCK)
    throw new HttpError(
      409,
      "STOCK_LIMIT",
      "La entrada supera el límite de existencias.",
    );
  return result;
}
export function csv(rows) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[\s]*[=+@\-\t\r]/.test(text))
      text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}
