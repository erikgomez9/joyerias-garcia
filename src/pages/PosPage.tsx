import { Link } from "react-router-dom";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { PosCheckoutReview } from "@/components/PosCheckoutReview";
import { PosDiscountDialog } from "@/components/PosDiscountDialog";
import { ProductThumb } from "@/components/ProductThumb";
import { SaleReceipt } from "@/components/SaleReceipt";
import { usePos } from "@/context/PosContext";
import { formatMoney } from "@/lib/format";
import {
  cartHasDiscount,
  cartTotal,
  lineUnitPrice,
  priceTierForCart,
  priceTierHint,
  priceTierLabel,
} from "@/lib/salePricing";
import { StockBadge } from "@/components/StockBadge";
import {
  isProductSellableAtPos,
  posProductBlockReason,
} from "@/lib/productAvailability";
import { isOutOfStock } from "@/lib/stockDisplay";
import { productDisplayName } from "@/lib/productSize";
import { findProductInIndex, indexProductsByScan } from "@/lib/posScan";
import {
  paymentMixTotal,
  validatePaymentMix,
} from "@/lib/paymentMix";
import type { PaymentMix, Product, SaleRecord, SalePaymentMethod } from "@/types";
import ui from "@/components/ui.module.css";
import styles from "./Pages.module.css";

const CATALOG_CAP = 40;

const PosCatalogList = memo(function PosCatalogList({
  items,
  hiddenCount,
  onAdd,
}: {
  items: Product[];
  hiddenCount: number;
  onAdd: (product: Product) => void;
}) {
  return (
    <>
      <ul className={styles.posPickList}>
        {items.map((product) => (
          <li
            key={product.id}
            className={`${styles.posPickItem} ${isOutOfStock(product) ? styles.posPickItemOut : ""}`}
          >
            <ProductThumb src={product.image} alt={product.name} />
            <div className={styles.posPickInfo}>
              <div className={styles.posPickName}>
                {productDisplayName(product)}
              </div>
              <div className={styles.posPickMeta}>
                {product.sku} ·{" "}
                <StockBadge stock={product.stock} status={product.status} />
              </div>
            </div>
            <button
              type="button"
              className={ui.btn}
              disabled={!isProductSellableAtPos(product)}
              onClick={() => onAdd(product)}
            >
              Agregar
            </button>
          </li>
        ))}
      </ul>
      {items.length === 0 && (
        <p className={ui.pageDesc}>No hay piezas que coincidan.</p>
      )}
      {hiddenCount > 0 && (
        <p className={styles.posScanHint}>
          Hay {hiddenCount} más. Escribe nombre o código para verlas, así el
          listado no satura la pantalla.
        </p>
      )}
    </>
  );
});

