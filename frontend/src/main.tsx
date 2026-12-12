import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Outlet,
  Navigate,
} from "react-router-dom";
import { signOut } from "firebase/auth";
import { auth } from "./firebase";
import { SessionProvider, Protected, useSession } from "./session";
import Login from "./Login";
import Products from "./Products";
import Movements from "./Movements";
import Reports, { Summary } from "./Reports";
import Users from "./Users";
import "./styles.css";
function Layout() {
  const { profile } = useSession();
  const [menu, setMenu] = useState(false);
  return (
    <div className="app-shell">
      <aside className={menu ? "sidebar expanded" : "sidebar"}>
        <NavLink className="brand" to="/">
          <span className="brandmark">I</span> Inventario
        </NavLink>
        <button
          className="menu-toggle"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
        >
          Menú
        </button>
        <nav aria-label="Navegación principal" onClick={() => setMenu(false)}>
          {profile?.role === "admin" && (
            <NavLink to="/dashboard">Resumen</NavLink>
          )}
          <NavLink to="/products">Productos</NavLink>
          <NavLink to="/movements">Movimientos</NavLink>
          {profile?.role === "admin" && (
            <>
              <NavLink to="/reports">Reportes</NavLink>
              <NavLink to="/users">Usuarios y permisos</NavLink>
            </>
          )}
        </nav>
        <div className="profile">
          <strong>{profile?.displayName}</strong>
          <small>
            {profile?.role === "admin" ? "Administrador" : "Operador"}
          </small>
          <button className="logout" onClick={() => void signOut(auth)}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <span>CONTROL DE EXISTENCIAS</span>
          <span>
            {new Intl.DateTimeFormat("es-SV", { dateStyle: "long" }).format(
              new Date(),
            )}
          </span>
        </header>
        <Outlet />
        <footer>Inventario · Productos y movimientos</footer>
      </main>
    </div>
  );
}
function Home() {
  const { profile } = useSession();
  return (
    <Navigate
      to={profile?.role === "admin" ? "/dashboard" : "/products"}
      replace
    />
  );
}
function Dashboard() {
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">VISTA GENERAL</p>
          <h1>Resumen del inventario</h1>
          <p className="muted">
            Consulta el estado del catálogo y abre una operación.
          </p>
        </div>
        <NavLink className="button" to="/movements">
          Registrar movimiento
        </NavLink>
      </div>
      <Summary />
      <section className="panel">
        <h2>Acciones del inventario</h2>
        <div className="quick-links">
          <NavLink to="/products">
            <strong>Productos</strong>
            <span>Registrar y actualizar el catálogo</span>
          </NavLink>
          <NavLink to="/movements">
            <strong>Movimientos</strong>
            <span>Registrar entradas y salidas</span>
          </NavLink>
          <NavLink to="/reports">
            <strong>Reportes</strong>
            <span>Consultar existencias y exportar</span>
          </NavLink>
        </div>
      </section>
    </>
  );
}
function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protected />}>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="products" element={<Products />} />
              <Route path="movements" element={<Movements />} />
              <Route element={<Protected admin />}>
                <Route path="dashboard" element={<Dashboard />} />
                <Route path="reports" element={<Reports />} />
                <Route path="users" element={<Users />} />
              </Route>
              <Route
                path="*"
                element={
                  <section className="panel">
                    <h1>Página no encontrada</h1>
                    <NavLink to="/">Volver al inicio</NavLink>
                  </section>
                }
              />
            </Route>
          </Route>
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
