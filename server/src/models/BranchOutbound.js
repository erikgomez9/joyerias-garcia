import mongoose from "mongoose";

const outboundLineSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    sku: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1 },
    priceMayoreo: { type: Number, required: true, min: 0 },
    priceMenudeo: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const branchOutboundSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["completed", "cancelled"],
      default: "completed",
      index: true,
    },
    notes: { type: String, trim: true },
    lines: { type: [outboundLineSchema], required: true },
    totalQty: { type: Number, required: true, min: 1 },
    totalMenudeo: { type: Number, required: true, min: 0 },
    totalMayoreo: { type: Number, required: true, min: 0 },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

branchOutboundSchema.index({ createdAt: -1 });

export const BranchOutboundModel = mongoose.model(
  "BranchOutbound",
  branchOutboundSchema
);

function toIso(value) {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

export function docToBranchOutbound(doc) {
  return {
    id: doc._id.toString(),
    status: doc.status ?? "completed",
    notes: doc.notes?.trim() || undefined,
    lines: (doc.lines ?? []).map((line) => ({
      productId: line.productId.toString(),
      sku: line.sku,
      name: line.name,
      qty: line.qty,
      priceMayoreo: line.priceMayoreo,
      priceMenudeo: line.priceMenudeo,
    })),
    totalQty: doc.totalQty,
    totalMenudeo: doc.totalMenudeo,
    totalMayoreo: doc.totalMayoreo,
    at: toIso(doc.createdAt) ?? new Date().toISOString(),
    cancelledAt: toIso(doc.cancelledAt),
  };
}
