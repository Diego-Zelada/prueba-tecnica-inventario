import { z } from "zod";
import { HttpError } from "./errors.js";
import { MAX_STOCK } from "./domain.js";

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const requestKey = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
export const productSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9._-]{1,39}$/),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    category: z.string().trim().min(1).max(60),
    priceCents: z.number().int().min(0).max(100_000_000),
    minStock: z.number().int().min(0).max(MAX_STOCK),
    active: z.boolean().default(true),
  })
  .strict();
export const editProductSchema = productSchema.omit({ code: true });
export const movementSchema = z
  .object({
    productId: id,
    type: z.enum(["IN", "OUT"]),
    quantity: z.number().int().positive().max(MAX_STOCK),
    note: z.string().trim().min(1).max(500),
  })
  .strict();
export const userSchema = z
  .object({
    email: z.email().max(254).toLowerCase(),
    displayName: z.string().trim().min(2).max(80),
    role: z.enum(["admin", "operator"]),
  })
  .strict();
export const userEditSchema = z
  .object({ role: z.enum(["admin", "operator"]), active: z.boolean() })
  .strict();
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new HttpError(
      400,
      "INVALID_INPUT",
      "Revisa los campos: " +
        result.error.issues
          .map((i) => i.path.join(".") || "solicitud")
          .join(", "),
    );
  return result.data;
}
