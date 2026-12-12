import { Timestamp } from "firebase-admin/firestore";
import { digest, normalize, prefixes } from "./domain.js";
import { HttpError, requireAccess } from "./errors.js";

export async function saveProduct(db, uid, input, productId) {
  const ref = productId
    ? db.collection("products").doc(productId)
    : db.collection("products").doc();
  await db.runTransaction(async (tx) => {
    const actor = await tx.get(db.collection("users").doc(uid));
    requireAccess(actor.data(), ["admin"]);
    const current = productId ? await tx.get(ref) : null;
    if (productId && !current.exists)
      throw new HttpError(404, "PRODUCT_NOT_FOUND", "El producto no existe.");
    const code = productId ? current.data().code : input.code;
    const codeRef = db.collection("productCodes").doc(digest(code));
    if (!productId && (await tx.get(codeRef)).exists)
      throw new HttpError(
        409,
        "DUPLICATE_CODE",
        "Ya existe un producto con ese código.",
      );
    const stock = current?.data().stock ?? 0;
    const now = Timestamp.now();
    const data = {
      ...input,
      code,
      nameNormalized: normalize(input.name),
      searchPrefixes: prefixes(input.name, code),
      isLowStock: stock < input.minStock,
      updatedAt: now,
    };
    if (!productId) {
      tx.create(codeRef, { productId: ref.id, code });
      tx.create(ref, { ...data, stock: 0, createdAt: now });
    } else tx.update(ref, data);
    tx.set(db.collection("categories").doc(digest(input.category)), {
      name: input.category,
    });
    tx.create(db.collection("audit").doc(), {
      actorUid: uid,
      action: productId ? "PRODUCT_UPDATED" : "PRODUCT_CREATED",
      productId: ref.id,
      occurredAt: now,
    });
  });
  return ref.id;
}
