import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { usePos } from "@/context/PosContext";
import { branchOutboundsApi } from "@/lib/api";
import { downloadBranchOutboundsCsv } from "@/lib/exportBranchOutbounds";
import { formatDate, formatMoney } from "@/lib/format";
import { findProductByScan } from "@/lib/posScan";
import { posProductBlockReason } from "@/lib/productAvailability";
import { productDisplayName } from "@/lib/productSize";
import {
  SALES_PERIOD_LABELS,
  type SalesPeriod,
} from "@/lib/saleDateFilter";
import type { BranchOutboundRecord, CartLine, Product } from "@/types";
import ui from "@/components/ui.module.css";
import styles from "./Pages.module.css";

const PERIODS: SalesPeriod[] = ["today", "week", "month", "all"];

function outboundFolio(id: string): string {
  return id.slice(-6).toUpperCase();
}

export function BranchOutboundPage() {
  const { products, inventorySource, refreshProductsQuiet } = usePos();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [q, setQ] = useState("");
  const [scanMsg, setScanMsg] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<BranchOutboundRecord[]>([]);
  const [period, setPeriod] = useState<SalesPeriod>("month");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshProductsQuiet();
  }, [refreshProductsQuiet]);

  const loadHistory = useCallback(async () => {
    if (inventorySource !== "mongo") {
      setHistory([]);
      setLoadingHistory(false);
      setHistoryError(
        "Conecta MongoDB para registrar salidas y ver el historial."
      );
      return;
    }
    setLoadingHistory(true);
    setHistoryError("");
    try {
      const rows = await branchOutboundsApi.list(period);
      setHistory(rows);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "No se pudo cargar el historial."
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [inventorySource, period]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  function resolveProduct(p: Product): Product {
    return products.find((x) => x.id === p.id) ?? p;
  }

  function addLine(product: Product, qty = 1) {
    const fresh = resolveProduct(product);
    const block = posProductBlockReason(fresh);
    if (block) {
      setScanMsg(block);
      return;
    }
    setCart((prev) => {
      const i = prev.findIndex((l) => l.product.id === fresh.id);
      if (i === -1) {
        const add = Math.min(qty, fresh.stock);
        if (add <= 0) return prev;
        return [...prev, { product: fresh, qty: add }];
      }
      const next = [...prev];
      const line = next[i]!;
      const nextQty = Math.min(line.qty + qty, fresh.stock);
      next[i] = { product: fresh, qty: nextQty };
      return next;
    });
    setScanMsg(`En lista: ${fresh.name} (+${qty})`);
    searchRef.current?.focus();
  }

  function setQty(productId: string, qty: number) {
    setCart((prev) => {
      const fresh = products.find((p) => p.id === productId);
      if (!fresh) return prev.filter((l) => l.product.id !== productId);
      if (qty <= 0) return prev.filter((l) => l.product.id !== productId);
      const capped = Math.min(qty, fresh.stock);
      return prev.map((l) =>
        l.product.id === productId ? { ...l, product: fresh, qty: capped } : l
      );
    });
  }

  function tryScan(code: string) {
    const hit = findProductByScan(products, code);
    if (!hit) {
      setScanMsg("Código no encontrado.");
      return;
    }
    addLine(hit);
    setQ("");
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    tryScan(term);
  }

  const cartTotals = useMemo(() => {
    let qty = 0;
    let menudeo = 0;
    let mayoreo = 0;
    for (const line of cart) {
      qty += line.qty;
      menudeo += line.product.priceMenudeo * line.qty;
      mayoreo += line.product.priceMayoreo * line.qty;
    }
    return { qty, menudeo, mayoreo };
  }, [cart]);

  async function submitOutbound() {
    if (cart.length === 0) return;
    setSubmitting(true);
    setScanMsg("");
    try {
      await branchOutboundsApi.create({
        items: cart.map((l) => ({
          productId: l.product.id,
          qty: l.qty,
        })),
        notes: notes.trim() || undefined,
      });
      setCart([]);
      setNotes("");
      setScanMsg("Salida registrada. Stock actualizado.");
      await refreshProductsQuiet();
      await loadHistory();
      searchRef.current?.focus();
    } catch (err) {
      setScanMsg(
        err instanceof Error ? err.message : "No se pudo registrar la salida."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelOutbound(id: string) {
    if (
      !confirm(
        "¿Cancelar esta salida? Las piezas volverán al stock de inventario."
      )
    ) {
      return;
    }
    setCancelBusyId(id);
    try {
      await branchOutboundsApi.cancel(id);
      await refreshProductsQuiet();
      await loadHistory();
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo cancelar.");
    } finally {
      setCancelBusyId(null);
    }
  }

  return (
    <div className={styles.salesPage}>
      <header className={styles.salesHeader}>
        <div>
          <h1 className={ui.pageTitle}>Salida de joyería</h1>
          <p className={`${ui.pageDesc} ${styles.salesDesc}`}>
            Envío a otra sucursal u otra tienda: no es venta ni genera
            comisión. Solo descuenta stock y deja historial con valor mayoreo y
            menudeo.
          </p>
        </div>
        <button
          type="button"
          className={`${ui.btn} ${ui.btnGhost} ${styles.salesExportBtn}`}
          disabled={history.length === 0}
          onClick={() => downloadBranchOutboundsCsv(history)}
        >
          Exportar CSV
        </button>
      </header>

      <div className={styles.posLayout}>
        <section className={styles.posScanSection}>
          <div className={ui.card}>
            <label className={styles.catalogFiltersLabel}>
              Escanear o buscar SKU / código de barras
              <input
                ref={searchRef}
                className={ui.input}
                autoComplete="off"
                placeholder="Enfoca aquí y escanea…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onSearchKeyDown}
                disabled={inventorySource !== "mongo" || submitting}
              />
            </label>
            {scanMsg ? (
              <p
                className={styles.catalogFilterHint}
                style={{
                  marginTop: "0.65rem",
                  color:
                    scanMsg.includes("registrada") || scanMsg.includes("lista")
                      ? "var(--gold)"
                      : "var(--danger)",
                }}
              >
                {scanMsg}
              </p>
            ) : null}
            {inventorySource !== "mongo" ? (
              <p
                className={styles.catalogFilterHint}
                style={{ marginTop: "0.5rem" }}
              >
                Activa la API con MongoDB para usar esta pantalla.
              </p>
            ) : null}
          </div>

          <label className={styles.catalogFiltersLabel} style={{ marginTop: "1rem" }}>
            Notas (opcional)
            <input
              className={ui.input}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. caja #12, envío con mensajería…"
              disabled={inventorySource !== "mongo" || submitting}
            />
          </label>
        </section>

        <aside className={styles.cartSticky}>
          <div className={styles.cartBox}>
            <h2 className={styles.cartTitle}>Salida en preparación</h2>
            <div className={styles.cartLines}>
              {cart.length === 0 && (
                <p className={styles.cartEmpty}>
                  Escanea piezas para armar la salida.
                </p>
              )}
              {cart.map((line) => (
                <div key={line.product.id} className={styles.cartLine}>
                  <div>
                    <div className={styles.cartLineName}>
                      {productDisplayName(line.product)}
                    </div>
                    <div className={styles.cartLineMeta}>
                      {line.product.sku} · Men.{" "}
                      {formatMoney(line.product.priceMenudeo)} · May.{" "}
                      {formatMoney(line.product.priceMayoreo)}
                    </div>
                  </div>
                  <div className={styles.qtyRow}>
                    <button
                      type="button"
                      className={styles.qtyBtn}
                      aria-label="Menos"
                      onClick={() => setQty(line.product.id, line.qty - 1)}
                    >
                      −
                    </button>
                    <span className={styles.qtyVal}>{line.qty}</span>
                    <button
                      type="button"
                      className={styles.qtyBtn}
                      aria-label="Más"
                      disabled={line.qty >= line.product.stock}
                      onClick={() => setQty(line.product.id, line.qty + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {cart.length > 0 && (
              <>
                <div className={styles.cartTotal}>
                  <span className={styles.cartTotalLabel}>
                    {cartTotals.qty} pza(s) · Menudeo
                  </span>
                  <span className={styles.cartTotalValue}>
                    {formatMoney(cartTotals.menudeo)}
                  </span>
                </div>
                <div className={styles.cartTotal}>
                  <span className={styles.cartTotalLabel}>Mayoreo</span>
                  <span className={styles.cartTotalValue}>
                    {formatMoney(cartTotals.mayoreo)}
                  </span>
                </div>
              </>
            )}
            <div className={styles.cartActions}>
              <div className={styles.cartActionsRow}>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnGhost} ${styles.cartActionBtn}`}
                  disabled={cart.length === 0 || submitting}
                  onClick={() => setCart([])}
                >
                  Vaciar
                </button>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnPrimary} ${styles.cartActionBtn} ${styles.cartActionPrimary}`}
                  disabled={
                    cart.length === 0 || submitting || inventorySource !== "mongo"
                  }
                  onClick={() => void submitOutbound()}
                >
                  {submitting ? "Guardando…" : "Registrar salida"}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <h2 className={styles.sectionTitle}>Historial de salidas</h2>
      <div className={styles.chips} style={{ marginBottom: "1rem" }}>
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            className={`${styles.chip} ${period === p ? styles.chipActive : ""}`}
            onClick={() => setPeriod(p)}
          >
            {SALES_PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      {loadingHistory ? (
        <p className={styles.catalogFilterHint}>Cargando…</p>
      ) : historyError ? (
        <div className={ui.card}>
          <p style={{ margin: 0, color: "var(--text-muted)" }}>{historyError}</p>
        </div>
      ) : history.length === 0 ? (
        <div className={ui.card}>
          <p style={{ margin: 0, color: "var(--text-muted)" }}>
            No hay salidas en este periodo.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Folio</th>
                <th>Piezas</th>
                <th>Menudeo</th>
                <th>Mayoreo</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <Fragment key={row.id}>
                  <tr
                    className={
                      row.status === "cancelled" ? styles.rowOutOfStock : undefined
                    }
                  >
                    <td>{formatDate(row.at)}</td>
                    <td>
                      <span className={ui.badge}>{outboundFolio(row.id)}</span>
                    </td>
                    <td>{row.totalQty}</td>
                    <td>{formatMoney(row.totalMenudeo)}</td>
                    <td>{formatMoney(row.totalMayoreo)}</td>
                    <td>
                      {row.status === "cancelled"
                        ? "Cancelada"
                        : "Registrada"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`${ui.btn} ${ui.btnGhost}`}
                        style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem" }}
                        onClick={() =>
                          setExpanded((e) => (e === row.id ? null : row.id))
                        }
                      >
                        {expanded === row.id ? "Ocultar" : "Detalle"}
                      </button>
                      {row.status === "completed" ? (
                        <button
                          type="button"
                          className={`${ui.btn} ${ui.btnDanger}`}
                          style={{
                            fontSize: "0.75rem",
                            padding: "0.25rem 0.5rem",
                            marginLeft: "0.35rem",
                          }}
                          disabled={cancelBusyId === row.id}
                          onClick={() => void cancelOutbound(row.id)}
                        >
                          {cancelBusyId === row.id ? "…" : "Cancelar"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {expanded === row.id ? (
                    <tr>
                      <td colSpan={7}>
                        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                          {row.lines.map((line) => (
                            <li key={`${row.id}-${line.sku}`}>
                              {line.name} · SKU {line.sku} · {line.qty} pza(s) ·
                              Men. {formatMoney(line.priceMenudeo)} · May.{" "}
                              {formatMoney(line.priceMayoreo)}
                            </li>
                          ))}
                        </ul>
                        {row.notes ? (
                          <p
                            style={{
                              margin: "0.5rem 0 0",
                              fontSize: "0.85rem",
                              color: "var(--text-muted)",
                            }}
                          >
                            Notas: {row.notes}
                          </p>
                        ) : null}
                        {row.cancelledAt ? (
                          <p
                            style={{
                              margin: "0.35rem 0 0",
                              fontSize: "0.85rem",
                              color: "var(--text-muted)",
                            }}
                          >
                            Cancelada: {formatDate(row.cancelledAt)}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
