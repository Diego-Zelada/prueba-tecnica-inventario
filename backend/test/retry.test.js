import test, { beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { HttpError } from "../src/errors.js";

beforeEach(() => {
  mock.method(console, "error", () => {});
  mock.method(console, "log", () => {});
});
afterEach(() => mock.restoreAll());

async function failedMovement(error) {
  const db = {
    collection: () => ({
      doc: () => ({
        get: async () => ({
          data: () => ({ role: "operator", active: true, displayName: "Prueba" }),
        }),
      }),
    }),
    runTransaction: async () => { throw error; },
  };
  const app = createApp({
    db, projectId: "demo-http-errors",
    auth: { verifyIdToken: async () => ({ uid: "test-operator" }) },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/movements`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer unit-test",
          "Content-Type": "application/json",
          "Idempotency-Key": "unit-retry-123",
        },
        body: JSON.stringify({
          productId: "loadtest-errors", type: "OUT", quantity: 1, note: "Prueba",
        }),
      },
    );
    return {
      status: response.status,
      retryAfter: response.headers.get("retry-after"),
      body: await response.json(),
    };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test("el agotamiento de reintentos del SDK devuelve 503 y permite reintentar", async () => {
  const result = await failedMovement(new Error("Exceeded maximum number of retries allowed."));
  assert.equal(result.status, 503);
  assert.equal(result.retryAfter, "1");
  assert.equal(result.body.error.code, "RETRYABLE_ERROR");
});

test("la contención gRPC y HTTP de Firestore conserva una respuesta transitoria", async () => {
  for (const code of [10, 409, 4, 8]) {
    const result = await failedMovement(Object.assign(new Error("Contención"), { code }));
    assert.equal(result.status, 503);
    assert.equal(result.body.error.code, "RETRYABLE_ERROR");
  }
});

test("un rechazo de negocio conserva HTTP 409 y no pide reintento automático", async () => {
  const result = await failedMovement(new HttpError(409, "INSUFFICIENT_STOCK", "Sin existencias"));
  assert.equal(result.status, 409);
  assert.equal(result.retryAfter, null);
  assert.equal(result.body.error.code, "INSUFFICIENT_STOCK");
});

test("un error desconocido conserva HTTP 500 sin revelar su detalle interno", async () => {
  const result = await failedMovement(new Error("Detalle interno de programación"));
  assert.equal(result.status, 500);
  assert.equal(result.retryAfter, null);
  assert.equal(result.body.error.code, "INTERNAL_ERROR");
  assert.ok(!JSON.stringify(result.body).includes("Detalle interno de programación"));
});
