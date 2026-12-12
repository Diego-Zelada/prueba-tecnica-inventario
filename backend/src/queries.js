import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { normalize } from "./domain.js";
import { HttpError } from "./errors.js";
import { id, parse } from "./validation.js";

const pageFields = {
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(1000).optional(),
};
const encode = (object) =>
  Buffer.from(JSON.stringify(object)).toString("base64url");
function decode(cursor) {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString());
  } catch {
    throw new HttpError(
      400,
      "INVALID_CURSOR",
      "La página solicitada no es válida.",
    );
  }
}
export function serialize(doc) {
  const out = { ...doc.data(), id: doc.id };
  for (const key of ["createdAt", "updatedAt", "occurredAt"])
    if (out[key]?.toDate) out[key] = out[key].toDate().toISOString();
  delete out.searchPrefixes;
  delete out.nameNormalized;
  return out;
}
export async function products(db, query) {
  const input = parse(
    z
      .object({
        ...pageFields,
        q: z.string().trim().max(80).optional(),
        category: z.string().max(60).optional(),
        status: z.enum(["active", "inactive", "all"]).default("all"),
        lowOnly: z.enum(["true", "false"]).default("false"),
      })
      .strict(),
    query,
  );
  let ref = db.collection("products");
  if (input.q)
    ref = ref.where("searchPrefixes", "array-contains", normalize(input.q));
  if (input.category) ref = ref.where("category", "==", input.category);
  if (input.status !== "all")
    ref = ref.where("active", "==", input.status === "active");
  if (input.lowOnly === "true") ref = ref.where("isLowStock", "==", true);
  ref = ref.orderBy("nameNormalized").orderBy(FieldPath.documentId());
  const cursor = decode(input.cursor);
  if (cursor) {
    const data = parse(z.object({ name: z.string().max(120), id }), cursor);
    ref = ref.startAfter(data.name, data.id);
  }
  const snapshot = await ref.limit(input.limit + 1).get();
  const docs = snapshot.docs.slice(0, input.limit);
  const last = docs.at(-1);
  return {
    items: docs.map(serialize),
    nextCursor:
      snapshot.size > input.limit
        ? encode({ name: last.data().nameNormalized, id: last.id })
        : null,
  };
}
export function movementQuery(db, query, maxLimit = 100) {
  const input = parse(
    z
      .object({
        ...pageFields,
        limit: z.coerce.number().int().min(1).max(maxLimit).default(30),
        productId: id.optional(),
        type: z.enum(["IN", "OUT"]).optional(),
        from: z.iso.datetime({ offset: true }).optional(),
        to: z.iso.datetime({ offset: true }).optional(),
      })
      .strict(),
    query,
  );
  if (input.from && input.to && Date.parse(input.from) >= Date.parse(input.to))
    throw new HttpError(
      400,
      "INVALID_RANGE",
      "La fecha final debe ser posterior a la inicial.",
    );
  let ref = db.collection("movements");
  if (input.productId) ref = ref.where("productId", "==", input.productId);
  if (input.type) ref = ref.where("type", "==", input.type);
  if (input.from)
    ref = ref.where(
      "occurredAt",
      ">=",
      Timestamp.fromDate(new Date(input.from)),
    );
  if (input.to)
    ref = ref.where("occurredAt", "<", Timestamp.fromDate(new Date(input.to)));
  ref = ref
    .orderBy("occurredAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");
  const cursor = decode(input.cursor);
  if (cursor) {
    const value = parse(
      z.object({
        seconds: z.number().int(),
        nanoseconds: z.number().int().min(0).max(999999999),
        id,
      }),
      cursor,
    );
    ref = ref.startAfter(
      new Timestamp(value.seconds, value.nanoseconds),
      value.id,
    );
  }
  return { ref, input };
}
export async function movements(db, query) {
  const { ref, input } = movementQuery(db, query);
  const snapshot = await ref.limit(input.limit + 1).get();
  const docs = snapshot.docs.slice(0, input.limit);
  const last = docs.at(-1);
  const stamp = last?.data().occurredAt;
  return {
    items: docs.map(serialize),
    nextCursor:
      snapshot.size > input.limit
        ? encode({
            seconds: stamp.seconds,
            nanoseconds: stamp.nanoseconds,
            id: last.id,
          })
        : null,
  };
}
