/** CSV with a UTF-8 BOM (Excel), quoted fields and protection against formula injection. */
export function toCsv(rows: Array<Array<string | number | null | undefined>>, separator: "," | ";"): string {
  const cell = (v: string | number | null | undefined) => {
    if (v == null) return "";
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
    return /["\n\r,;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(separator)).join("\r\n") + "\r\n";
}
