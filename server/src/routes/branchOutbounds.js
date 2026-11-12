import { Router } from "express";
import {
  cancelBranchOutbound,
  createBranchOutbound,
} from "../lib/branchOutbound.js";
import {
  BranchOutboundModel,
  docToBranchOutbound,
} from "../models/BranchOutbound.js";
import {
  normalizeReportPeriod,
  periodToDate,
} from "../lib/salesReport.js";

export const branchOutboundsRouter = Router();

branchOutboundsRouter.get("/", async (req, res, next) => {
  try {
    const period = normalizeReportPeriod(req.query.period);
    const from = periodToDate(period);
    const query = from ? { createdAt: { $gte: from } } : {};
    const docs = await BranchOutboundModel.find(query)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    res.json(
      docs.map((d) =>
        docToBranchOutbound({
          ...d,
          _id: d._id,
          createdAt: d.createdAt,
          cancelledAt: d.cancelledAt,
        })
      )
    );
  } catch (err) {
    next(err);
  }
});

branchOutboundsRouter.post("/", async (req, res, next) => {
  try {
    const result = await createBranchOutbound(req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    const msg = err.message ?? "No se pudo registrar la salida.";
    res.status(400).json({ error: msg });
  }
});

branchOutboundsRouter.post("/:id/cancel", async (req, res, next) => {
  try {
    const result = await cancelBranchOutbound(req.params.id);
    res.json(result);
  } catch (err) {
    const msg = err.message ?? "No se pudo cancelar la salida.";
    res.status(400).json({ error: msg });
  }
});