export function PosPage() {
  const {
    products,
    cart,
    addToCart,
    setQty,
    removeLine,
    clearCart,
    ticketDiscountPercent,
    setTicketDiscountPercent,
    setLineCustomPrice,
    checkout,
    refreshProductsQuiet,
    sellers,
  } = usePos();

  const activeSellers = useMemo(
    () => sellers.filter((s) => s.active),
    [sellers]
  );

  useEffect(() => {
    void refreshProductsQuiet();
  }, [refreshProductsQuiet]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [lastSale, setLastSale] = useState<SaleRecord | null>(null);
  const [scanMsg, setScanMsg] = useState("");
  const [showCatalog, setShowCatalog] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => {
    const s = new Set(products.map((p) => p.category));
    return Array.from(s).sort();
  }, [products]);

  const scanIndex = useMemo(() => indexProductsByScan(products), [products]);

  const catalogView = useMemo(() => {
    const term = q.trim().toLowerCase();
    const filtered = products.filter((p) => {
      const okCat = !cat || p.category === cat;
      if (!term) return okCat;
      const hay =
        p.name.toLowerCase().includes(term) ||
        p.sku.toLowerCase().includes(term) ||
        p.barcode?.toLowerCase().includes(term) ||
        (p.size?.toLowerCase().includes(term) ?? false);
      return okCat && hay;
    });
    return {
      items: filtered.slice(0, CATALOG_CAP),
      hiddenCount: Math.max(0, filtered.length - CATALOG_CAP),
    };
  }, [products, q, cat]);

  const priceTier = useMemo(() => priceTierForCart(cart), [cart]);
  const total = useMemo(
    () => cartTotal(cart, ticketDiscountPercent),
    [cart, ticketDiscountPercent]
  );
  const discounted = cartHasDiscount(cart, ticketDiscountPercent);
  const tierHint = useMemo(() => {
    const piece = cart.some((line) => line.customPrice != null);
    if (piece && ticketDiscountPercent > 0) {
      return `Descuento: piezas con precio especial y ${ticketDiscountPercent}% en el ticket.`;
    }
    if (ticketDiscountPercent > 0) {
      return `Descuento del ${ticketDiscountPercent}% sobre el ticket.`;
    }
    if (piece) return "Descuento: hay piezas con precio especial.";
    return priceTierHint(cart, priceTier);
  }, [cart, priceTier, ticketDiscountPercent]);

  const productsById = useMemo(() => {
    return new Map(products.map((p) => [p.id, p]));
  }, [products]);

  const resolveProduct = useCallback(
    (p: Product) => productsById.get(p.id) ?? p,
    [productsById]
  );

  const addProductDirect = useCallback(
    (product: Product, qty = 1) => {
      const fresh = productsById.get(product.id) ?? product;
      const block = posProductBlockReason(fresh);
      if (block) {
        setScanMsg(block);
        return;
      }
      addToCart(fresh, qty);
      setScanMsg(`Agregado: ${fresh.name} (${qty})`);
      searchRef.current?.focus();
    },
    [addToCart, productsById]
  );

  function tryScan(code: string) {
    const hit = findProductInIndex(scanIndex, code);
    if (!hit) {
      setScanMsg("Código no encontrado.");
      return;
    }
    addProductDirect(hit);
    setQ("");
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    tryScan(term);
  }

  return (
    <div className={styles.posPage}>
      <header className={styles.posPageHeader}>
        <h1 className={ui.pageTitle}>Punto de venta</h1>
        <p className={`${ui.pageDesc} ${styles.posPageDesc}`}>
          Escanea o elige en el listado: cada pieza entra directo al ticket.
          Revisa fotos al cobrar. Mayoreo si el ticket en menudeo llega a $500+.
        </p>
      </header>

      <div className={styles.posLayout}>
        <section className={styles.posScanSection}>
          <div className={styles.posToolbar}>
            <input
              ref={searchRef}
              className={ui.input}
              placeholder="Escanea o escribe SKU / código de barras…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (scanMsg) setScanMsg("");
              }}
              onKeyDown={onSearchKeyDown}
              aria-label="Buscar o escanear productos"
              autoFocus
            />
          </div>
          {scanMsg && (
            <p
              className={styles.posScanMsg}
              style={{
                color: scanMsg.startsWith("Agregado")
                  ? "var(--gold)"
                  : "var(--danger)",
              }}
            >
              {scanMsg}
            </p>
          )}
          <button
            type="button"
            className={`${ui.btn} ${ui.btnGhost} ${styles.posCatalogBtn}`}
            onClick={() => setShowCatalog((v) => !v)}
          >
            {showCatalog ? "Ocultar listado" : "Buscar en listado (sin escáner)"}
          </button>

          {showCatalog && (
            <>
              <div className={styles.chips} style={{ marginTop: "0.75rem" }}>
                <button
                  type="button"
                  className={`${styles.chip} ${!cat ? styles.chipActive : ""}`}
                  onClick={() => setCat(null)}
                >
                  Todas
                </button>
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`${styles.chip} ${cat === c ? styles.chipActive : ""}`}
                    onClick={() => setCat(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <PosCatalogList
                items={catalogView.items}
                hiddenCount={catalogView.hiddenCount}
                onAdd={addProductDirect}
              />
            </>
          )}

          {!showCatalog && (
            <p className={styles.posScanHint}>
              Enfoca el cursor en el campo de arriba y escanea. Si no hay
              lector, abre el listado.
            </p>
          )}
        </section>

        <aside className={styles.cartSticky}>
          <div className={styles.cartBox}>
            <h2 className={styles.cartTitle}>Ticket</h2>
            <div className={styles.cartLines}>
              {cart.length === 0 && (
                <p className={styles.cartEmpty}>
                  Escanea una etiqueta para agregar piezas.
                </p>
              )}
              {cart.map((line) => (
                <div key={line.product.id} className={styles.cartLine}>
                  <div>
                    <div className={styles.cartLineName}>
                      {productDisplayName(line.product)}
                    </div>
                    <div className={styles.cartLineMeta}>
                      {line.product.sku} ·{" "}
                      {formatMoney(lineUnitPrice(line, cart))} c/u
                      (
                      {line.customPrice != null
                        ? "Descuento"
                        : priceTier === "mayoreo"
                          ? "Mayoreo"
                          : "Menudeo"}
                      )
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
                      onClick={() =>
                        addToCart(resolveProduct(line.product), 1)
                      }
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.btnDanger}`}
                      style={{ padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                      onClick={() => removeLine(line.product.id)}
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className={styles.cartHint}>{tierHint}</p>
            <button
              type="button"
              className={`${ui.btn} ${styles.discountBtn} ${
                discounted ? styles.discountBtnActive : ""
              }`}
              disabled={cart.length === 0}
              onClick={() => setDiscountOpen(true)}
            >
              Descuento
            </button>
            <div className={styles.cartTotal}>
              <span className={styles.cartTotalLabel}>
                Total (
                {discounted
                  ? ticketDiscountPercent > 0
                    ? `Con descuento ${ticketDiscountPercent}%`
                    : "Con descuento"
                  : priceTierLabel(priceTier)}
                )
              </span>
              <span className={styles.cartTotalValue}>{formatMoney(total)}</span>
            </div>
            <div className={styles.cartActions}>
              <div className={styles.cartActionsRow}>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnGhost} ${styles.cartActionBtn}`}
                  disabled={cart.length === 0 || checkingOut}
                  onClick={() => clearCart()}
                >
                  Vaciar
                </button>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnPrimary} ${styles.cartActionBtn} ${styles.cartActionPrimary}`}
                  disabled={cart.length === 0 || checkingOut}
                  onClick={() => {
                    setCheckoutError("");
                    setReviewOpen(true);
                  }}
                >
                  Cobrar
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {discountOpen && (
        <PosDiscountDialog
          lines={cart}
          ticketPercent={ticketDiscountPercent}
          onClose={() => setDiscountOpen(false)}
          onSetPiece={setLineCustomPrice}
          onSetTicket={setTicketDiscountPercent}
          onClear={() => {
            setTicketDiscountPercent(0);
            for (const line of cart) setLineCustomPrice(line.product.id, null);
          }}
        />
      )}

      {reviewOpen && (
        <PosCheckoutReview
          lines={cart}
          ticketPercent={ticketDiscountPercent}
          onBack={() => setReviewOpen(false)}
          onContinue={() => {
            setReviewOpen(false);
            setPayOpen(true);
          }}
        />
      )}

      {payOpen && (
        <PaymentModal
          total={total}
          busy={checkingOut}
          error={checkoutError}
          sellers={activeSellers}
          onClose={() => !checkingOut && setPayOpen(false)}
          onConfirm={async (sellerName, method, paymentMix) => {
            setCheckingOut(true);
            setCheckoutError("");
            try {
              const sale = await checkout(method, paymentMix, sellerName);
              setPayOpen(false);
              setLastSale(sale);
            } catch (err) {
              setCheckoutError(
                err instanceof Error ? err.message : "No se pudo cobrar."
              );
            } finally {
              setCheckingOut(false);
            }
          }}
        />
      )}

      {lastSale && (
        <SaleReceipt sale={lastSale} onClose={() => setLastSale(null)} />
      )}
    </div>
  );
}

const LAST_SELLER_KEY = "jg-last-seller";

function PaymentModal({
  total,
  busy,
  error,
  sellers,
  onClose,
  onConfirm,
}: {
  total: number;
  busy: boolean;
  error: string;
  sellers: { id: string; name: string }[];
  onClose: () => void;
  onConfirm: (
    sellerName: string,
    m: SalePaymentMethod,
    mix?: PaymentMix
  ) => void | Promise<void>;
}) {
  const [selectedSeller, setSelectedSeller] = useState(() => {
    const last = sessionStorage.getItem(LAST_SELLER_KEY) ?? "";
    if (last && sellers.some((s) => s.name === last)) return last;
    return sellers.length === 1 ? sellers[0]!.name : "";
  });
  const [sellerError, setSellerError] = useState("");

  function pickSeller(name: string) {
    setSelectedSeller(name);
    sessionStorage.setItem(LAST_SELLER_KEY, name);
    setSellerError("");
  }

  function requireSeller(): string | null {
    if (sellers.length === 0) return "";
    if (!selectedSeller.trim()) {
      setSellerError("Toca el nombre de quien hizo la venta.");
      return null;
    }
    return selectedSeller.trim();
  }

  function pay(m: SalePaymentMethod, mix?: PaymentMix) {
    const seller = requireSeller();
    if (seller === null) return;
    void onConfirm(seller, m, mix);
  }
  const simpleMethods: SalePaymentMethod[] = [
    "efectivo",
    "tarjeta",
    "transferencia",
  ];
  const [mixOpen, setMixOpen] = useState(false);
  const [mixEfectivo, setMixEfectivo] = useState("");
  const [mixTarjeta, setMixTarjeta] = useState("");
  const [mixTransferencia, setMixTransferencia] = useState("");
  const [mixError, setMixError] = useState("");

  function parseAmount(raw: string): number {
    const n = parseFloat(raw.trim().replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }

  function currentMix(): PaymentMix {
    return {
      efectivo: parseAmount(mixEfectivo),
      tarjeta: parseAmount(mixTarjeta),
      transferencia: parseAmount(mixTransferencia),
    };
  }

  function submitMix() {
    const mix = currentMix();
    const err = validatePaymentMix(mix, total);
    if (err) {
      setMixError(err);
      return;
    }
    setMixError("");
    pay("mixto", mix);
  }

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal
      aria-labelledby="pay-title"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className={styles.modal}>
        <h3 id="pay-title">
          {mixOpen ? "Pago mixto" : "Forma de pago"}
        </h3>
        <p className={ui.pageDesc} style={{ marginBottom: "1rem" }}>
          Total a cobrar: <strong>{formatMoney(total)}</strong>
        </p>

        {sellers.length > 0 ? (
          <div style={{ marginBottom: "1rem" }}>
            <div
              className={styles.catalogFiltersLabel}
              style={{ marginBottom: "0.45rem" }}
            >
              ¿Quién hizo la venta?
            </div>
            <div className={styles.paySellerChips}>
              {sellers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`${styles.paySellerChip} ${
                    selectedSeller === s.name ? styles.paySellerChipActive : ""
                  }`}
                  disabled={busy}
                  onClick={() => pickSeller(s.name)}
                >
                  {s.name}
                </button>
              ))}
            </div>
            {sellerError ? (
              <p style={{ color: "var(--danger)", fontSize: "0.85rem", margin: "0.35rem 0 0" }}>
                {sellerError}
              </p>
            ) : null}
          </div>
        ) : (
          <p
            style={{
              margin: "0 0 1rem",
              fontSize: "0.85rem",
              color: "var(--text-muted)",
            }}
          >
            Agrega vendedoras en{" "}
            <Link to="/ajustes" onClick={onClose}>
              Ajustes
            </Link>{" "}
            para comisiones del 1%.
          </p>
        )}

        {error && (
          <p style={{ color: "var(--danger)", fontSize: "0.9rem" }}>{error}</p>
        )}

        {!mixOpen ? (
          <>
            <div
              style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
            >
              {simpleMethods.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={ui.btn}
                  disabled={busy}
                  onClick={() => pay(m)}
                >
                  {busy ? "Procesando…" : m.charAt(0).toUpperCase() + m.slice(1)}
                </button>
              ))}
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => {
                  setMixError("");
                  setMixOpen(true);
                }}
              >
                Mixto (efectivo + tarjeta…)
              </button>
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                disabled={busy}
                onClick={onClose}
              >
                Cancelar
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.payMixHint}>
              Reparte el total entre al menos dos formas. La suma debe coincidir
              con el total.
            </p>
            <div className={styles.payMixFields}>
              <label className={styles.payMixField}>
                <span>Efectivo</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={ui.input}
                  value={mixEfectivo}
                  onChange={(e) => setMixEfectivo(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label className={styles.payMixField}>
                <span>Tarjeta</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={ui.input}
                  value={mixTarjeta}
                  onChange={(e) => setMixTarjeta(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label className={styles.payMixField}>
                <span>Transferencia</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={ui.input}
                  value={mixTransferencia}
                  onChange={(e) => setMixTransferencia(e.target.value)}
                  disabled={busy}
                />
              </label>
            </div>
            <p className={styles.payMixSum}>
              Suma:{" "}
              <strong>{formatMoney(paymentMixTotal(currentMix()))}</strong>
              {" · "}
              Falta:{" "}
              <strong>
                {formatMoney(Math.max(0, total - paymentMixTotal(currentMix())))}
              </strong>
            </p>
            {mixError && (
              <p style={{ color: "var(--danger)", fontSize: "0.85rem" }}>
                {mixError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                disabled={busy}
                onClick={() => setMixOpen(false)}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnPrimary}`}
                disabled={busy}
                onClick={submitMix}
              >
                {busy ? "Procesando…" : "Confirmar mixto"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
