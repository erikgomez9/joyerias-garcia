import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { PosProductConfirm } from "@/components/PosProductConfirm";
import { formatMoney } from "@/lib/format";
import { orderLinesTotal } from "@/lib/orderLabels";
import {
  applyOrderPricing,
  orderPriceTierHint,
  priceTierForOrderLines,
  priceTierLabel,
} from "@/lib/orderPricing";
import { productPrice } from "@/lib/format";
import { posProductBlockReason } from "@/lib/productAvailability";
import { findProductInIndex, indexProductsByScan } from "@/lib/posScan";
import { uid } from "@/lib/inventoryCodes";
import { productDisplayName } from "@/lib/productSize";
import type { OrderLine, Product } from "@/types";
import ui from "@/components/ui.module.css";
import styles from "./OrderLinesEditor.module.css";

export type DraftOrderLine = OrderLine & { key: string };

const PICK_LIMIT = 20;

const OrderLineRow = memo(function OrderLineRow({
  line,
  disabled,
  onChangeQty,
  onChangePrice,
  onRemove,
}: {
  line: DraftOrderLine;
  disabled?: boolean;
  onChangeQty: (key: string, qty: number) => void;
  onChangePrice: (key: string, price: number) => void;
  onRemove: (key: string) => void;
}) {
  return (
    <li className={styles.line}>
      <div className={styles.lineMain}>
        <span className={styles.lineName}>{line.name}</span>
        {line.sku && <span className={styles.lineSku}>{line.sku}</span>}
      </div>
      <div className={styles.lineControls}>
        <label className={styles.qtyLabel}>
          Cant.
          <input
            type="number"
            min={1}
            className={styles.qtyInput}
            value={line.qty}
            disabled={disabled}
            onChange={(e) =>
              onChangeQty(line.key, Math.max(1, parseInt(e.target.value, 10) || 1))
            }
          />
        </label>
        <label className={styles.priceLabel}>
          P. unit.
          <input
            type="number"
            min={0}
            step="1"
            className={styles.priceInput}
            value={line.unitPrice}
            disabled={disabled}
            onChange={(e) =>
              onChangePrice(line.key, parseFloat(e.target.value) || 0)
            }
          />
        </label>
        <span className={styles.lineSub}>
          {formatMoney(line.unitPrice * line.qty)}
        </span>
        <button
          type="button"
          className={styles.removeBtn}
          disabled={disabled}
          aria-label="Quitar línea"
          onClick={() => onRemove(line.key)}
        >
          ×
        </button>
      </div>
    </li>
  );
});

interface Props {
  lines: DraftOrderLine[];
  onChange: (lines: DraftOrderLine[]) => void;
  products: Product[];
  disabled?: boolean;
}

