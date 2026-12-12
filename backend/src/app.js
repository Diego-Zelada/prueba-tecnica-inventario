import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError, requireAccess } from "./errors.js";
import {
  parse,
  id,
  requestKey,
  productSchema,
  editProductSchema,
  movementSchema,
  userSchema,
  userEditSchema,
} from "./validation.js";
import { recordMovement } from "./inventory.js";
import { saveProduct } from "./catalog.js";
import { changeUser, provisionUser } from "./users.js";
import { products, movements, movementQuery, serialize } from "./queries.js";
import { csv, digest } from "./domain.js";

export function createApp({ db, auth, projectId, testFaultsAllowed = false }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "32kb" }));
  app.use((req, res, next) => {
    req.traceId = randomUUID();
    res.set({ "X-Request-Id": req.traceId, "Cache-Control": "no-store" });
    const start = Date.now();
    res.on("finish", () =>
      console.log(
        JSON.stringify({
          severity: "INFO",
          traceId: req.traceId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.json({
      status: "ok",
      projectId,
      version: process.env.COMMIT_SHA || "unpublished",
      testHooks: testFaultsAllowed,
    }),
  );
  app.use("/api", async (req, res, next) => {
    const match = req.headers.authorization?.match(/^Bearer (\S+)$/);
    if (!match)
      throw new HttpError(
        401,
        "UNAUTHENTICATED",
        "Inicia sesión para continuar.",
      );
    let token;
    try {
      token = await auth.verifyIdToken(match[1], true);
    } catch (error) {
      if (
        [
          "auth/id-token-expired",
          "auth/id-token-revoked",
          "auth/argument-error",
          "auth/invalid-id-token",
          "auth/user-disabled",
          "auth/user-not-found",
        ].includes(error.code)
      ) {
        throw new HttpError(
          401,
          "SESSION_EXPIRED",
          "Tu sesión no es válida. Vuelve a iniciar sesión.",
        );
      }
      throw error;
    }
    const profile = (await db.collection("users").doc(token.uid).get()).data();
    requireAccess(profile);
    req.actor = { ...profile, uid: token.uid };
    next();
  });
  const admin = (req, _res, next) => {
    requireAccess(req.actor, ["admin"]);
    next();
  };
  app.get("/api/me", (req, res) => res.json(req.actor));
  app.get("/api/categories", async (_req, res) =>
    res.json({
      items: (
        await db.collection("categories").orderBy("name").limit(1000).get()
      ).docs.map((d) => d.data().name),
    }),
  );
  app.get("/api/products", async (req, res) =>
    res.json(await products(db, req.query)),
  );
  app.get("/api/products/:id", async (req, res) => {
    const doc = await db
      .collection("products")
      .doc(parse(id, req.params.id))
      .get();
    if (!doc.exists)
      throw new HttpError(404, "PRODUCT_NOT_FOUND", "El producto no existe.");
    res.json(serialize(doc));
  });
  app.post("/api/products", admin, async (req, res) => {
    const productId = await saveProduct(
      db,
      req.actor.uid,
      parse(productSchema, req.body),
    );
    res.status(201).json({ id: productId });
  });
  app.patch("/api/products/:id", admin, async (req, res) => {
    const productId = await saveProduct(
      db,
      req.actor.uid,
      parse(editProductSchema, req.body),
      parse(id, req.params.id),
    );
    res.json({ id: productId });
  });
  app.post("/api/movements", async (req, res) => {
    const key = parse(requestKey, req.get("Idempotency-Key"));
    const input = parse(movementSchema, req.body);
    const fault = req.get("X-Test-Failure");
    if (
      fault &&
      (!testFaultsAllowed || !["before-commit", "after-commit"].includes(fault))
    ) {
      throw new HttpError(
        400,
        "TEST_HOOK_DISABLED",
        "El mecanismo de fallas de prueba está deshabilitado.",
      );
    }
    const result = await recordMovement(db, req.actor.uid, key, input, {
      beforeCommit: fault === "before-commit",
    });
    console.log(
      JSON.stringify({
        severity: "INFO",
        event: "inventory_result",
        traceId: req.traceId,
        requestId: key,
        outcome: result.body.outcome,
        replay: result.replay,
      }),
    );
    if (fault === "after-commit") {
      res.destroy();
      return;
    }
    res
      .set("X-Idempotent-Replay", String(result.replay))
      .status(result.status)
      .json(result.body);
  });
  app.get("/api/movements", async (req, res) =>
    res.json(await movements(db, req.query)),
  );
  app.get("/api/operations/:key", async (req, res) => {
    const key = parse(requestKey, req.params.key);
    const doc = await db.collection("operations").doc(digest(key)).get();
    if (!doc.exists)
      throw new HttpError(
        404,
        "OPERATION_NOT_FOUND",
        "La operación aún no tiene un resultado confirmado. Reintenta con el mismo identificador.",
      );
    if (doc.data().actorUid !== req.actor.uid)
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Esta operación pertenece a otro usuario.",
      );
    res.json({
      httpStatus: doc.data().httpStatus,
      response: doc.data().response,
    });
  });
  app.get("/api/reports/stock", admin, async (req, res) =>
    res.json(await products(db, req.query)),
  );
  app.get("/api/reports/summary", admin, async (_req, res) => {
    const [all, active, low] = await Promise.all([
      db.collection("products").count().get(),
      db.collection("products").where("active", "==", true).count().get(),
      db
        .collection("products")
        .where("active", "==", true)
        .where("isLowStock", "==", true)
        .count()
        .get(),
    ]);
    res.json({
      total: all.data().count,
      active: active.data().count,
      low: low.data().count,
    });
  });
  app.get("/api/reports/movements.csv", admin, async (req, res) => {
    const { ref, input } = movementQuery(
      db,
      { ...req.query, limit: 10000 },
      10000,
    );
    if (
      !input.from ||
      !input.to ||
      Date.parse(input.to) - Date.parse(input.from) > 366 * 86400000
    ) {
      throw new HttpError(
        400,
        "EXPORT_RANGE_REQUIRED",
        "Selecciona un rango máximo de 366 días para exportar.",
      );
    }
    const snapshot = await ref.limit(10001).get();
    if (snapshot.size > 10000)
      throw new HttpError(
        422,
        "EXPORT_TOO_LARGE",
        "Reduce el rango de fechas; hay más de 10000 movimientos.",
      );
    const rows = snapshot.docs
      .map(serialize)
      .map((m) => [
        m.occurredAt,
        m.productCode,
        m.productName,
        m.type,
        m.quantity,
        m.stockBefore,
        m.stockAfter,
        m.actorName,
        m.requestId,
        m.note,
      ]);
    res
      .set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="movimientos.csv"',
      })
      .send(
        csv([
          [
            "Fecha UTC",
            "Código",
            "Producto",
            "Tipo",
            "Cantidad",
            "Existencia anterior",
            "Existencia posterior",
            "Usuario",
            "Solicitud",
            "Nota",
          ],
          ...rows,
        ]),
      );
  });
  app.get("/api/users", admin, async (req, res) => {
    const query = parse(
      z.object({ cursor: z.string().max(254).optional() }).strict(),
      req.query,
    );
    let ref = db.collection("users").orderBy("email");
    if (query.cursor) ref = ref.startAfter(query.cursor);
    const snap = await ref.limit(51).get();
    const docs = snap.docs.slice(0, 50);
    res.json({
      items: docs.map(serialize),
      nextCursor: snap.size > 50 ? docs.at(-1).data().email : null,
    });
  });
  app.post("/api/users", admin, async (req, res) =>
    res
      .status(201)
      .json(
        await provisionUser(
          db,
          auth,
          req.actor.uid,
          parse(userSchema, req.body),
        ),
      ),
  );
  app.patch("/api/users/:uid", admin, async (req, res) => {
    await changeUser(
      db,
      req.actor.uid,
      parse(id, req.params.uid),
      parse(userEditSchema, req.body),
    );
    res.json({ message: "Permisos actualizados." });
  });
  app.use((_req, _res) => {
    throw new HttpError(404, "NOT_FOUND", "La ruta solicitada no existe.");
  });
  app.use((error, req, res, _next) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const transient = [
      4,
      8,
      10,
      14,
      "ABORTED",
      "UNAVAILABLE",
      "DEADLINE_EXCEEDED",
      "RESOURCE_EXHAUSTED",
    ].includes(error.code);
    const malformed = error.type === "entity.parse.failed";
    const tooLarge = error.type === "entity.too.large";
    const status =
      error instanceof HttpError
        ? error.status
        : tooLarge
          ? 413
          : malformed
            ? 400
            : transient
              ? 503
              : 500;
    const code =
      error instanceof HttpError
        ? error.code
        : tooLarge
          ? "BODY_TOO_LARGE"
          : malformed
            ? "INVALID_JSON"
            : transient
              ? "RETRYABLE_ERROR"
              : "INTERNAL_ERROR";
    const message =
      error instanceof HttpError
        ? error.message
        : status === 503
          ? "El servicio está ocupado. Reintenta con el mismo identificador de solicitud."
          : status === 400
            ? "El JSON recibido no es válido."
            : status === 413
              ? "La solicitud es demasiado grande."
              : "No fue posible completar la solicitud. Conserva su identificador y reintenta.";
    if (status === 503) res.set("Retry-After", "1");
    console.error(
      JSON.stringify({
        severity: "ERROR",
        traceId: req.traceId,
        code,
        internalCode: error.code,
        message: error.message,
      }),
    );
    res.status(status).json({ error: { code, message }, traceId: req.traceId });
  });
  return app;
}
