import { usePos } from "@/context/PosContext";
import { formatMoney, formatDate } from "@/lib/format";
import { formatPaymentMix } from "@/lib/paymentMix";
import {
  priceTierLabel,
  resolveSalePriceTier,
  SALE_NO_RETURNS_POLICY,
} from "@/lib/salePricing";
import {
  findProductForSaleLine,
  resolveSaleLineMaterial,
  resolveSaleLineUnitCost,
} from "@/lib/saleLineDetails";
import type { SaleRecord } from "@/types";
import styles from "./SaleReceipt.module.css";

interface Props {
  sale: SaleRecord;
  onClose: () => void;
}

export function SaleReceipt({ sale, onClose }: Props) {
  const { products } = usePos();
  const tier = resolveSalePriceTier(sale, products);
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true">
      <div className={styles.panel}>
        <p className={styles.printHint}>
          Para ticket nítido en térmica: impresora al 100 % (sin “Ajustar a la
          página”), papel 80 mm si tu driver lo permite, y densidad media o
          alta en el driver.
        </p>
        <div className={styles.toolbar}>
          <h3>Venta registrada</h3>
          <div className={styles.actions}>
            <button type="button" className={styles.btn} onClick={onClose}>
              Cerrar
            </button>
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => window.print()}
            >
              Imprimir ticket
            </button>
          </div>
        </div>

        <div className={`${styles.ticket} ${styles.ticketPrint}`} id="print-receipt">
          <div className={styles.brand}>Joyerías García</div>
          <div className={styles.meta}>{formatDate(sale.at)}</div>
          <div className={styles.meta}>
            Pago:{" "}
            {sale.payment === "mixto" && sale.paymentMix
              ? formatPaymentMix(sale.paymentMix)
              : sale.payment}
          </div>
          {sale.seller && sale.seller !== "Mostrador" ? (
            <div className={styles.meta}>Vendedora: {sale.seller}</div>
          ) : null}
          {tier ? (
            <div className={styles.meta}>
              Venta: <strong>{priceTierLabel(tier)}</strong>
            </div>
          ) : null}
          {sale.discount?.kind ? (
            <div className={styles.meta}>
              Descuento:{" "}
              <strong>
                {sale.discount.kind === "pieza"
                  ? "precio especial"
                  : sale.discount.kind === "ticket"
                    ? `${sale.discount.percent}% en el ticket`
                    : `precio especial + ${sale.discount.percent}%`}
              </strong>
            </div>
          ) : null}
          <hr className={styles.rule} />
          <ul className={styles.lines}>
            {sale.items.map((item, i) => {
              const catalog = findProductForSaleLine(item, products);
              const material = resolveSaleLineMaterial(item, catalog);
              const unitCost = resolveSaleLineUnitCost(item, catalog);
              const extra = [
                material && `Mat. ${material}`,
                unitCost != null && `Costo ${formatMoney(unitCost)}`,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={`${item.name}-${i}`}>
                  <span className={styles.lineDesc}>
                    {item.qty}× {item.name}
                    {extra ? (
                      <span className={styles.lineExtra}>{extra}</span>
                    ) : null}
                  </span>
                  <span className={styles.lineAmt}>
                    {formatMoney(item.unitPrice * item.qty)}
                  </span>
                </li>
              );
            })}
          </ul>
          <hr className={styles.rule} />
          <div className={styles.total}>
            <span>Total</span>
            <span>{formatMoney(sale.total)}</span>
          </div>
          <p className={styles.thanks}>Gracias por su compra</p>
          <p className={styles.policy}>{SALE_NO_RETURNS_POLICY}</p>
        </div>
      </div>
    </div>
  );
}
