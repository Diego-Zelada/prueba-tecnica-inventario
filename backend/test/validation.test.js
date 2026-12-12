import test from "node:test";
import assert from "node:assert/strict";
import { movementSchema, parse } from "../src/validation.js";

const movement = { productId: "producto-1", type: "OUT", quantity: 1 };

test("cada entrada o salida exige un motivo no vacío", () => {
  for (const type of ["IN", "OUT"]) {
    for (const note of [undefined, null, "", "   ", "\n\t"]) {
      assert.throws(() => parse(movementSchema, { ...movement, type, note }), {
        status: 400,
        code: "INVALID_INPUT",
      });
    }
  }
});

test("el motivo se normaliza antes de identificar y registrar la operación", () => {
  assert.deepEqual(
    parse(movementSchema, { ...movement, note: "  Entrega al cliente  " }),
    { ...movement, note: "Entrega al cliente" },
  );
});

test("el cliente no puede imponer saldos, responsables ni fechas", () => {
  for (const field of ["stock", "stockAfter", "actorUid", "occurredAt"]) {
    assert.throws(
      () => parse(movementSchema, { ...movement, note: "Venta", [field]: 1 }),
      { status: 400, code: "INVALID_INPUT" },
    );
  }
});
