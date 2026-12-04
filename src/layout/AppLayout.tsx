import { NavLink, Outlet } from "react-router-dom";
import { usePos } from "@/context/PosContext";
import styles from "./AppLayout.module.css";

const nav = [
  { to: "/dashboard", label: "Panel", icon: "◇" },
  { to: "/pos", label: "Punto de venta", icon: "◆" },
  { to: "/catalogo", label: "Inventario", icon: "○" },
  { to: "/pedidos", label: "Pedidos", icon: "▷" },
  { to: "/clientes", label: "Clientes", icon: "◎" },
  { to: "/ventas", label: "Ventas", icon: "▤" },
  { to: "/comisiones", label: "Comisiones", icon: "％" },
  { to: "/garantias", label: "Garantías", icon: "↺" },
  { to: "/danos", label: "Daños", icon: "✕" },
  { to: "/salidas", label: "Salidas", icon: "⇢" },
  { to: "/reportes", label: "Reportes", icon: "◈" },
  { to: "/ajustes", label: "Ajustes", icon: "⚙" },
];

export function AppLayout() {
  const { inventorySource, inventoryError } = usePos();
  const waking = inventorySource === "loading";
  const pillLabel = waking
    ? "Despertando…"
    : inventorySource === "mongo"
      ? "MongoDB conectado"
      : "Modo local";

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden />
          <div>
            <div className={styles.brandTitle}>Joyería App</div>
            <div className={styles.brandSub}>García · POS</div>
          </div>
        </div>
        <nav className={styles.nav} aria-label="Principal">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ""}`
              }
            >
              <span className={styles.navIcon}>{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className={styles.sidebarFoot}>
          <span className={styles.pill}>{pillLabel}</span>
          {waking && (
            <p className={styles.wakeNote}>
              {inventoryError ??
                "Si nadie la usó en un rato, el servidor tarda un minuto en responder."}
            </p>
          )}
        </div>
      </aside>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
