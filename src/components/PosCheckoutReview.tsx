import { formatMoney } from "@/lib/format";
import { productDisplayName } from "@/lib/productSize";
import {
  cartHasDiscount,
  cartTotal,
  lineUnitPrice,
  priceTierForCart,
  priceTierHint,
  priceTierLabel,
} from "@/lib/salePricing";
import type { CartLine } from "@/types";
import ui from "@/components/ui.module.css";
import styles from "./PosCheckoutReview.module.css";

interface Props {
  lines: CartLine[];
  ticketPercent?: number;
  onBack: () => void;
  onContinue: () => void;
}

export function PosCheckoutReview({
  lines,
  ticketPercent = 0,
  onBack,
  onContinue,
}: Props) {
  const tier = priceTierForCart(lines);
  const total = cartTotal(lines, ticketPercent);
  const piece = lines.some((line) => line.customPrice != null);
  const hint =
    piece && ticketPercent > 0
      ? `Descuento: piezas con precio especial y ${ticketPercent}% en el ticket.`
      : ticketPercent > 0
        ? `Descuento del ${ticketPercent}% sobre el ticket.`
        : piece
          ? "Descuento: hay piezas con precio especial."
          : priceTierHint(lines, tier);
  const discounted = cartHasDiscount(lines, ticketPercent);

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-review-title"
      onClick={(e) => e.target === e.currentTarget && onBack()}
    >
      <div className={styles.panel}>
        <h2 id="checkout-review-title" className={styles.title}>
          Revisar antes de cobrar
        </h2>
        <p className={styles.sub}>
          Confirma que las piezas del ticket son correctas.
        </p>

        <ul className={styles.list}>
          {lines.map((line) => (
            <li key={line.product.id} className={styles.line}>
              <img src={line.product.image} alt="" className={styles.thumb} />
              <div className={styles.lineBody}>
                <div className={styles.lineName}>
                  {productDisplayName(line.product)}
                </div>
                <div className={styles.lineMeta}>
                  {line.product.sku} · {line.qty} pza(s) ·{" "}
                  {formatMoney(lineUnitPrice(line, lines))} c/u
                  {line.customPrice != null ? " · Descuento" : ""}
                </div>
              </div>
              <div className={styles.lineAmt}>
                {formatMoney(lineUnitPrice(line, lines) * line.qty)}
              </div>
            </li>
          ))}
        </ul>

        <p className={styles.hint}>{hint}</p>
        <div className={styles.totalRow}>
          <span>
            Total (
            {discounted
              ? ticketPercent > 0
                ? `Con descuento ${ticketPercent}%`
                : "Con descuento"
              : priceTierLabel(tier)}
            )
          </span>
          <strong>{formatMoney(total)}</strong>
        </div>

        <div className={styles.actions}>
          <button type="button" className={`${ui.btn} ${ui.btnGhost}`} onClick={onBack}>
            Volver al ticket
          </button>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnPrimary}`}
            onClick={onContinue}
          >
            Confirmar y cobrar
          </button>
        </div>
      </div>
    </div>
  );
}
