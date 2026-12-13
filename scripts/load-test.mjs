import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { digest } from "../backend/src/domain.js";
import {
  database,
  jsonRequest,
  delay,
  tokenFromEnvironment,
  resetFixture,
  uniqueKey,
  closeAgents,
} from "./common.mjs";

export async function runLoadTest({
  base,
  projectId,
  token,
  db,
  runs = 10,
  requests = 100,
  initialStock = 50,
  quantity = 1,
  fixtureId = "loadtest-concurrency",
  output = "evidence/cloud",
}) {
  if (process.env.RUN_LOAD_TESTS_FOR_PROJECT !== projectId)
    throw new Error(
      "Autoriza explícitamente el proyecto aislado con RUN_LOAD_TESTS_FOR_PROJECT.",
    );
  for (const [key, value] of Object.entries({
    runs,
    requests,
    initialStock,
    quantity,
  }))
    if (
      !Number.isSafeInteger(value) ||
      value < (key === "initialStock" ? 0 : 1)
    )
      throw new Error(`${key} no es válido.`);
  if (requests > 1000 || runs > 100)
    throw new Error(
      "La prueba está limitada a 1000 solicitudes por ronda y 100 rondas.",
    );
  if (initialStock > 1_000_000_000 || quantity > 1_000_000_000)
    throw new Error(
      "Existencia y cantidad deben ser menores o iguales a 1000000000.",
    );
  const health = await jsonRequest(base, "/api/health");
  assert.equal(
    health.body.projectId,
    projectId,
    "La API y Firestore deben pertenecer al mismo proyecto.",
  );
  await mkdir(output, { recursive: true });
  const report = {
    startedAt: new Date().toISOString(),
    projectId,
    api: base,
    source: process.env.FIRESTORE_EMULATOR_HOST ? "emulator" : "google-cloud",
    commit: health.body.version,
    parameters: { runs, requests, initialStock, quantity, fixtureId },
    runs: [],
    passed: false,
  };
  let inFlight = 0;
  let maxInFlight = 0;
  async function issue(input, key) {
    const start = Date.now();
    let attempts = 0;
    for (; attempts < 9; attempts++) {
      try {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        const result = await jsonRequest(base, "/api/movements", {
          method: "POST",
          token,
          body: input,
          key,
          timeout: process.env.FIRESTORE_EMULATOR_HOST ? 300000 : 90000,
        });
        if ([408, 429, 500, 502, 503, 504].includes(result.status)) {
          if (attempts === 8)
            throw new Error(`HTTP ${result.status} sin resolución.`);
        } else
          return {
            ...result,
            key,
            attempts: attempts + 1,
            durationMs: Date.now() - start,
          };
      } catch (error) {
        if (attempts === 8) throw error;
      } finally {
        inFlight--;
      }
      await delay(Math.min(250 * 2 ** attempts, 5000) * (0.5 + Math.random()));
    }
  }
  const file = `${output}/concurrency-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  try {
    for (let n = 1; n <= runs; n++) {
      const productRef = await resetFixture(db, fixtureId, initialStock, {
        preserveOperations: true,
      });
      console.log(
        `Iniciando ronda ${n}/${runs}: ${requests} solicitudes concurrentes...`,
      );
      maxInFlight = 0;
      const body = {
        productId: fixtureId,
        type: "OUT",
        quantity,
        note: `Ronda ${n}`,
      };
      const keys = Array.from({ length: requests }, () =>
        uniqueKey(`round${n}`),
      );
      // Promise.all inicia todas las solicitudes sin esperar a que termine otra.
      // Agent permite 1024 conexiones, más que las 1000 solicitudes máximas.
      const settled = await Promise.allSettled(
        keys.map((key) => issue(body, key)),
      );
      report.failedRound = {
        round: n,
        results: settled.map((r, i) =>
          r.status === "fulfilled"
            ? r.value
            : { key: keys[i], error: r.reason.message },
        ),
      };
      const failures = settled.filter((r) => r.status === "rejected");
      if (failures.length) {
        throw new Error(
          `${failures.length} solicitudes quedaron sin resolución; no se reinicia la fixture.`,
        );
      }
      const results = settled.map((r) => r.value);
      const confirmed = results.filter(
        (r) => r.status === 201 && r.body.outcome === "confirmed",
      );
      const rejected = results.filter(
        (r) => r.status === 409 && r.body.error?.code === "INSUFFICIENT_STOCK",
      );
      const expected = Math.min(requests, Math.floor(initialStock / quantity));
      assert.equal(confirmed.length, expected);
      assert.equal(rejected.length, requests - expected);
      const beforeReplay = (await productRef.get()).data().stock;
      const replaySettled = await Promise.allSettled(
        confirmed.map((r) => issue(body, r.key)),
      );
      if (replaySettled.some((r) => r.status === "rejected"))
        throw new Error(
          "No fue posible verificar todas las repeticiones; no se reinicia la fixture.",
        );
      const duplicates = replaySettled.map((r) => r.value);
      duplicates.forEach((r, i) => {
        assert.equal(r.status, 201);
        assert.equal(r.replay, "true");
        assert.deepEqual(r.body, confirmed[i].body);
      });
      const stock = (await productRef.get()).data().stock;
      const snapshot = await db
        .collection("movements")
        .where("productId", "==", fixtureId)
        .get();
      const movements = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        occurredAt: d.data().occurredAt.toDate().toISOString(),
      }));
      const operations = await db.getAll(
        ...keys.map((key) => db.collection("operations").doc(digest(key))),
      );
      const operationCount = operations.filter((doc) => doc.exists).length;
      assert.equal(stock, initialStock - expected * quantity);
      assert.equal(stock, beforeReplay);
      assert.equal(snapshot.size, expected);
      assert.equal(operationCount, requests);
      operations.forEach((doc) => {
        assert.equal(doc.data().productId, fixtureId);
        assert.ok(keys.includes(doc.data().requestId));
      });
      assert.equal(new Set(movements.map((m) => m.requestId)).size, expected);
      assert.equal(
        initialStock - movements.reduce((sum, m) => sum + m.quantity, 0),
        stock,
      );
      movements.forEach((m) => {
        assert.ok(m.stockBefore >= quantity);
        assert.ok(m.stockAfter >= 0);
        assert.equal(m.stockBefore - m.quantity, m.stockAfter);
      });
      const round = {
        round: n,
        confirmed: confirmed.length,
        rejected: rejected.length,
        finalStock: stock,
        movementCount: snapshot.size,
        operationCount,
        duplicateReplays: duplicates.length,
        duplicateMovements:
          movements.length - new Set(movements.map((m) => m.requestId)).size,
        maxClientInFlight: maxInFlight,
        passed: true,
        results,
        movements,
      };
      report.runs.push(round);
      delete report.failedRound;
      await writeFile(file, JSON.stringify(report, null, 2));
      console.log(
        `Ronda ${n}/${runs}: ${confirmed.length} confirmadas | ${rejected.length} rechazadas | stock ${stock} | movimientos ${snapshot.size} | repeticiones sin cambios`,
      );
    }
    report.passed = true;
  } catch (error) {
    report.error = error.message;
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    await writeFile(file, JSON.stringify(report, null, 2));
  }
  console.log(`Evidencia real guardada en ${file}`);
  return report;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { values } = parseArgs({
    options: {
      api: { type: "string" },
      project: { type: "string" },
      runs: { type: "string", default: "10" },
      requests: { type: "string", default: "100" },
      stock: { type: "string", default: "50" },
      quantity: { type: "string", default: "1" },
      fixture: { type: "string", default: "loadtest-concurrency" },
      output: { type: "string", default: "evidence/cloud" },
    },
  });
  try {
    const projectId = values.project || process.env.GOOGLE_CLOUD_PROJECT;
    const base = values.api || process.env.API_BASE_URL;
    if (!projectId || !base) throw new Error("Indica --project y --api.");
    await runLoadTest({
      base,
      projectId,
      token: await tokenFromEnvironment(),
      db: database(projectId),
      runs: Number(values.runs),
      requests: Number(values.requests),
      initialStock: Number(values.stock),
      quantity: Number(values.quantity),
      fixtureId: values.fixture,
      output: values.output,
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    closeAgents();
  }
}