export function OrderLinesEditor({
  lines,
  onChange,
  products,
  disabled,
}: Props) {
  const scanRef = useRef<HTMLInputElement>(null);
  const [scanQ, setScanQ] = useState("");
  const [scanMsg, setScanMsg] = useState("");
  const [pickQ, setPickQ] = useState("");
  const [confirmProduct, setConfirmProduct] = useState<Product | null>(null);
  const linesRef = useRef(lines);
  const productsRef = useRef(products);
  const onChangeRef = useRef(onChange);
  linesRef.current = lines;
  productsRef.current = products;
  onChangeRef.current = onChange;
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");

  const total = orderLinesTotal(lines);
  const priceTier = priceTierForOrderLines(lines, products);
  const tierHint = orderPriceTierHint(lines, products);

  const scanIndex = useMemo(() => indexProductsByScan(products), [products]);

  const pickMatches = useMemo(() => {
    const term = pickQ.trim().toLowerCase();
    if (!term) return [];
    const matches: Product[] = [];
    for (const product of products) {
      if (product.stock <= 0 || product.status !== "disponible") continue;
      const hay = `${product.name} ${product.sku} ${product.barcode ?? ""} ${
        product.size ?? ""
      }`.toLowerCase();
      if (!hay.includes(term)) continue;
      matches.push(product);
      if (matches.length >= PICK_LIMIT) break;
    }
    return matches;
  }, [pickQ, products]);

  const commitLines = useCallback((next: DraftOrderLine[]) => {
    onChangeRef.current(applyOrderPricing(next, productsRef.current));
  }, []);

  useEffect(() => {
    if (!disabled) scanRef.current?.focus();
  }, [disabled]);

  function resolveProduct(p: Product): Product {
    return products.find((x) => x.id === p.id) ?? p;
  }

  function openConfirm(raw: Product) {
    const product = resolveProduct(raw);
    const block = posProductBlockReason(product);
    if (block) {
      setScanMsg(block);
      return;
    }
    setScanMsg("");
    setConfirmProduct(product);
  }

  function tryScan(code: string) {
    const hit = findProductInIndex(scanIndex, code);
    if (!hit) {
      setScanMsg("Código no encontrado.");
      return;
    }
    openConfirm(hit);
    setScanQ("");
  }

  function onScanKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const term = scanQ.trim();
    if (!term) return;
    tryScan(term);
  }

  function addProductLine(product: Product, qty: number) {
    const p = resolveProduct(product);
    const cap = Math.min(qty, p.stock);
    const existing = lines.find((l) => l.productId === p.id);
    if (existing) {
      const nextQty = Math.min(existing.qty + cap, p.stock);
      commitLines(
        lines.map((l) =>
          l.key === existing.key ? { ...l, qty: nextQty } : l
        )
      );
    } else {
      commitLines([
        ...lines,
        {
          key: uid(),
          productId: p.id,
          sku: p.sku,
          name: productDisplayName(p),
          qty: cap,
          unitPrice: productPrice(p, priceTier),
        },
      ]);
    }
    setScanMsg(`Agregado: ${productDisplayName(p)}`);
    scanRef.current?.focus();
  }

  function addFromSearch(product: Product) {
    openConfirm(product);
    setPickQ("");
  }

  function addCustom() {
    const name = customName.trim();
    const price = parseFloat(customPrice.replace(",", "."));
    if (!name || !Number.isFinite(price) || price < 0) return;
    commitLines([
      ...lines,
      {
        key: uid(),
        name,
        qty: 1,
        unitPrice: price,
      },
    ]);
    setCustomName("");
    setCustomPrice("");
  }

  const changeQty = useCallback((key: string, qty: number) => {
    commitLines(
      linesRef.current.map((l) => (l.key === key ? { ...l, qty } : l))
    );
  }, [commitLines]);

  const changePrice = useCallback((key: string, unitPrice: number) => {
    commitLines(
      linesRef.current.map((l) => (l.key === key ? { ...l, unitPrice } : l))
    );
  }, [commitLines]);

  const removeLine = useCallback((key: string) => {
    commitLines(linesRef.current.filter((l) => l.key !== key));
  }, [commitLines]);

  return (
    <div className={styles.editor}>
      <h4 className={styles.heading}>Piezas y conceptos</h4>

      <div className={styles.scanBlock}>
        <input
          ref={scanRef}
          className={ui.input}
          placeholder="Escanea o escribe SKU / código de barras…"
          value={scanQ}
          disabled={disabled}
          onChange={(e) => {
            setScanQ(e.target.value);
            if (scanMsg) setScanMsg("");
          }}
          onKeyDown={onScanKeyDown}
          aria-label="Escanear pieza para el pedido"
        />
        <p className={styles.scanHint}>
          Igual que en punto de venta: escanea y confirma con la foto.
        </p>
        {scanMsg && (
          <p
            className={styles.scanMsg}
            style={{
              color: scanMsg.startsWith("Agregado")
                ? "var(--gold)"
                : "var(--danger)",
            }}
          >
            {scanMsg}
          </p>
        )}
      </div>

      <div className={styles.searchBlock}>
        <input
          className={ui.input}
          placeholder="Buscar por nombre o código (sin escáner)…"
          value={pickQ}
          disabled={disabled}
          onChange={(e) => setPickQ(e.target.value)}
          aria-label="Buscar pieza para el pedido"
        />
        {pickQ.trim() && (
          <ul className={styles.pickList}>
            {pickMatches.length === 0 ? (
              <li className={styles.pickEmpty}>Ninguna pieza coincide.</li>
            ) : (
              pickMatches.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    className={styles.pickItem}
                    disabled={disabled}
                    onClick={() => addFromSearch(product)}
                  >
                    <span className={styles.pickName}>
                      {productDisplayName(product)}
                    </span>
                    <span className={styles.pickMeta}>
                      {product.sku} · {formatMoney(product.priceMenudeo)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
        {pickQ.trim() && pickMatches.length >= PICK_LIMIT && (
          <p className={styles.scanHint}>
            Hay más coincidencias. Escribe un poco más para verlas.
          </p>
        )}
      </div>

      <details className={styles.conceptDetails}>
        <summary>Servicio o concepto sin código</summary>
        <div className={styles.addCustom}>
          <input
            className={ui.input}
            placeholder="Ej. soldadura, baño de oro…"
            value={customName}
            disabled={disabled}
            onChange={(e) => setCustomName(e.target.value)}
          />
          <input
            type="number"
            min={0}
            step="1"
            className={ui.input}
            placeholder="Precio"
            value={customPrice}
            disabled={disabled}
            onChange={(e) => setCustomPrice(e.target.value)}
          />
          <button
            type="button"
            className={`${ui.btn} ${ui.btnGhost}`}
            disabled={disabled}
            onClick={addCustom}
          >
            Agregar
          </button>
        </div>
      </details>

      {lines.length === 0 ? (
        <p className={styles.hint}>
          Escanea una etiqueta o elige del listado para armar el pedido.
        </p>
      ) : (
        <ul className={styles.lines}>
          {lines.map((line) => (
            <OrderLineRow
              key={line.key}
              line={line}
              disabled={disabled}
              onChangeQty={changeQty}
              onChangePrice={changePrice}
              onRemove={removeLine}
            />
          ))}
        </ul>
      )}

      <p className={styles.tierHint}>
        {tierHint}{" "}
        <span className={styles.tierBadge}>
          ({priceTierLabel(priceTier)})
        </span>
      </p>

      <div className={styles.footerTotal}>
        <span>Total del pedido</span>
        <strong>{formatMoney(total)}</strong>
      </div>

      {confirmProduct && (
        <PosProductConfirm
          product={confirmProduct}
          title="¿Es esta joya para el pedido?"
          subtitle="Revisa la foto antes de agregar al pedido."
          confirmLabel="Agregar al pedido"
          onClose={() => setConfirmProduct(null)}
          onConfirm={(qty) => {
            addProductLine(confirmProduct, qty);
            setConfirmProduct(null);
          }}
        />
      )}
    </div>
  );
}

export function draftToOrderLines(lines: DraftOrderLine[]): OrderLine[] {
  return lines.map(({ key: _k, ...rest }) => rest);
}

export function orderToDraftLines(items: OrderLine[]): DraftOrderLine[] {
  return items.map((line) => ({ ...line, key: uid() }));
}
