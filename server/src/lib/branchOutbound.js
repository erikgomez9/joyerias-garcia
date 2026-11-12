import mongoose from "mongoose";
import {
  BranchOutboundModel,
  docToBranchOutbound,
} from "../models/BranchOutbound.js";
import { ProductModel, docToProduct } from "../models/Product.js";
import { assertSellableAtPos } from "./productAvailability.js";
import { touchWebCatalogOnStockChange } from "./webCatalog.js";

export function assertCanOutbound(product, qty) {
  assertSellableAtPos(product, qty);
}

export async function createBranchOutbound(body) {
  const items = body.items;
  const notes = body.notes?.trim() || undefined;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Agrega al menos una pieza a la salida.");
  }

  const session = await mongoose.startSession();
  let outboundDoc;
  const updatedProducts = [];

  try {
    await session.withTransaction(async () => {
      const lines = [];
      let totalQty = 0;
      let totalMenudeo = 0;
      let totalMayoreo = 0;

      for (const raw of items) {
        const productId = raw.productId;
        const qty = Math.floor(Number(raw.qty));
        if (!productId || qty < 1) {
          throw new Error("Línea de salida inválida.");
        }
        const product = await ProductModel.findById(productId).session(session);
        if (!product) {
          throw new Error("Producto no encontrado.");
        }
        assertCanOutbound(product, qty);

        product.stock -= qty;
        touchWebCatalogOnStockChange(product);
        await product.save({ session });
        updatedProducts.push(docToProduct(product));

        const name = product.size?.trim()
          ? `${product.name} · ${product.size.trim()}`
          : product.name;

        const priceMayoreo = product.priceMayoreo ?? 0;
        const priceMenudeo = product.priceMenudeo ?? 0;

        lines.push({
          productId: product._id,
          sku: product.sku,
          name,
          qty,
          priceMayoreo,
          priceMenudeo,
        });

        totalQty += qty;
        totalMenudeo += priceMenudeo * qty;
        totalMayoreo += priceMayoreo * qty;
      }

      const created = await BranchOutboundModel.create(
        [
          {
            status: "completed",
            notes,
            lines,
            totalQty,
            totalMenudeo,
            totalMayoreo,
          },
        ],
        { session }
      );
      outboundDoc = created[0];
    });
  } finally {
    session.endSession();
  }

  return {
    outbound: docToBranchOutbound(outboundDoc),
    products: updatedProducts,
  };
}

export async function cancelBranchOutbound(id) {
  const session = await mongoose.startSession();
  let outbound;
  const updatedProducts = [];

  try {
    await session.withTransaction(async () => {
      const doc = await BranchOutboundModel.findById(id).session(session);
      if (!doc) throw new Error("Salida no encontrada.");
      if (doc.status === "cancelled") {
        throw new Error("Esta salida ya fue cancelada.");
      }

      for (const line of doc.lines) {
        const product = await ProductModel.findById(line.productId).session(
          session
        );
        if (!product) {
          throw new Error(`Producto ${line.sku} ya no existe; no se puede cancelar.`);
        }
        product.stock += line.qty;
        if (product.stock > 0 && product.status === "vendido") {
          product.status = "disponible";
        }
        touchWebCatalogOnStockChange(product);
        await product.save({ session });
        updatedProducts.push(docToProduct(product));
      }

      doc.status = "cancelled";
      doc.cancelledAt = new Date();
      await doc.save({ session });
      outbound = doc;
    });
  } finally {
    session.endSession();
  }

  return {
    outbound: docToBranchOutbound(outbound),
    products: updatedProducts,
  };
}
