import { Router } from "express";
import mongoose from "mongoose";
import { assertSellableAtPos } from "../lib/productAvailability.js";
import { validatePaymentMix } from "../lib/paymentMix.js";
import { commitStockSets, loadProductsForIds } from "../lib/stockBatch.js";
import { touchWebCatalogOnStockChange } from "../lib/webCatalog.js";
import { SaleModel, docToSale } from "../models/Sale.js";
import { SellerModel } from "../models/Seller.js";

export const salesRouter = Router();

salesRouter.get("/", async (_req, res, next) => {
  try {
    const docs = await SaleModel.find().sort({ createdAt: -1 }).limit(500).lean();
    res.json(
      docs.map((d) =>
        docToSale({
          ...d,
          _id: d._id,
          createdAt: d.createdAt,
          items: d.items,
        })
      )
    );
  } catch (err) {
    next(err);
  }
});

salesRouter.post("/checkout", async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const body = req.body ?? {};
    const payment = body.payment;
    const items = body.items;
    const validPay = ["efectivo", "tarjeta", "transferencia", "mixto"];
    if (!validPay.includes(payment)) {
      res.status(400).json({ error: "Forma de pago no válida." });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "El ticket está vacío." });
      return;
    }

    let saleDoc;
    await session.withTransaction(async () => {
      const lineItems = [];
      const productById = new Map();
      const qtyByProduct = new Map();
      const rawLines = [];
      let total = 0;

      for (const raw of items) {
        const productId = raw.productId ? String(raw.productId) : "";
        const qty = Math.floor(Number(raw.qty));
        const unitPrice = Number(raw.unitPrice);
        if (!mongoose.isValidObjectId(productId) || qty < 1 || !Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error("Línea de venta inválida.");
        }
        rawLines.push({ productId, qty, unitPrice });
        qtyByProduct.set(productId, (qtyByProduct.get(productId) ?? 0) + qty);
      }

      const products = await loadProductsForIds(qtyByProduct.keys(), session);
      for (const product of products) {
        productById.set(product._id.toString(), product);
      }
      for (const id of qtyByProduct.keys()) {
        if (!productById.has(id)) {
          throw new Error(`Producto no encontrado: ${id}`);
        }
      }

      let listMenudeo = 0;
      for (const raw of rawLines) {
        const product = productById.get(raw.productId);
        listMenudeo += Number(product.priceMenudeo) * raw.qty;
      }
      const forceMayoreo = listMenudeo >= 500;
      const discountBody = body.discount;
      const discountKind = discountBody?.kind;
      let ticketPercent = Number(discountBody?.percent);
      if (!Number.isFinite(ticketPercent) || ticketPercent <= 0) ticketPercent = 0;
      if (ticketPercent > 100) {
        throw new Error("El porcentaje de descuento no puede ser mayor a 100.");
      }
      const allowsPiecePrice =
        discountKind === "pieza" || discountKind === "mixto";
      const allowsTicketPercent =
        discountKind === "ticket" || discountKind === "mixto";
      if (ticketPercent > 0 && !allowsTicketPercent) {
        throw new Error("El descuento del ticket no es válido.");
      }
      let anyCustom = false;
      for (const raw of rawLines) {
        const product = productById.get(raw.productId);
        const menudeo = Number(product.priceMenudeo);
        const mayoreo = Number(product.priceMayoreo);
        const isMayoreo = Math.abs(raw.unitPrice - mayoreo) < 0.02;
        const isMenudeo = Math.abs(raw.unitPrice - menudeo) < 0.02;
        if (isMayoreo || (!forceMayoreo && isMenudeo)) {
          raw.unitPrice = isMayoreo ? mayoreo : menudeo;
        } else if (allowsPiecePrice && raw.unitPrice >= 0) {
          raw.unitPrice = Math.round(raw.unitPrice * 100) / 100;
          anyCustom = true;
        } else if (forceMayoreo) {
          throw new Error(`${product.name}: este ticket ya se cobra a mayoreo.`);
        } else {
          throw new Error(
            `${product.name}: el precio debe ser de menudeo o de mayoreo.`
          );
        }
        total += raw.unitPrice * raw.qty;
      }
      if (ticketPercent > 0) {
        total = Math.round(total * (1 - ticketPercent / 100) * 100) / 100;
      }
      const pieceDiscount = anyCustom || allowsPiecePrice;
      const discount =
        pieceDiscount || ticketPercent > 0
          ? {
              kind: pieceDiscount && ticketPercent > 0
                ? "mixto"
                : pieceDiscount
                  ? "pieza"
                  : "ticket",
              ...(ticketPercent > 0 ? { percent: ticketPercent } : {}),
            }
          : undefined;

      const stockOps = [];
      for (const [id, qty] of qtyByProduct) {
        const product = productById.get(id);
        assertSellableAtPos(product, qty);
        const stock = product.stock - qty;
        const status = stock === 0 ? "vendido" : product.status;
        const draft = {
          stock,
          catalogSoldOutSince: product.catalogSoldOutSince,
          catalogWebHidden: product.catalogWebHidden,
        };
        touchWebCatalogOnStockChange(draft);
        stockOps.push({
          id: product._id,
          expectedStock: product.stock,
          set: {
            stock,
            status,
            catalogWebHidden: Boolean(draft.catalogWebHidden),
            catalogSoldOutSince: draft.catalogSoldOutSince ?? null,
          },
        });
      }
      await commitStockSets(stockOps, session);

      for (const raw of rawLines) {
        const product = productById.get(raw.productId);
        lineItems.push({
          productId: product._id,
          sku: product.sku,
          name: product.size?.trim()
            ? `${product.name} · ${product.size.trim()}`
            : product.name,
          qty: raw.qty,
          unitPrice: raw.unitPrice,
          metal: product.metal,
          metalOther: product.metalOther,
          unitCost: product.priceMayoreo,
        });
      }

      let paymentMix;
      if (payment === "mixto") {
        paymentMix = validatePaymentMix(body.paymentMix, total);
      }

      const priceTier = forceMayoreo ? "mayoreo" : "menudeo";

      const sellerName = body.seller?.trim() || "";
      const activeSellers = await SellerModel.find({ active: true })
        .select("name")
        .lean();
      if (activeSellers.length > 0) {
        const allowed = new Set(
          activeSellers.map((s) => s.name.trim().toLowerCase())
        );
        if (!sellerName || !allowed.has(sellerName.toLowerCase())) {
          throw new Error("Elige quién hizo la venta antes de cobrar.");
        }
      }
      const seller =
        sellerName || (activeSellers.length === 0 ? "Mostrador" : sellerName);

      const created = await SaleModel.create(
        [
          {
            total,
            payment,
            paymentMix,
            seller,
            items: lineItems,
            priceTier,
            ...(discount ? { discount } : {}),
          },
        ],
        { session }
      );
      saleDoc = created[0];
    });

    res.status(201).json(docToSale(saleDoc));
  } catch (err) {
    const msg = err.message ?? "No se pudo completar la venta.";
    res.status(400).json({ error: msg });
  } finally {
    session.endSession();
  }
});
