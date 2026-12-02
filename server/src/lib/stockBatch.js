import mongoose from "mongoose";
import { ProductModel } from "../models/Product.js";

/** Suma cantidades por producto. Ignora conceptos sin productId. */
export function sumQtyByProductId(items) {
  const qtyByProduct = new Map();
  for (const line of items ?? []) {
    if (!line?.productId) continue;
    const id = line.productId.toString();
    const qty = Math.floor(Number(line.qty ?? 1));
    if (qty < 1) continue;
    qtyByProduct.set(id, (qtyByProduct.get(id) ?? 0) + qty);
  }
  return qtyByProduct;
}

export async function loadProductsForIds(ids, session) {
  const list = [...ids].filter((id) => mongoose.isValidObjectId(id));
  if (list.length === 0) return [];
  const query = ProductModel.find({ _id: { $in: list } });
  if (session) query.session(session);
  return query;
}

/**
 * Guarda el stock de muchas piezas en una sola escritura.
 * Cada op: { id, expectedStock, set }.
 * Si el stock cambió desde la lectura, no pisa la pieza.
 */
export async function commitStockSets(ops, session) {
  if (ops.length === 0) return;

  const run = async (activeSession) => {
    const result = await ProductModel.bulkWrite(
      ops.map((op) => ({
        updateOne: {
          filter: { _id: op.id, stock: op.expectedStock },
          update: { $set: op.set },
        },
      })),
      { session: activeSession }
    );
    if (result.matchedCount !== ops.length) {
      throw new Error(
        "Alguna pieza cambió de existencia mientras se guardaba. Vuelve a intentar."
      );
    }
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
