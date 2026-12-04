import "server-only";
import ExcelJS from "exceljs";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

export type Cell = string | number | null | undefined;
export interface Table {
  heading?: string;
  header: string[];
  rows: Cell[][];
  /** Columns holding numbers (right-aligned in PDF, number format in Excel). */
  numeric?: number[];
  /** Optional last line (e.g. totals). */
  footer?: Cell[];
}

// ---------------------------------------------------------------------------------------------- Excel

/** One worksheet per table, frozen bold header, auto-filter, sensible widths, real numbers. */
export async function toXlsx(tables: Table[], meta: { title: string; subtitle: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "AutoCare OS";
  wb.created = new Date();
  tables.forEach((table, i) => {
    const ws = wb.addWorksheet(sheetName(table.heading ?? meta.title, i), { views: [{ state: "frozen", ySplit: 3 }] });
    ws.addRow([meta.title]).font = { bold: true, size: 14 };
    ws.addRow([meta.subtitle]).font = { italic: true, color: { argb: "FF667085" } };
    const head = ws.addRow(table.header);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1A3F" } }; });
    for (const r of table.rows) ws.addRow(r.map((c) => (c === undefined ? null : c)));
    if (table.footer) ws.addRow(table.footer.map((c) => (c === undefined ? null : c))).font = { bold: true };
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: table.header.length } };
    table.header.forEach((h, col) => {
      const longest = Math.max(h.length, ...table.rows.slice(0, 500).map((r) => String(r[col] ?? "").length));
      const column = ws.getColumn(col + 1);
      column.width = Math.min(48, Math.max(10, longest + 2));
      if (table.numeric?.includes(col)) column.numFmt = "#,##0.00";
    });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const sheetName = (s: string, i: number) => (s.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet") + (i ? ` ${i + 1}` : "");

// ---------------------------------------------------------------------------------------------- PDF

// The standard PDF fonts only cover WinAnsi: map typographic spaces and drop anything else.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function pdfSafe(value: Cell): string {
  if (value == null) return "";
  return String(value)
    .replace(/[    ]/g, " ")
    .replace(/\s+/g, " ")
    .split("")
    .map((ch) => (ch.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.includes(ch) ? ch : "?"))
    .join("")
    .trim();
}

const NAVY = rgb(0.04, 0.1, 0.25);
const MUTE = rgb(0.4, 0.44, 0.52);
const LINE = rgb(0.89, 0.91, 0.94);
const STRIPE = rgb(0.97, 0.98, 0.99);

function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(text.slice(0, mid) + "…", size) <= width) lo = mid; else hi = mid - 1;
  }
  return text.slice(0, lo) + "…";
}

/** A4 landscape report: title, subtitle, one or more tables, page numbers. */
export async function toPdf(tables: Table[], meta: { title: string; subtitle: string; pageLabel: (n: number, total: number) => string }): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(meta.title));
  doc.setProducer("AutoCare OS");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, M = 36, SIZE = 8.5, ROW = 16;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const header = () => {
    page.drawText(pdfSafe(meta.title), { x: M, y: y - 14, size: 15, font: bold, color: NAVY });
    page.drawText(pdfSafe(meta.subtitle), { x: M, y: y - 28, size: 9, font, color: MUTE });
    y -= 44;
  };
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; header(); };
  header();

  for (const table of tables) {
    const cols = table.header.length;
    const sample = [table.header, ...table.rows.slice(0, 200)];
    const weights = table.header.map((_, c) => Math.min(40, Math.max(6, ...sample.map((r) => pdfSafe(r[c]).length))));
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => ((W - 2 * M) * w) / total);
    const xs = widths.map((_, c) => M + widths.slice(0, c).reduce((a, b) => a + b, 0));

    const drawRow = (cells: Cell[], opts: { head?: boolean; stripe?: boolean; strong?: boolean }) => {
      if (y - ROW < M + 18) {
        newPage();
        if (!opts.head) drawRow(table.header, { head: true });
      }
      if (opts.head) page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: NAVY });
      else if (opts.stripe) page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: STRIPE });
      for (let c = 0; c < cols; c++) {
        const f = opts.head || opts.strong ? bold : font;
        const text = fit(pdfSafe(cells[c]), f, SIZE, widths[c] - 8);
        const numeric = !opts.head && table.numeric?.includes(c);
        const tw = f.widthOfTextAtSize(text, SIZE);
        page.drawText(text, { x: numeric ? xs[c] + widths[c] - 4 - tw : xs[c] + 4, y: y - ROW + 5, size: SIZE, font: f, color: opts.head ? rgb(1, 1, 1) : NAVY });
      }
      y -= ROW;
      if (!opts.head) page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    };

    if (table.heading) {
      if (y - 40 < M + 18) newPage();
      page.drawText(pdfSafe(table.heading), { x: M, y: y - 12, size: 11, font: bold, color: NAVY });
      y -= 20;
    }
    drawRow(table.header, { head: true });
    table.rows.forEach((r, i) => drawRow(r, { stripe: i % 2 === 1 }));
    if (table.footer) drawRow(table.footer, { strong: true });
    y -= 14;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = pdfSafe(meta.pageLabel(i + 1, pages.length));
    p.drawText(label, { x: W - M - font.widthOfTextAtSize(label, 8), y: M - 14, size: 8, font, color: MUTE });
    p.drawText("AutoCare OS", { x: M, y: M - 14, size: 8, font, color: MUTE });
  });
  return Buffer.from(await doc.save());
}
