import test from "node:test";
import assert from "node:assert/strict";
import {
  nextStock,
  fingerprint,
  csv,
  prefixes,
  MAX_STOCK,
} from "../src/domain.js";
import { requireAccess } from "../src/errors.js";

test("una salida exacta puede agotar el inventario", () =>
  assert.equal(nextStock(5, "OUT", 5), 0));
test("se rechaza una salida insuficiente", () =>
  assert.throws(() => nextStock(4, "OUT", 5), { code: "INSUFFICIENT_STOCK" }));
test("las entradas aumentan la existencia", () =>
  assert.equal(nextStock(4, "IN", 5), 9));
test("no se aceptan fracciones ni cantidades cero o negativas", () => {
  for (const q of [0, -1, 0.5, NaN, Infinity, "1"])
    assert.throws(() => nextStock(5, "OUT", q), { code: "INVALID_QUANTITY" });
});
test("se detecta una existencia almacenada corrupta", () =>
  assert.throws(() => nextStock(-1, "IN", 1), { code: "INVALID_STOCK" }));
test("se previene el desbordamiento del límite de existencias", () =>
  assert.throws(() => nextStock(MAX_STOCK, "IN", 1), { code: "STOCK_LIMIT" }));
test("el hash canónico no depende del orden de propiedades", () => {
  assert.equal(
    fingerprint("u", { productId: "p", type: "OUT", quantity: 1, note: "" }),
    fingerprint("u", { quantity: 1, type: "OUT", productId: "p" }),
  );
});
test("reutilizar una clave con otro contenido o actor cambia la huella", () => {
  const data = { productId: "p", type: "OUT", quantity: 1 };
  assert.notEqual(fingerprint("a", data), fingerprint("b", data));
  assert.notEqual(
    fingerprint("a", data),
    fingerprint("a", { ...data, quantity: 2 }),
  );
});
test("un operador activo puede operar pero no administrar", () => {
  requireAccess({ active: true, role: "operator" });
  assert.throws(
    () => requireAccess({ active: true, role: "operator" }, ["admin"]),
    { status: 403 },
  );
});
test("un administrador suspendido y un usuario sin perfil no acceden", () => {
  for (const p of [
    undefined,
    { active: false, role: "admin" },
    { active: true, role: "unknown" },
  ])
    assert.throws(() => requireAccess(p), { status: 403 });
});
test("el CSV protege fórmulas, comillas, saltos y acentos", () => {
  const result = csv([["=SUM(A1)", 'a"b', "línea\ndos", -2]]);
  assert.equal(result, '\uFEFF"\'=SUM(A1)","a""b","línea\ndos","-2"\r\n');
});
test("la búsqueda tolera mayúsculas y acentos por prefijo de palabra o código", () => {
  const found = prefixes("Café Molido", "CAFE-001");
  for (const q of ["cafe", "mol", "cafe-00", "cafe m"])
    assert.ok(found.includes(q));
});
