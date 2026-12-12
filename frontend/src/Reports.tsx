import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { More, Panel, Status, money, usePage } from "./components";
import { MovementHistory } from "./Movements";
import type { Product } from "./types";
export function Summary() {
  const [data, setData] = useState<{
    total: number;
    active: number;
    low: number;
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<{ total: number; active: number; low: number }>("/reports/summary")
      .then((v) => {
        if (live) setData(v);
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <Status error={error} loading={!data && !error} />
      <div className="stats">
        <div>
          <span>Productos registrados</span>
          <strong>{data?.total ?? "—"}</strong>
        </div>
        <div>
          <span>Productos activos</span>
          <strong>{data?.active ?? "—"}</strong>
        </div>
        <div>
          <span>Bajo el mínimo</span>
          <strong className="warning-text">{data?.low ?? "—"}</strong>
        </div>
      </div>
    </>
  );
}
export default function Reports() {
  const [low, setLow] = useState(false);
  const page = usePage<Product>(`/reports/stock?status=active&lowOnly=${low}`);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">CONTROL</p>
          <h1>Reportes</h1>
          <p className="muted">
            Existencias actuales e historial de entradas y salidas.
          </p>
        </div>
      </div>
      <Summary />
      <Panel
        title="Existencias actuales"
        action={
          <label className="check">
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => setLow(e.target.checked)}
            />
            Solo bajo el mínimo
          </label>
        }
      >
        <Status error={page.error} loading={page.loading} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Existencia</th>
                <th>Mínimo</th>
                <th>Precio unitario</th>
                <th>Estado de existencias</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    <small>{p.code}</small>
                  </td>
                  <td>{p.category}</td>
                  <td className={p.isLowStock ? "warning-text" : ""}>
                    {p.stock}
                  </td>
                  <td>{p.minStock}</td>
                  <td>{money(p.priceCents)}</td>
                  <td>{p.isLowStock ? "Bajo el mínimo" : "En nivel"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!page.loading && !page.error && !page.items.length && (
          <p className="empty">No hay productos para este reporte.</p>
        )}
        <More
          cursor={page.cursor}
          loading={page.loading}
          onClick={() => void page.more()}
        />
      </Panel>
      <MovementHistory report />
    </>
  );
}
