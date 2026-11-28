import type { Report } from "./queries/reports";

function cell(v: unknown, type?: string) {
  if (v == null) return "";
  if (type === "money") return (Number(v) / 100).toFixed(2);
  return String(v);
}

export function toCsv(r: Report) {
  const esc = (s: string) => {
    // prevent CSV formula injection in spreadsheet apps
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [r.columns.map((c) => esc(c.label + (c.type === "money" ? " (INR)" : ""))).join(",")];
  for (const row of r.rows) lines.push(r.columns.map((c) => esc(cell(row[c.key], c.type))).join(","));
  return "﻿" + lines.join("\n");
}

export async function toXlsx(r: Report) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Batchwise";
  const ws = wb.addWorksheet(r.title.slice(0, 31));
  ws.columns = r.columns.map((c) => ({ header: c.label + (c.type === "money" ? " (₹)" : c.type === "pct" ? " (%)" : ""), key: c.key, width: Math.max(12, c.label.length + 4) }));
  for (const row of r.rows) {
    ws.addRow(Object.fromEntries(r.columns.map((c) => [c.key, c.type === "money" ? Number(row[c.key] ?? 0) / 100 : c.type === "number" || c.type === "pct" ? Number(row[c.key] ?? 0) : row[c.key] ?? ""])));
  }
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  r.columns.forEach((c, i) => { if (c.type === "money") ws.getColumn(i + 1).numFmt = "#,##0.00"; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
