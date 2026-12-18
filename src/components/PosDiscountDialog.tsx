import { useState } from "react";
import { formatMoney } from "@/lib/format";
import { cartMerchandise, cartTotal, lineUnitPrice } from "@/lib/salePricing";
import { productDisplayName } from "@/lib/productSize";
import type { CartLine } from "@/types";
import ui from "@/components/ui.module.css";
import styles from "@/pages/Pages.module.css";

const DISCOUNT_PASSWORD = "2027";

type Step = "clave" | "modo" | "pieza" | "ticket";

interface Props {
  lines: CartLine[];
  ticketPercent: number;
  onClose: () => void;
  onSetPiece: (productId: string, price: number) => void;
  onSetTicket: (percent: number) => void;
  onClear: () => void;
}

export function PosDiscountDialog({
  lines,
  ticketPercent,
  onClose,
  onSetPiece,
  onSetTicket,
  onClear,
}: Props) {
  const [step, setStep] = useState<Step>("clave");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [productId, setProductId] = useState(lines[0]?.product.id ?? "");
  const [priceText, setPriceText] = useState("");
  const [percentText, setPercentText] = useState(
    ticketPercent > 0 ? String(ticketPercent) : ""
  );

  const selected = lines.find((line) => line.product.id === productId) ?? lines[0];
  const hasDiscount =
    ticketPercent > 0 || lines.some((line) => line.customPrice != null);

  function unlock() {
    if (password.trim() !== DISCOUNT_PASSWORD) {
      setError("Clave incorrecta.");
      return;
    }
    setError("");
    setPassword("");
    setStep("modo");
  }

  function applyPiece() {
    if (!selected) return;
    const price = Number(priceText.replace(",", "."));
    if (!Number.isFinite(price) || price < 0) {
      setError("Escribe el precio al que se cobra esta pieza.");
      return;
    }
    onSetPiece(selected.product.id, Math.round(price * 100) / 100);
    onClose();
  }

  function applyTicket() {
    const percent = Number(percentText.replace(",", "."));
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      setError("El porcentaje tiene que estar entre 1 y 100.");
      return;
    }
    onSetTicket(Math.round(percent * 100) / 100);
    onClose();
  }

  const previewPercent = Number(percentText.replace(",", "."));
  const previewTotal =
    Number.isFinite(previewPercent) && previewPercent > 0
      ? cartTotal(lines, Math.min(100, previewPercent))
      : null;

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="discount-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={`${styles.modal} ${styles.discountDialog}`}>
        <h3 id="discount-title">Descuento</h3>

        {step === "clave" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              unlock();
            }}
          >
            <p className={styles.cartHint}>
              Escribe la clave para autorizar el descuento.
            </p>
            <label className={styles.fieldLabel}>
              Clave
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                className={ui.input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && <p className={styles.discountError}>{error}</p>}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                onClick={onClose}
              >
                Cancelar
              </button>
              <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
                Entrar
              </button>
            </div>
          </form>
        )}

        {step === "modo" && (
          <>
            <p className={styles.cartHint}>
              Elige si el descuento es de una pieza o de todo el ticket.
              Puedes aplicar los dos.
            </p>
            <div className={styles.discountChoices}>
              <button
                type="button"
                className={`${ui.btn} ${styles.discountBtn}`}
                onClick={() => {
                  setError("");
                  setStep("pieza");
                }}
              >
                Por pieza
              </button>
              <button
                type="button"
                className={`${ui.btn} ${styles.discountBtn}`}
                onClick={() => {
                  setError("");
                  setStep("ticket");
                }}
              >
                Por ticket
              </button>
            </div>
            {hasDiscount && (
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                style={{ width: "100%", marginTop: "0.65rem" }}
                onClick={() => {
                  onClear();
                  onClose();
                }}
              >
                Quitar descuento
              </button>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                onClick={onClose}
              >
                Cerrar
              </button>
            </div>
          </>
        )}

        {step === "pieza" && selected && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyPiece();
            }}
          >
            <label className={styles.fieldLabel}>
              Pieza
              <select
                className={ui.input}
                value={selected.product.id}
                onChange={(e) => setProductId(e.target.value)}
              >
                {lines.map((line) => (
                  <option key={line.product.id} value={line.product.id}>
                    {line.product.sku} · {productDisplayName(line.product)}
                  </option>
                ))}
              </select>
            </label>
            <p className={styles.cartHint}>
              Lista: menudeo {formatMoney(selected.product.priceMenudeo)} ·
              mayoreo {formatMoney(selected.product.priceMayoreo)}. Ahora se
              cobra a {formatMoney(lineUnitPrice(selected, lines))}.
            </p>
            <label className={styles.fieldLabel}>
              Cobrar esta pieza a
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                autoFocus
                className={ui.input}
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder="Precio"
              />
            </label>
            {error && <p className={styles.discountError}>{error}</p>}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                onClick={() => {
                  setError("");
                  setStep("modo");
                }}
              >
                Volver
              </button>
              <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
                Aplicar
              </button>
            </div>
          </form>
        )}

        {step === "ticket" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyTicket();
            }}
          >
            <p className={styles.cartHint}>
              Porcentaje sobre el total de la cuenta. Subtotal actual:{" "}
              {formatMoney(cartMerchandise(lines))}.
            </p>
            <label className={styles.fieldLabel}>
              Porcentaje de descuento
              <input
                type="number"
                min="1"
                max="100"
                step="0.01"
                inputMode="decimal"
                autoFocus
                className={ui.input}
                value={percentText}
                onChange={(e) => setPercentText(e.target.value)}
                placeholder="Ej. 10"
              />
            </label>
            {previewTotal != null && (
              <p className={styles.cartHint}>
                El ticket quedaría en {formatMoney(previewTotal)}.
              </p>
            )}
            {error && <p className={styles.discountError}>{error}</p>}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnGhost}`}
                onClick={() => {
                  setError("");
                  setStep("modo");
                }}
              >
                Volver
              </button>
              <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
                Aplicar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
