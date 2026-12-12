import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from "firebase/auth";
import { auth, configured } from "./firebase";
import { useSession } from "./session";
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { profile } = useSession();
  if (profile) return <Navigate to="/" replace />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setError(
        "No se pudo iniciar sesión. Revisa tus credenciales y conexión.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (!email) {
      setError("Escribe tu correo para configurar o recuperar la contraseña.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await sendPasswordResetEmail(auth, email);
      setMessage(
        "Si el correo tiene una cuenta, recibirás instrucciones para configurar la contraseña.",
      );
    } catch {
      setError(
        "No fue posible solicitar el correo. Revisa la dirección y vuelve a intentar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-wrap">
      <section className="login">
        <div className="brandmark">I</div>
        <p className="eyebrow">SISTEMA DE INVENTARIO</p>
        <h1>Acceso al inventario</h1>
        <p className="muted">
          Accede para consultar productos y registrar entradas y salidas.
        </p>
        {!configured ? (
          <p className="notice error">
            La aplicación todavía requiere la configuración de Firebase antes de
            permitir el acceso.
          </p>
        ) : (
          <form onSubmit={submit}>
            <label>
              Correo electrónico
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Contraseña
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button disabled={busy} type="submit">
              {busy ? "Conectando…" : "Iniciar sesión"}
            </button>
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => void reset()}
            >
              Configurar o recuperar contraseña
            </button>
          </form>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        <p className="login-foot">Acceso autorizado por tu administrador</p>
      </section>
    </main>
  );
}
