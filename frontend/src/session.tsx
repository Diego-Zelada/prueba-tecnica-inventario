import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { Navigate, Outlet } from "react-router-dom";
import { auth } from "./firebase";
import { api, errorText } from "./api";
import type { Profile } from "./types";
type Session = {
  profile: Profile | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
};
const Context = createContext<Session>({
  profile: null,
  loading: true,
  error: "",
  refresh: async () => {},
});
export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const refresh = async () => {
    const expectedGeneration = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const nextProfile = await api<Profile>("/me");
      if (expectedGeneration === generation.current) setProfile(nextProfile);
    } catch (e) {
      if (expectedGeneration === generation.current) {
        setError(errorText(e));
        setProfile(null);
      }
    } finally {
      if (expectedGeneration === generation.current) setLoading(false);
    }
  };
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        if (user) void refresh();
        else {
          generation.current++;
          setProfile(null);
          setLoading(false);
          setError("");
        }
      }),
    [],
  );
  return (
    <Context.Provider value={{ profile, loading, error, refresh }}>
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
export function Protected({ admin = false }: { admin?: boolean }) {
  const { profile, loading, error, refresh } = useSession();
  if (loading)
    return (
      <main className="loading" role="status">
        Verificando acceso…
      </main>
    );
  if (!profile && auth.currentUser)
    return (
      <main className="login">
        <h1>No se pudo abrir tu sesión</h1>
        <p role="alert">{error}</p>
        <button onClick={() => void refresh()}>Reintentar</button>
        <button className="secondary" onClick={() => void signOut(auth)}>
          Cerrar sesión
        </button>
      </main>
    );
  if (!profile) return <Navigate to="/login" replace />;
  if (admin && profile.role !== "admin")
    return <Navigate to="/products" replace />;
  return <Outlet />;
}
