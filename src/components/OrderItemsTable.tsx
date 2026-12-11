import { formatMoney, formatDate } from "@/lib/format";
import { formatPaymentMix } from "@/lib/paymentMix";
import { orderLinesTotal } from "@/lib/orderLabels";
import type { OrderLine, OrderPayment } from "@/types";
import styles from "./OrderItemsTable.module.css";

function paymentMethodLabel(payment: OrderPayment): string {
  if (!payment.payment) return "";
  if (payment.payment === "mixto") {
    return payment.paymentMix
      ? `Mixto (${formatPaymentMix(payment.paymentMix)})`
      : "Mixto";
  }
  return payment.payment.charAt(0).toUpperCase() + payment.payment.slice(1);
}

interface Props {
  items: OrderLine[];
  depositPaid?: number;
  payments?: OrderPayment[];
  showTotals?: boolean;
}

export function OrderItemsTable({
  items,
  depositPaid = 0,
  payments = [],
  showTotals = true,
}: Props) {
  const total = orderLinesTotal(items);
  const saldo = Math.max(0, total - depositPaid);
  const paidComplete = saldo <= 0 && total > 0;

  if (items.length === 0) {
    return <p className={styles.empty}>Sin piezas en el pedido.</p>;
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.tableScroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Concepto</th>
            <th>Cant.</th>
            <th>P. unit.</th>
            <th>Importe</th>
          </tr>
        </thead>
        <tbody>
          {items.map((line, i) => (
            <tr key={`${line.name}-${i}`}>
              <td>
                <div className={styles.name}>{line.name}</div>
                {line.sku && (
                  <div className={styles.sku}>{line.sku}</div>
                )}
              </td>
              <td>{line.qty}</td>
              <td>{formatMoney(line.unitPrice)}</td>
              <td>{formatMoney(line.unitPrice * line.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {showTotals && (
        <>
          <div className={styles.totals}>
            <div className={styles.totalRow}>
              <span>Total del pedido</span>
              <strong>{formatMoney(total)}</strong>
            </div>
            <div className={`${styles.totalRow} ${styles.paidRow}`}>
              <span>Abonado</span>
              <strong>{formatMoney(depositPaid)}</strong>
            </div>
            <div
              className={`${styles.totalRow} ${styles.saldoRow} ${paidComplete ? styles.saldoCero : ""}`}
            >
              <span>Saldo pendiente</span>
              <strong>{formatMoney(saldo)}</strong>
            </div>
          </div>

          {payments.length > 0 && (
            <div className={styles.paymentsBlock}>
              <h4 className={styles.paymentsTitle}>Historial de abonos</h4>
              <ul className={styles.paymentsList}>
                {payments.map((p, i) => {
                  const method = paymentMethodLabel(p);
                  return (
                  <li key={`${p.paidAt}-${i}`} className={styles.paymentItem}>
                    <span className={styles.paymentAmount}>
                      +{formatMoney(p.amount)}
                    </span>
                    {method ? (
                      <span className={styles.paymentMethod}>{method}</span>
                    ) : null}
                    <span className={styles.paymentDate}>
                      {formatDate(p.paidAt)}
                    </span>
                  </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
