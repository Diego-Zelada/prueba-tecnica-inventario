import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import type { Page } from "./types";
export function usePage<T>(url: string, revision = 0) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    let live = true;
    setLoading(true);
    setError("");
    setItems([]);
    setCursor(null);
    api<Page<T>>(url)
      .then((p) => {
        if (live) {
          setItems(p.items);
          setCursor(p.nextCursor);
        }
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      generation.current++;
    };
  }, [url, revision]);
  const more = async () => {
    const expectedGeneration = generation.current;
    setLoading(true);
    setError("");
    try {
      const p = await api<Page<T>>(
        `${url}${url.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor || "")}`,
      );
      if (expectedGeneration !== generation.current) return;
      setItems((old) => [...old, ...p.items]);
      setCursor(p.nextCursor);
    } catch (e) {
      if (expectedGeneration === generation.current) setError(errorText(e));
    } finally {
      if (expectedGeneration === generation.current) setLoading(false);
    }
  };
  return { items, cursor, loading, error, more };
}
export function Status({
  error,
  loading,
}: {
  error?: string;
  loading?: boolean;
}) {
  return (
    <>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {loading && (
        <p className="muted" role="status">
          Cargando información…
        </p>
      )}
    </>
  );
}
export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function More({
  cursor,
  loading,
  onClick,
}: {
  cursor: string | null;
  loading: boolean;
  onClick: () => void;
}) {
  return cursor ? (
    <button
      type="button"
      className="secondary more"
      disabled={loading}
      onClick={onClick}
    >
      Cargar más
    </button>
  ) : null;
}
export const money = (cents: number) =>
  new Intl.NumberFormat("es-SV", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
export const date = (value: string) =>
  new Intl.DateTimeFormat("es-SV", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
export function Badge({
  active,
  children,
}: {
  active: boolean;
  children?: ReactNode;
}) {
  return (
    <span className={`badge ${active ? "positive" : "neutral"}`}>
      {children || (active ? "Activo" : "Inactivo")}
    </span>
  );
}
