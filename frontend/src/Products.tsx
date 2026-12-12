import { useState, type FormEvent } from "react";
import { api, errorText, query } from "./api";
import { Badge, More, Panel, Status, money, usePage } from "./components";
import { useSession } from "./session";
import type { Product } from "./types";
const empty = {
  code: "",
  name: "",
  description: "",
  category: "",
  priceCents: 0,
  minStock: 0,
  active: true,
};
export default function Products() {
  const { profile } = useSession();
  const isAdmin = profile?.role === "admin";
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Product | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [price, setPrice] = useState("0.00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const page = usePage<Product>(
    `/products?${query({ q, category, status })}`,
    revision,
  );
  function edit(p?: Product) {
    setEditing(p || null);
    setDraft(
      p
        ? {
            code: p.code,
            name: p.name,
            description: p.description,
            category: p.category,
            priceCents: p.priceCents,
            minStock: p.minStock,
            active: p.active,
          }
        : empty,
    );
    setPrice(p ? (p.priceCents / 100).toFixed(2) : "0.00");
    setError("");
    setMessage("");
    setOpen(true);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const cents = Math.round(Number(price) * 100);
      if (!Number.isSafeInteger(cents) || cents < 0)
        throw new Error("Revisa el precio.");
      const body = { ...draft, priceCents: cents };
      const payload = editing
        ? (({ code: _code, ...rest }) => rest)(body)
        : body;
      await api(editing ? `/products/${editing.id}` : "/products", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setOpen(false);
      setRevision((r) => r + 1);
      setMessage(
        editing
          ? "Producto actualizado."
          : "Producto creado con existencia cero. Registra una entrada para abastecerlo.",
      );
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
          <p className="eyebrow">CATÁLOGO</p>
          <h1>Productos</h1>
          <p className="muted">
            Consulta existencias y mantén la información del catálogo.
          </p>
        </div>
        {isAdmin && <button onClick={() => edit()}>Registrar producto</button>}
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <Panel title="Catálogo de productos">
        <div className="filters">
          <label>
            Buscar por nombre o código
            <input
              type="search"
              placeholder="Prefijo de nombre, palabra o código"
              value={q}
              maxLength={80}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Categoría exacta
            <input
              value={category}
              maxLength={60}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Todas las categorías"
            />
          </label>
          <label>
            Estado
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
        </div>
        <Status error={page.error} loading={page.loading} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Existencia</th>
                <th>Mínimo</th>
                <th>Precio</th>
                <th>Estado</th>
                {isAdmin && <th>Acciones</th>}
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
                  <td>
                    <strong className={p.isLowStock ? "warning-text" : ""}>
                      {p.stock}
                    </strong>
                    {p.isLowStock && (
                      <small className="warning-text">Bajo el mínimo</small>
                    )}
                  </td>
                  <td>{p.minStock}</td>
                  <td>{money(p.priceCents)}</td>
                  <td>
                    <Badge active={p.active} />
                  </td>
                  {isAdmin && (
                    <td>
                      <button
                        className="small secondary"
                        onClick={() => edit(p)}
                      >
                        Editar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!page.loading && !page.error && !page.items.length && (
          <p className="empty">
            No hay productos que coincidan con estos filtros.
          </p>
        )}
        <More
          cursor={page.cursor}
          loading={page.loading}
          onClick={() => void page.more()}
        />
      </Panel>
      {open && (
        <section className="panel editor" aria-labelledby="product-form-title">
          <div className="section-head">
            <h2 id="product-form-title">
              {editing ? "Editar producto" : "Registrar producto"}
            </h2>
            <button className="secondary small" onClick={() => setOpen(false)}>
              Cerrar
            </button>
          </div>
          <form className="form-grid" onSubmit={submit}>
            <label>
              Código único
              <input
                required
                minLength={2}
                maxLength={40}
                pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,39}"
                value={draft.code}
                disabled={!!editing}
                onChange={(e) =>
                  setDraft({ ...draft, code: e.target.value.toUpperCase() })
                }
              />
              <small>
                Permanece reservado incluso al desactivar el producto.
              </small>
            </label>
            <label>
              Nombre
              <input
                required
                minLength={2}
                maxLength={120}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Categoría
              <input
                required
                maxLength={60}
                value={draft.category}
                onChange={(e) =>
                  setDraft({ ...draft, category: e.target.value })
                }
              />
            </label>
            <label>
              Precio en USD
              <input
                type="number"
                required
                min="0"
                max="1000000"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label>
              Existencia mínima
              <input
                type="number"
                required
                min="0"
                max="1000000000"
                step="1"
                value={draft.minStock}
                onChange={(e) =>
                  setDraft({ ...draft, minStock: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Estado
              <select
                value={draft.active ? "active" : "inactive"}
                onChange={(e) =>
                  setDraft({ ...draft, active: e.target.value === "active" })
                }
              >
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </select>
            </label>
            <label className="span-all">
              Descripción
              <textarea
                maxLength={2000}
                rows={3}
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </label>
            <Status error={error} />
            <div className="span-all">
              <button disabled={busy}>
                {busy ? "Guardando…" : "Guardar producto"}
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
