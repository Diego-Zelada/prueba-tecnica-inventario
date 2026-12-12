import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { More, Panel, Status, usePage } from "./components";
import type { Profile } from "./types";
type User = Profile & { id: string };
function UserRow({ user, onSave }: { user: User; onSave: () => void }) {
  const [role, setRole] = useState(user.role);
  const [active, setActive] = useState(user.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api(`/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role, active }),
      });
      onSave();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <td>
        <strong>{user.displayName}</strong>
        <small>{user.email}</small>
        {error && (
          <small role="alert" className="warning-text">
            {error}
          </small>
        )}
      </td>
      <td>
        <select
          aria-label={`Rol de ${user.displayName}`}
          value={role}
          onChange={(e) => setRole(e.target.value as Profile["role"])}
        >
          <option value="admin">Administrador</option>
          <option value="operator">Operador</option>
        </select>
      </td>
      <td>
        <label className="check">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          Acceso activo
        </label>
      </td>
      <td>
        <button
          className="small secondary"
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </td>
    </tr>
  );
}
export default function Users() {
  const [revision, setRevision] = useState(0);
  const page = usePage<User>("/users", revision);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Profile["role"]>("operator");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api<{ message: string }>("/users", {
        method: "POST",
        body: JSON.stringify({ email, displayName: name, role }),
      });
      setMessage(r.message);
      setEmail("");
      setName("");
      setRevision((v) => v + 1);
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
          <p className="eyebrow">ADMINISTRACIÓN</p>
          <h1>Usuarios y permisos</h1>
          <p className="muted">
            Controla el acceso de administradores y operadores.
          </p>
        </div>
      </div>
      <Panel title="Registrar usuario">
        <form className="form-grid" onSubmit={create}>
          <label>
            Nombre
            <input
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Correo
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Rol
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Profile["role"])}
            >
              <option value="operator">Operador</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <div className="span-all">
            <button disabled={busy}>
              {busy ? "Registrando…" : "Registrar usuario"}
            </button>
          </div>
        </form>
        <Status error={error} />
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <p className="hint">
          El usuario configura su contraseña desde la pantalla de acceso.
          Suspender el acceso bloquea todas las rutas de la API.
        </p>
      </Panel>
      <Panel title="Usuarios registrados">
        <Status error={page.error} loading={page.loading} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Acceso</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((u) => (
                <UserRow
                  key={`${u.id}:${u.role}:${u.active}`}
                  user={u}
                  onSave={() => setRevision((v) => v + 1)}
                />
              ))}
            </tbody>
          </table>
        </div>
        <More
          cursor={page.cursor}
          loading={page.loading}
          onClick={() => void page.more()}
        />
      </Panel>
    </>
  );
}
