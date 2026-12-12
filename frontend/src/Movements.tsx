import { useState, type FormEvent } from "react";
import { ApiError, api, errorText, query, downloadCsv } from "./api";
import { date, More, Panel, Status, usePage } from "./components";
import { useSession } from "./session";
import type { Product, Movement, MovementInput, MovementResult } from "./types";
type Pending = { key: string; input: MovementInput };
function readPending(key: string): Pending | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (
      typeof v.key !== "string" ||
      !v.input?.productId ||
      !["IN", "OUT"].includes(v.input.type) ||
      !Number.isInteger(v.input.quantity)
    )
      return null;
    return v;
  } catch {
    return null;
  }
}
export function MovementHistory({
  revision = 0,
  report = false,
}: {
  revision?: number;
  report?: boolean;
}) {
  const [from, setFrom] = useState(
    new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [type, setType] = useState("");
  const [productId, setProductId] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const catalogue = usePage<Product>(
    `/products?${query({ q: productSearch, limit: "100" })}`,
  );
  const fromISO = from ? new Date(`${from}T00:00:00`).toISOString() : undefined;
  const toDate = to ? new Date(`${to}T00:00:00`) : null;
  if (toDate) toDate.setDate(toDate.getDate() + 1);
  const params = query({
    from: fromISO,
    to: toDate?.toISOString(),
    type,
    productId,
  });
  const page = usePage<Movement>(`/movements?${params}`, revision);
  async function exportFile() {
    setBusy(true);
    setError("");
    try {
      await downloadCsv(params);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title={
        report ? "Entradas y salidas por fecha" : "Historial de movimientos"
      }
      action={
        report && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void exportFile()}
          >
            {busy ? "Exportando…" : "Exportar CSV"}
          </button>
        )
      }
    >
      <div className="filters">
        <label>
          Desde
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <label>
          Tipo
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Entradas y salidas</option>
            <option value="IN">Entradas</option>
            <option value="OUT">Salidas</option>
          </select>
        </label>
        <label>
          Buscar producto
          <input
            placeholder="Nombre o código"
            value={productSearch}
            onChange={(e) => {
              setProductSearch(e.target.value);
              setProductId("");
            }}
            maxLength={80}
          />
        </label>
        <label>
          Producto
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
          >
            <option value="">Todos los productos</option>
            {productId && !catalogue.items.some((p) => p.id === productId) && (
              <option value={productId}>Producto seleccionado</option>
            )}
            {catalogue.items.map((p) => (
              <option value={p.id} key={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <More
        cursor={catalogue.cursor}
        loading={catalogue.loading}
        onClick={() => void catalogue.more()}
      />
      <p className="hint">
        Las fechas se muestran en la zona horaria de tu navegador. El CSV
        incluye fechas UTC.
      </p>
      <Status
        error={error || page.error || catalogue.error}
        loading={page.loading}
      />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Producto</th>
              <th>Movimiento</th>
              <th>Existencias</th>
              <th>Responsable</th>
              <th>Solicitud</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((m) => (
              <tr key={m.id}>
                <td>{date(m.occurredAt)}</td>
                <td>
                  <strong>{m.productName}</strong>
                  <small>{m.productCode}</small>
                  <button
                    className="link-button small"
                    onClick={() => {
                      setProductId(m.productId);
                      setProductSearch(m.productCode);
                    }}
                  >
                    Ver historial del producto
                  </button>
                </td>
                <td>
                  <span
                    className={`badge ${m.type === "IN" ? "positive" : "neutral"}`}
                  >
                    {m.type === "IN" ? "Entrada" : "Salida"}
                  </span>
                  <small>{m.quantity} unidades</small>
                  {m.note && <small>{m.note}</small>}
                </td>
                <td>
                  {m.stockBefore} → <strong>{m.stockAfter}</strong>
                </td>
                <td>{m.actorName}</td>
                <td>
                  <code title={m.requestId}>{m.requestId.slice(0, 12)}…</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!page.loading && !page.error && !page.items.length && (
        <p className="empty">No hay movimientos en el rango seleccionado.</p>
      )}
      <More
        cursor={page.cursor}
        loading={page.loading}
        onClick={() => void page.more()}
      />
    </Panel>
  );
}
export default function Movements() {
  const { profile } = useSession();
  const storageKey = `inventory-pending:${profile!.uid}`;
  const [pending, setPending] = useState<Pending | null>(() =>
    readPending(storageKey),
  );
  const [q, setQ] = useState("");
  const [productId, setProductId] = useState("");
  const [type, setType] = useState<"IN" | "OUT">("IN");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const page = usePage<Product>(
    `/products?${query({ q, status: "active", limit: "100" })}`,
    revision,
  );
  function clear() {
    localStorage.removeItem(storageKey);
    setPending(null);
    setRevision((r) => r + 1);
  }
  async function send(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    let current = pending;
    try {
      if (!current) {
        current = {
          key: crypto.randomUUID(),
          input: { productId, type, quantity, note: note.trim() },
        };
        localStorage.setItem(storageKey, JSON.stringify(current));
        setPending(current);
      }
      const result = await api<MovementResult>("/movements", {
        method: "POST",
        headers: { "Idempotency-Key": current.key },
        body: JSON.stringify(current.input),
      });
      setMessage(
        `Movimiento confirmado. Existencia: ${result.stockAfter}. Solicitud: ${result.requestId}`,
      );
      clear();
      setNote("");
    } catch (e) {
      setError(errorText(e));
      if (
        e instanceof ApiError &&
        e.body &&
        (e.body as MovementResult).outcome === "rejected"
      ) {
        setError(
          `${e.message} Solicitud: ${(e.body as MovementResult).requestId}`,
        );
        clear();
      } else if (e instanceof ApiError && e.status === 400) {
        clear();
      }
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        httpStatus: number;
        response: MovementResult;
      }>(`/operations/${pending.key}`);
      if (result.response.outcome === "confirmed")
        setMessage(
          `Operación ya confirmada. Existencia resultante: ${result.response.stockAfter}. Solicitud: ${pending.key}`,
        );
      else
        setError(
          result.response.error?.message || "La operación fue rechazada.",
        );
      clear();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">OPERACIONES</p>
          <h1>Entradas y salidas</h1>
          <p className="muted">
            Cada operación conserva su identificador hasta conocer el resultado.
          </p>
        </div>
      </div>
      <Panel title="Registrar movimiento">
        {pending && (
          <div className="notice">
            <strong>Solicitud pendiente de confirmar</strong>
            <p>
              {pending.input.type === "IN" ? "Entrada" : "Salida"} de{" "}
              {pending.input.quantity} unidades
            </p>
            <code>{pending.key}</code>
            <p>Reintentar utiliza el mismo identificador y los mismos datos.</p>
          </div>
        )}
        <form onSubmit={send}>
          <fieldset disabled={busy || !!pending} className="form-grid">
            <label>
              Buscar producto
              <input
                value={q}
                maxLength={80}
                placeholder="Nombre o código"
                onChange={(e) => {
                  setQ(e.target.value);
                  setProductId("");
                }}
              />
            </label>
            <label>
              Producto
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
              >
                <option value="">Selecciona un producto</option>
                {page.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name} · {p.stock} disponibles
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo
              <select
                value={type}
                onChange={(e) => setType(e.target.value as "IN" | "OUT")}
              >
                <option value="IN">Entrada</option>
                <option value="OUT">Salida</option>
              </select>
            </label>
            <label>
              Cantidad
              <input
                type="number"
                required
                min="1"
                max="1000000000"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </label>
            <label className="span-all">
              Motivo del movimiento
              <textarea
                rows={2}
                required
                minLength={1}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </fieldset>
          <Status error={page.error || error} loading={page.loading} />
          <More
            cursor={page.cursor}
            loading={page.loading}
            onClick={() => void page.more()}
          />
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          <div className="button-row">
            <button type="submit" disabled={busy}>
              {busy
                ? "Procesando…"
                : pending
                  ? "Reintentar la misma operación"
                  : "Registrar movimiento"}
            </button>
            {pending && (
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => void check()}
              >
                Consultar resultado
              </button>
            )}
          </div>
        </form>
      </Panel>
      <MovementHistory revision={revision} />
    </>
  );
}
