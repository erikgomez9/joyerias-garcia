import mongoose from "mongoose";
import { applyTierToOrderLines } from "./orderPricing.js";
import {
  commitStockSets,
  loadProductsForIds,
  sumQtyByProductId,
} from "./stockBatch.js";

export function itemsTotal(items) {
  return items.reduce((s, l) => s + l.unitPrice * l.qty, 0);
}

export function titleFromItems(items) {
  if (!items.length) return "Pedido";
  const first = items[0].name;
  if (items.length === 1) return first;
  return `${first} (+${items.length - 1})`;
}

export async function buildItemsFromBody(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error("Agrega al menos una pieza o concepto al pedido.");
  }

  const prepared = [];
  const wantedIds = new Set();
  for (const raw of rawItems) {
    const qty = Math.floor(Number(raw.qty));
    if (qty < 1) throw new Error("Cantidad inválida en una línea.");
    const productId = raw.productId ? String(raw.productId) : undefined;
    if (productId && !mongoose.isValidObjectId(productId)) {
      throw new Error("Producto de inventario no encontrado.");
    }
    if (productId) wantedIds.add(productId);
    prepared.push({ raw, qty, productId });
  }

  const products = await loadProductsForIds(wantedIds);
  const productById = new Map(products.map((p) => [p._id.toString(), p]));
  if (productById.size !== wantedIds.size) {
    throw new Error("Producto de inventario no encontrado.");
  }

  const qtyByProduct = new Map();
  for (const row of prepared) {
    if (!row.productId) continue;
    qtyByProduct.set(
      row.productId,
      (qtyByProduct.get(row.productId) ?? 0) + row.qty
    );
  }
  for (const [id, qty] of qtyByProduct) {
    const product = productById.get(id);
    if (product.stock < qty) {
      throw new Error(
        `Stock insuficiente para «${product.name}» (hay ${product.stock}).`
      );
    }
  }

  const lines = [];
  for (const row of prepared) {
    let name = row.raw.name?.trim();
    let unitPrice = Number(row.raw.unitPrice);
    let sku;
    if (row.productId) {
      const product = productById.get(row.productId);
      name = product.name;
      sku = product.sku;
      unitPrice = product.priceMenudeo;
    } else {
      if (!name) throw new Error("Cada concepto necesita nombre.");
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Precio inválido en «${name}».`);
      }
    }
    lines.push({
      productId: row.productId || undefined,
      sku,
      name,
      qty: row.qty,
      unitPrice,
    });
  }

  return applyTierToOrderLines(lines, productById);
}

async function applyOrderStock(qtyByProduct, toSet, session) {
  if (qtyByProduct.size === 0) return;

  const run = async (activeSession) => {
    const products = await loadProductsForIds(qtyByProduct.keys(), activeSession);
    const ops = [];
    for (const product of products) {
      const qty = qtyByProduct.get(product._id.toString());
      if (!qty) continue;
      const set = toSet(product, qty);
      if (!set) continue;
      ops.push({
        id: product._id,
        expectedStock: product.stock,
        set,
      });
    }
    await commitStockSets(ops, activeSession);
  };

  if (session) {
    await run(session);
    return;
  }

  const owned = await mongoose.startSession();
  try {
    await owned.withTransaction(() => run(owned));
  } finally {
    owned.endSession();
  }
}

export function orderLinesHoldInventory(items) {
  return (items ?? []).some((line) => line.productId);
}

/** Pedido que ya descontó piezas del inventario (encargo con joyas). */
export function orderInventoryWasHeld(doc) {
  if (doc.inventoryHeld) return true;
  if (doc.kind === "apartado") return true;
  return orderLinesHoldInventory(doc.items);
}

export function orderShouldRestoreOnCancel(doc, prevStatus) {
  if (prevStatus === "entregado") return false;
  return orderInventoryWasHeld(doc);
}

/** Separa del stock disponible las piezas ligadas al pedido (encargo). */
export async function reserveOrderInventoryLines(items, session) {
  await applyOrderStock(
    sumQtyByProductId(items),
    (product, qty) => {
      if (product.stock < qty) {
        throw new Error(
          `Stock insuficiente para el pedido «${product.name}» (hay ${product.stock}).`
        );
      }
      const stock = product.stock - qty;
      const status = stock === 0 ? "reservado" : product.status;
      return { stock, status };
    },
    session
  );
}

/** @deprecated alias */
export const reserveApartadoLines = reserveOrderInventoryLines;

export async function releaseOrderInventoryLines(
  items,
  legacyProductId,
  inventoryHeld
) {
  if (!inventoryHeld) return;
  const qtyByProduct = new Map();
  for (const line of items ?? []) {
    if (!line.productId) continue;
    const id = line.productId.toString();
    qtyByProduct.set(id, (qtyByProduct.get(id) ?? 0) + (line.qty ?? 1));
  }
  if (legacyProductId) {
    const id = legacyProductId.toString();
    if (!qtyByProduct.has(id)) qtyByProduct.set(id, 1);
  }

  await applyOrderStock(qtyByProduct, (product, qty) => {
    const stock = product.stock + qty;
    const status =
      stock > 0 && product.status === "reservado" ? "disponible" : product.status;
    return { stock, status };
  });
}

/** @deprecated alias */
export async function releaseApartadoLines(items, legacyProductId, held) {
  return releaseOrderInventoryLines(items, legacyProductId, Boolean(held));
}

export async function deliverOrderInventoryLines(
  items,
  legacyProductId,
  inventoryHeld
) {
  const lines = [...(items ?? [])];
  if (legacyProductId && !lines.some((l) => l.productId?.toString() === legacyProductId.toString())) {
    lines.push({ productId: legacyProductId, qty: 1 });
  }
  await applyOrderStock(sumQtyByProductId(lines), (product, qty) => {
    if (inventoryHeld) {
      let status = product.status;
      if (product.stock === 0) status = "vendido";
      else if (product.status === "reservado") status = "disponible";
      if (status === product.status) return null;
      return { stock: product.stock, status };
    }
    const stock = Math.max(0, product.stock - qty);
    const status = stock === 0 ? "vendido" : product.status;
    return { stock, status };
  });
}

/** @deprecated alias */
export async function deliverApartadoLines(items, legacyProductId, kindOrHeld) {
  const held =
    typeof kindOrHeld === "boolean"
      ? kindOrHeld
      : kindOrHeld === "apartado";
  return deliverOrderInventoryLines(items, legacyProductId, held);
}
