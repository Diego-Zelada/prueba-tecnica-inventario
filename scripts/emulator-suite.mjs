// Ejecutar únicamente en el terminal de Google Cloud Shell con npm run test:emulators.
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { getAuth } from "firebase-admin/auth";
import {
  database,
  firebaseApp,
  jsonRequest,
  delay,
  resetFixture,
  uniqueKey,
  closeAgents,
} from "./common.mjs";
import { runLoadTest } from "./load-test.mjs";
const { values } = parseArgs({
  options: { "with-load": { type: "boolean", default: false } },
});
const projectId = "demo-inventario";
if (
  !process.env.FIRESTORE_EMULATOR_HOST ||
  !process.env.FIREBASE_AUTH_EMULATOR_HOST
)
  throw new Error("Esta suite requiere ambos emuladores.");
process.env.GOOGLE_CLOUD_PROJECT = projectId;
process.env.RUN_LOAD_TESTS_FOR_PROJECT = projectId;
const db = database(projectId);
const auth = getAuth(firebaseApp(projectId));
const base = "http://127.0.0.1:8080";
await mkdir("evidence/emulator", { recursive: true });
const backendLog = await import("node:fs").then((fs) =>
  fs.openSync("evidence/emulator/backend.log", "w"),
);
const child = spawn(process.execPath, ["backend/src/index.js"], {
  env: {
    ...process.env,
    NODE_ENV: "test",
    ALLOW_TEST_FAULTS: "1",
    PORT: "8080",
  },
  stdio: ["ignore", backendLog, backendLog],
});
const evidence = {
  source: "emulator",
  scope: values["with-load"] ? "scenarios-and-load" : "scenarios-and-permissions",
  loadTest: { requested: values["with-load"], executed: false },
  startedAt: new Date().toISOString(),
  tests: [],
  passed: false,
};
async function check(name, fn) {
  await fn();
  evidence.tests.push({ name, passed: true });
  console.log(`OK: ${name}`);
}
async function createUser(role) {
  const email = `loadtest-${randomUUID()}@example.test`;
  const password = randomUUID() + "Aa1!";
  const user = await auth.createUser({ email, password });
  await db
    .collection("users")
    .doc(user.uid)
    .set({ email, displayName: `Prueba ${role}`, role, active: true });
  const login = await jsonRequest(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,
    "/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key",
    { method: "POST", body: { email, password, returnSecureToken: true } },
  );
  assert.equal(login.status, 200);
  return { uid: user.uid, token: login.body.idToken };
}
try {
  let ready = false;
  for (let n = 0; n < 80; n++) {
    try {
      const health = await jsonRequest(base, "/api/health", { timeout: 1000 });
      if (health.body.testHooks) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, "La API no inició correctamente.");
  const admin = await createUser("admin");
  const b = await createUser("operator");
  const c = await createUser("operator");
  await db.doc("system/access").set({ activeAdmins: 1 });
  const productId = "loadtest-scenarios";
  let ref = await resetFixture(db, productId, 10);
  await check("A tres usuarios con salidas 6 5 y 4", async () => {
    const result = await Promise.all(
      [6, 5, 4].map((quantity, i) =>
        jsonRequest(base, "/api/movements", {
          method: "POST",
          token: [admin, b, c][i].token,
          key: uniqueKey(),
          body: { productId, type: "OUT", quantity, note: "Escenario A" },
        }),
      ),
    );
    result.forEach((r) => assert.ok([201, 409].includes(r.status)));
    const confirmed = result.filter((r) => r.status === 201);
    const stock = (await ref.get()).data().stock;
    assert.equal(
      stock,
      10 - confirmed.reduce((sum, r) => sum + r.body.quantity, 0),
    );
    assert.ok(stock >= 0);
    const rows = await db
      .collection("movements")
      .where("productId", "==", productId)
      .get();
    assert.equal(rows.size, confirmed.length);
    evidence.scenarioA = { results: result, finalStock: stock };
  });
  await check(
    "B solicitud duplicada concurrente y resultado original",
    async () => {
      ref = await resetFixture(db, productId, 10);
      const key = uniqueKey();
      const body = { productId, type: "OUT", quantity: 5, note: "Escenario B" };
      const result = await Promise.all(
        Array.from({ length: 10 }, () =>
          jsonRequest(base, "/api/movements", {
            method: "POST",
            token: b.token,
            key,
            body,
          }),
        ),
      );
      result.forEach((r) => {
        assert.equal(r.status, 201);
        assert.deepEqual(r.body, result[0].body);
      });
      assert.equal(result.filter((r) => r.replay === "false").length, 1);
      assert.equal((await ref.get()).data().stock, 5);
      assert.equal(
        (
          await db
            .collection("movements")
            .where("productId", "==", productId)
            .get()
        ).size,
        1,
      );
      const conflict = await jsonRequest(base, "/api/movements", {
        method: "POST",
        token: b.token,
        key,
        body: { ...body, quantity: 1 },
      });
      assert.equal(conflict.body.error.code, "IDEMPOTENCY_CONFLICT");
      const otherUser = await jsonRequest(base, "/api/movements", {
        method: "POST",
        token: c.token,
        key,
        body,
      });
      assert.equal(otherUser.status, 409);
    },
  );
  await check(
    "C falla antes del commit revierte todas las escrituras",
    async () => {
      ref = await resetFixture(db, productId, 10);
      const key = uniqueKey();
      const body = { productId, type: "OUT", quantity: 5, note: "Escenario C" };
      const failed = await jsonRequest(base, "/api/movements", {
        method: "POST",
        token: b.token,
        key,
        body,
        fault: "before-commit",
      });
      assert.equal(failed.status, 503);
      assert.equal((await ref.get()).data().stock, 10);
      assert.equal(
        (
          await db
            .collection("movements")
            .where("productId", "==", productId)
            .get()
        ).size,
        0,
      );
      assert.equal(
        (
          await db
            .collection("operations")
            .where("productId", "==", productId)
            .get()
        ).size,
        0,
      );
      assert.equal(
        (
          await jsonRequest(base, "/api/movements", {
            method: "POST",
            token: b.token,
            key,
            body,
          })
        ).status,
        201,
      );
      assert.equal((await ref.get()).data().stock, 5);
    },
  );
  await check(
    "B y C respuesta perdida después del commit se recupera sin otro descuento",
    async () => {
      ref = await resetFixture(db, productId, 10);
      const key = uniqueKey();
      const body = {
        productId,
        type: "OUT",
        quantity: 5,
        note: "Respuesta perdida",
      };
      await assert.rejects(
        jsonRequest(base, "/api/movements", {
          method: "POST",
          token: b.token,
          key,
          body,
          fault: "after-commit",
        }),
      );
      const result = await jsonRequest(base, "/api/movements", {
        method: "POST",
        token: b.token,
        key,
        body,
      });
      assert.equal(result.status, 201);
      assert.equal(result.replay, "true");
      assert.equal((await ref.get()).data().stock, 5);
    },
  );
  await check("Permisos y validaciones se aplican en el servidor", async () => {
    assert.equal((await jsonRequest(base, "/api/products")).status, 401);
    assert.equal(
      (await jsonRequest(base, "/api/reports/summary", { token: b.token }))
        .status,
      403,
    );
    assert.equal(
      (
        await jsonRequest(base, "/api/products", {
          token: b.token,
          method: "POST",
          body: {},
        })
      ).status,
      403,
    );
    assert.equal(
      (await jsonRequest(base, "/api/users", { token: b.token })).status,
      403,
    );
    const before = (await ref.get()).data().stock;
    for (const quantity of [0, -1, 1.5])
      assert.equal(
        (
          await jsonRequest(base, "/api/movements", {
            token: b.token,
            method: "POST",
            key: uniqueKey(),
            body: {
              productId,
              type: "OUT",
              quantity,
              note: "Validación de cantidad",
            },
          })
        ).status,
        400,
      );
    assert.equal((await ref.get()).data().stock, before);
  });
  await check("Rechazo idempotente aun después de reabastecer", async () => {
    ref = await resetFixture(db, productId, 0);
    const key = uniqueKey();
    const body = {
      productId,
      type: "OUT",
      quantity: 1,
      note: "Rechazo por falta de existencias",
    };
    const first = await jsonRequest(base, "/api/movements", {
      method: "POST",
      token: b.token,
      key,
      body,
    });
    assert.equal(first.status, 409);
    await jsonRequest(base, "/api/movements", {
      method: "POST",
      token: b.token,
      key: uniqueKey(),
      body: {
        productId,
        type: "IN",
        quantity: 3,
        note: "Reposición de existencias",
      },
    });
    const second = await jsonRequest(base, "/api/movements", {
      method: "POST",
      token: b.token,
      key,
      body,
    });
    assert.deepEqual(second.body, first.body);
    assert.equal((await ref.get()).data().stock, 3);
  });
  await check(
    "Un reintento anterior no descuenta del saldo de otra ronda",
    async () => {
      ref = await resetFixture(db, productId, 10);
      const key = uniqueKey();
      const body = {
        productId, type: "OUT", quantity: 2, note: "Ronda anterior",
      };
      const first = await jsonRequest(base, "/api/movements", {
        method: "POST", token: b.token, key, body,
      });
      assert.equal(first.status, 201);
      ref = await resetFixture(db, productId, 10, { preserveOperations: true });
      const replay = await jsonRequest(base, "/api/movements", {
        method: "POST", token: b.token, key, body,
      });
      assert.equal(replay.status, 201);
      assert.equal(replay.replay, "true");
      assert.deepEqual(replay.body, first.body);
      assert.equal((await ref.get()).data().stock, 10);
      assert.equal(
        (await db.collection("movements").where("productId", "==", productId).get()).size,
        0,
      );
    },
  );
  if (values["with-load"]) {
    evidence.loadTest.executed = true;
    evidence.loadTest.passed = false;
    await runLoadTest({
      base,
      projectId,
      token: admin.token,
      db,
      output: "evidence/emulator",
      runs: 10,
      requests: 100,
      initialStock: 50,
      quantity: 1,
    });
    evidence.loadTest.passed = true;
  }
  console.log("Escenarios y permisos comprobados. La evidencia obligatoria de carga D se obtiene contra Cloud Run y Firestore real.");
  evidence.passed = true;
} catch (error) {
  evidence.error = error.message;
  console.error(error);
  process.exitCode = 1;
} finally {
  evidence.finishedAt = new Date().toISOString();
  await writeFile(
    "evidence/emulator/scenarios.json",
    JSON.stringify(evidence, null, 2),
  );
  child.kill("SIGTERM");
  closeAgents();
}
