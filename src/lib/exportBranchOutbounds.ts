import { formatDate } from "@/lib/format";
import type { BranchOutboundRecord } from "@/types";

function csvEscape(value: string | number | undefined): string {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function downloadBranchOutboundsCsv(
  rows: BranchOutboundRecord[],
  filename?: string
) {
  const header = [
    "Fecha",
    "Salida id",
    "Estado",
    "SKU",
    "Pieza",
    "Cantidad",
    "Menudeo c/u",
    "Mayoreo c/u",
    "Total menudeo",
    "Total mayoreo",
    "Notas salida",
  ];
  const lines: string[] = [];
  for (const row of rows) {
    const status = row.status === "cancelled" ? "Cancelada" : "Activa";
    for (const line of row.lines) {
      lines.push(
        [
          formatDate(row.at),
          row.id,
          status,
          line.sku,
          line.name,
          line.qty,
          line.priceMenudeo,
          line.priceMayoreo,
          line.priceMenudeo * line.qty,
          line.priceMayoreo * line.qty,
          row.notes ?? "",
        ]
          .map(csvEscape)
          .join(",")
      );
    }
  }
  const blob = new Blob([`\uFEFF${header.join(",")}\n${lines.join("\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    filename ?? `salidas-joyeria-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
