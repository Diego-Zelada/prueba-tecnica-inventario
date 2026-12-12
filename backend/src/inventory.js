import { Timestamp } from "firebase-admin/firestore";
import { digest, fingerprint, nextStock } from "./domain.js";
import { HttpError, requireAccess } from "./errors.js";

// No hay bloqueo en memoria: la consistencia pertenece a Firestore y funciona
// entre procesos, instancias y reintentos. El callback no produce efectos externos.
export async function recordMovement(
  db,
  actorUid,
  key,
  input,
  { beforeCommit = false } = {},
) {
  const operationRef = db.collection("operations").doc(digest(key));
  const productRef = db.collection("products").doc(input.productId);
  const userRef = db.collection("users").doc(actorUid);
  const hash = fingerprint(actorUid, input);
  return db.runTransaction(
    async (tx) => {
      // Todas las lecturas preceden a todas las escrituras.
      const [actorDoc, operationDoc] = await tx.getAll(userRef, operationRef);
      const actor = actorDoc.data();
      requireAccess(actor);
      if (operationDoc.exists) {
        const saved = operationDoc.data();
        if (saved.actorUid !== actorUid || saved.fingerprint !== hash) {
          throw new HttpError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Este identificador ya corresponde a otra solicitud.",
          );
        }
        return { status: saved.httpStatus, body: saved.response, replay: true };
      }
      const productDoc = await tx.get(productRef);
      if (!productDoc.exists)
        throw new HttpError(404, "PRODUCT_NOT_FOUND", "El producto no existe.");
      const product = productDoc.data();
      const occurredAt = Timestamp.now();
      let stockAfter;
      let rejection;
      if (!product.active)
        rejection = new HttpError(
          409,
          "PRODUCT_INACTIVE",
          "El producto está desactivado.",
        );
      else {
        try {
          stockAfter = nextStock(product.stock, input.type, input.quantity);
        } catch (error) {
          if (error.status === 409) rejection = error;
          else throw error;
        }
      }
      const body = rejection
        ? {
            requestId: key,
            outcome: "rejected",
            error: { code: rejection.code, message: rejection.message },
            stock: product.stock,
            occurredAt: occurredAt.toDate().toISOString(),
          }
        : {
            requestId: key,
            outcome: "confirmed",
            movementId: operationRef.id,
            productId: input.productId,
            type: input.type,
            quantity: input.quantity,
            stockBefore: product.stock,
            stockAfter,
            occurredAt: occurredAt.toDate().toISOString(),
          };
      const status = rejection ? 409 : 201;
      if (!rejection) {
        tx.update(productRef, {
          stock: stockAfter,
          isLowStock: stockAfter < product.minStock,
          updatedAt: occurredAt,
        });
        tx.create(db.collection("movements").doc(operationRef.id), {
          ...input,
          requestId: key,
          actorUid,
          actorName: actor.displayName,
          productCode: product.code,
          productName: product.name,
          stockBefore: product.stock,
          stockAfter,
          occurredAt,
        });
      }
      // Los rechazos de negocio también son estables. Para una nueva intención,
      // después de reabastecer, el cliente debe crear otro identificador.
      tx.create(operationRef, {
        actorUid,
        productId: input.productId,
        requestId: key,
        fingerprint: hash,
        httpStatus: status,
        response: body,
        createdAt: occurredAt,
      });
      if (beforeCommit)
        throw new HttpError(
          503,
          "INJECTED_FAILURE",
          "Falla de prueba antes del commit.",
        );
      return { status, body, replay: false };
    },
    { maxAttempts: 20 },
  );
}
