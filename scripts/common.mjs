import http from "node:http";
import https from "node:https";
import { randomUUID } from "node:crypto";
import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { normalize, prefixes } from "../backend/src/domain.js";

export const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 1024 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 1024 });
export function firebaseApp(projectId) {
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const app =
    getApps().find((a) => a.options.projectId === projectId) ||
    initializeApp(
      { projectId, ...(emulator ? {} : { credential: applicationDefault() }) },
      projectId,
    );
  return app;
}
export const database = (projectId) => getFirestore(firebaseApp(projectId));
export function jsonRequest(
  base,
  path,
  { token, method = "GET", body, key, fault, timeout = 90000 } = {},
) {
  const url = new URL(path, base);
  if (!["https:", "http:"].includes(url.protocol))
    throw new Error("Protocolo no permitido.");
  if (
    url.protocol === "http:" &&
    !["127.0.0.1", "localhost"].includes(url.hostname)
  )
    throw new Error("HTTP solo se permite para emuladores de Cloud Shell.");
  const transport = url.protocol === "https:" ? https : http;
  const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    if (data) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(data);
    }
    if (key) headers["Idempotency-Key"] = key;
    if (fault) headers["X-Test-Failure"] = fault;
    const req = transport.request(
      url,
      {
        method,
        headers,
        agent: url.protocol === "https:" ? httpsAgent : httpAgent,
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          text += chunk;
          if (text.length > 10_000_000)
            req.destroy(new Error("Respuesta demasiado grande."));
        });
        res.on("end", () => {
          try {
            resolve({
              status: res.statusCode,
              body: text ? JSON.parse(text) : null,
              replay: res.headers["x-idempotent-replay"],
            });
          } catch {
            reject(new Error("Respuesta JSON no válida."));
          }
        });
        res.on("error", reject);
      },
    );
    req.setTimeout(timeout, () =>
      req.destroy(new Error("Tiempo de espera agotado.")),
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}
export async function tokenFromEnvironment() {
  if (process.env.TEST_ID_TOKEN) return process.env.TEST_ID_TOKEN;
  const { FIREBASE_API_KEY, TEST_EMAIL, TEST_PASSWORD } = process.env;
  if (!FIREBASE_API_KEY || !TEST_EMAIL || !TEST_PASSWORD)
    throw new Error(
      "Define FIREBASE_API_KEY, TEST_EMAIL y TEST_PASSWORD, o TEST_ID_TOKEN. No se imprimirán credenciales.",
    );
  const base = process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`
    : "https://identitytoolkit.googleapis.com";
  const prefix = process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? "/identitytoolkit.googleapis.com"
    : "";
  const response = await jsonRequest(
    base,
    `${prefix}/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
    {
      method: "POST",
      body: {
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
        returnSecureToken: true,
      },
    },
  );
  if (response.status !== 200)
    throw new Error("No fue posible autenticar al usuario de prueba.");
  return response.body.idToken;
}
export async function resetFixture(
  db,
  fixtureId,
  stock,
  { preserveOperations = false } = {},
) {
  if (!fixtureId.startsWith("loadtest-"))
    throw new Error("El producto de prueba debe empezar por loadtest-.");
  const ref = db.collection("products").doc(fixtureId);
  const current = await ref.get();
  if (current.exists && current.data().testFixture !== true)
    throw new Error(
      "No se puede sobrescribir un producto que no sea una fixture de prueba.",
    );
  // Las rondas conservan los resultados para que un reintento tardío no pueda
  // volver a descontar del saldo recién restablecido.
  const collections = preserveOperations
    ? ["movements"]
    : ["movements", "operations"];
  for (const collection of collections) {
    while (true) {
      const snap = await db
        .collection(collection)
        .where("productId", "==", fixtureId)
        .limit(400)
        .get();
      if (snap.empty) break;
      const batch = db.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  const now = Timestamp.now();
  const code = fixtureId.toUpperCase().slice(0, 40);
  const name = "Producto de prueba concurrente";
  await ref.set({
    code,
    name,
    nameNormalized: normalize(name),
    searchPrefixes: prefixes(name, code),
    description: "Fixture aislada para pruebas autorizadas",
    category: "Pruebas",
    priceCents: 100,
    minStock: 5,
    active: true,
    stock,
    isLowStock: stock < 5,
    testFixture: true,
    createdAt: now,
    updatedAt: now,
  });
  return ref;
}
export function uniqueKey(prefix = "test") {
  return `${prefix}-${randomUUID()}`;
}
export function closeAgents() {
  httpAgent.destroy();
  httpsAgent.destroy();
}
