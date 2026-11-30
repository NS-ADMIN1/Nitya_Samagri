// src/modules/pandit/pandit.templates.ts
//
// Layouts for the files the API draws for a Pandit. No database here and no
// drawing library at run time — just the shapes, so qr.service.ts can turn
// them into SVG, PNG and PDF.
//
//   • qrSvg()       — the bare QR code (the dashboard preview)
//   • cardSvg()     — the QR card, matching the dashboard's preview
//                     (components/qr/QrPoster.tsx): portrait card or square sticker
//   • drawStatement — the payout statement, drawn with pdfkit
//
// Fonts are named by family ("Inter", "Crimson Text"); the files are in
// backend/assets/fonts and are handed to the renderer, so nothing depends on
// the server's own fonts.

// ── Brand ─────────────────────────────────────────────────────────────

export const BRAND = {
  navy: "#071C42",
  gold: "#D6AF43",
  saffron: "#F28C28",
  saffronSoft: "#FFF3E6",
  mist: "#F1F2F4",
  line: "#E4E5E8",
  slate: "#4A5470",
  white: "#FFFFFF",
};

export type CardStyle = "classic" | "navy" | "saffron";

const CARD_STYLES: Record<CardStyle, { bg: string; border: string; text: string; accent: string }> = {
  classic: { bg: BRAND.white, border: BRAND.gold, text: BRAND.navy, accent: BRAND.gold },
  navy: { bg: BRAND.navy, border: BRAND.gold, text: BRAND.white, accent: BRAND.gold },
  saffron: { bg: BRAND.saffronSoft, border: BRAND.saffron, text: BRAND.navy, accent: BRAND.saffron },
};

const SERIF = "Crimson Text";
const SANS = "Inter";

/** The parts of a QR code the layouts need (qrcode's BitMatrix fits this). */
export interface QrMatrix {
  size: number;
  get(row: number, col: number): number;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Path data drawing every dark module, one unit per module (scale it with a transform). */
function qrModulesPath(m: QrMatrix): string {
  const parts: string[] = [];
  for (let row = 0; row < m.size; row++) {
    for (let col = 0; col < m.size; col++) {
      if (m.get(row, col)) parts.push(`M${col} ${row}h1v1h-1z`);
    }
  }
  return parts.join("");
}

/** The QR code on its own: navy on white, with the standard quiet zone. */
export function qrSvg(m: QrMatrix, quiet = 4): string {
  const n = m.size + quiet * 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * 8}" height="${n * 8}" shape-rendering="crispEdges">` +
    `<rect width="${n}" height="${n}" fill="${BRAND.white}"/>` +
    `<path transform="translate(${quiet} ${quiet})" fill="${BRAND.navy}" d="${qrModulesPath(m)}"/>` +
    `</svg>`
  );
}

// ── QR card ───────────────────────────────────────────────────────────

export interface CardContent {
  style: CardStyle;
  showId: boolean;
  panditName: string;
  panditCode: string;
  /** Shown in the footer, e.g. "nityasamagri.in". */
  siteLabel: string;
  qr: QrMatrix;
  /** The NS monogram (PNG). */
  logoPng: Buffer;
}

/**
 * The drawing area. For the PNG the card is the whole picture (rounded,
 * with a border). For print, width/height include `bleed` on every side:
 * the colour runs to the edge and the border sits inside the trim.
 */
export interface CardPage {
  width: number;
  height: number;
  bleed: number;
  /** Extra space between the trim and the border, for print. */
  safe: number;
  rounded: boolean;
}

// Design sizes (the dashboard preview is 340 px wide; these match its proportions).
const CARD_W = 360;
const CARD_H = 540;
const STICKER = 360;

/** Width of "NITYA SAMAGRI" (Crimson Text SemiBold 17, spacing 1.7) — measured once from the font file. */
const BRAND_TEXT_W = 154;

/** A font size that keeps a name on one line inside `maxWidth`. */
function fitSize(text: string, preferred: number, maxWidth: number, emPerChar = 0.5): number {
  const needed = text.length * emPerChar * preferred;
  return needed <= maxWidth ? preferred : Math.max(10, Math.floor((maxWidth / (text.length * emPerChar)) * 10) / 10);
}

function header(c: CardContent, colors: (typeof CARD_STYLES)[CardStyle], centerX: number, top: number): string {
  // logo pill + "NITYA SAMAGRI / SINCE 2026", centred as one group
  const pillW = 42;
  const pillH = 30;
  const gap = 10;
  const groupW = pillW + gap + BRAND_TEXT_W;
  const x = centerX - groupW / 2;
  const logo = `data:image/png;base64,${c.logoPng.toString("base64")}`;
  return (
    `<rect x="${x}" y="${top}" width="${pillW}" height="${pillH}" rx="8" fill="${BRAND.white}"/>` +
    `<image href="${logo}" x="${x + 4}" y="${top + 4}" width="${pillW - 8}" height="${pillH - 8}" preserveAspectRatio="xMidYMid meet"/>` +
    `<text x="${x + pillW + gap}" y="${top + 15}" font-family="${SERIF}" font-weight="600" font-size="17" letter-spacing="1.7" fill="${colors.text}">NITYA SAMAGRI</text>` +
    `<text x="${x + pillW + gap}" y="${top + 28}" font-family="${SANS}" font-size="9.5" letter-spacing="1.9" fill="${colors.text}" fill-opacity="0.8">SINCE 2026</text>`
  );
}

/** Clear space around the code inside its white box, in modules (scanners need some on every side). */
const QUIET_MODULES = 3;

function qrBox(c: CardContent, x: number, y: number, size: number): string {
  const scale = size / (c.qr.size + QUIET_MODULES * 2);
  const padding = scale * QUIET_MODULES;
  return (
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="14" fill="${BRAND.white}"/>` +
    `<path transform="translate(${x + padding} ${y + padding}) scale(${scale})" fill="${BRAND.navy}" shape-rendering="crispEdges" d="${qrModulesPath(c.qr)}"/>`
  );
}

/** The portrait card, in design units (360 × 540). */
function cardBody(c: CardContent): string {
  const s = CARD_STYLES[c.style];
  const cx = CARD_W / 2;
  const nameSize = fitSize(c.panditName, 24, CARD_W - 48);
  return (
    header(c, s, cx, 22) +
    `<rect x="${cx - 32}" y="66" width="64" height="2.5" rx="1.25" fill="${s.accent}"/>` +
    `<text x="${cx}" y="104" text-anchor="middle" font-family="${SERIF}" font-weight="600" font-size="26" fill="${s.text}">Scan to Shop with</text>` +
    `<text x="${cx}" y="134" text-anchor="middle" font-family="${SERIF}" font-weight="600" font-size="26" fill="${s.text}">Nitya Samagri</text>` +
    qrBox(c, cx - 118, 152, 236) +
    `<text x="${cx}" y="420" text-anchor="middle" font-family="${SANS}" font-size="11" letter-spacing="1.4" fill="${s.text}" fill-opacity="0.8">RECOMMENDED BY</text>` +
    `<text x="${cx}" y="450" text-anchor="middle" font-family="${SERIF}" font-weight="600" font-size="${nameSize}" fill="${s.text}">${esc(c.panditName)}</text>` +
    (c.showId
      ? `<text x="${cx}" y="474" text-anchor="middle" font-family="${SANS}" font-weight="600" font-size="13" letter-spacing="0.8" fill="${s.text}">Referral ID: ${esc(c.panditCode)}</text>`
      : "") +
    `<line x1="24" y1="496" x2="${CARD_W - 24}" y2="496" stroke="${s.accent}" stroke-width="1" stroke-dasharray="4 3"/>` +
    `<text x="${cx}" y="519" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${s.text}" fill-opacity="0.9">Daily pooja essentials, delivered · ${esc(c.siteLabel)}</text>`
  );
}

/** The square sticker, in design units (360 × 360). */
function stickerBody(c: CardContent): string {
  const s = CARD_STYLES[c.style];
  const cx = STICKER / 2;
  const line = `Recommended by ${c.panditName}`;
  return (
    qrBox(c, cx - 110, 18, 220) +
    `<text x="${cx}" y="268" text-anchor="middle" font-family="${SERIF}" font-weight="600" font-size="22" fill="${s.text}">Scan to Shop with Nitya Samagri</text>` +
    `<text x="${cx}" y="294" text-anchor="middle" font-family="${SANS}" font-size="${fitSize(line, 13, STICKER - 40, 0.53)}" fill="${s.text}">${esc(line)}</text>` +
    (c.showId
      ? `<text x="${cx}" y="315" text-anchor="middle" font-family="${SANS}" font-weight="600" font-size="12" letter-spacing="0.8" fill="${s.text}">Referral ID: ${esc(c.panditCode)}</text>`
      : "") +
    `<text x="${cx}" y="340" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${s.text}" fill-opacity="0.85">${esc(c.siteLabel)}</text>`
  );
}

/** The whole card or sticker as one SVG, filling `page`. */
export function cardSvg(c: CardContent, layout: "card" | "sticker", page: CardPage): string {
  const s = CARD_STYLES[c.style];
  const designW = layout === "card" ? CARD_W : STICKER;
  const designH = layout === "card" ? CARD_H : STICKER;

  // The border frame, and the content fitted and centred inside it.
  const inset = page.bleed + page.safe;
  const frameW = page.width - inset * 2;
  const frameH = page.height - inset * 2;
  const stroke = Math.max(frameW / designW, 0.0001) * 2;
  const radius = (frameW / designW) * 18;
  const scale = Math.min(frameW / designW, frameH / designH);
  const ox = inset + (frameW - designW * scale) / 2;
  const oy = inset + (frameH - designH * scale) / 2;

  const background = page.rounded
    ? `<rect x="${stroke / 2}" y="${stroke / 2}" width="${page.width - stroke}" height="${page.height - stroke}" rx="${radius}" fill="${s.bg}" stroke="${s.border}" stroke-width="${stroke}"/>`
    : `<rect width="${page.width}" height="${page.height}" fill="${s.bg}"/>` +
      `<rect x="${inset}" y="${inset}" width="${frameW}" height="${frameH}" rx="${radius}" fill="none" stroke="${s.border}" stroke-width="${stroke}"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}">` +
    background +
    `<g transform="translate(${ox} ${oy}) scale(${scale})">${layout === "card" ? cardBody(c) : stickerBody(c)}</g>` +
    `</svg>`
  );
}

// ── Payout statement ──────────────────────────────────────────────────

export interface StatementData {
  panditName: string;
  panditCode: string;
  generatedAt: Date;
  balances: { total: number; available: number; pending: number; withdrawn: number; owed: number };
  payouts: {
    date: Date;
    code: string;
    kind: "scheduled" | "withdrawal";
    methodLabel: string;
    status: "processing" | "processed" | "rejected";
    utr?: string;
    amount: number;
  }[];
}

export interface StatementFonts {
  regular: string;
  semibold: string;
}

const PAYOUT_STATUS_LABEL = { processing: "Processing", processed: "Sent", rejected: "Rejected" } as const;

/**
 * Draw the statement on an A4 pdfkit document (margin 40, bufferPages: true).
 * `money` and `date` format amounts and dates the same way as the dashboard.
 */
export function drawStatement(
  doc: PDFKit.PDFDocument,
  data: StatementData,
  opts: { logoPng: Buffer; money: (n: number) => string; date: (d: Date) => string; siteLabel: string }
): void {
  const left = 40;
  const right = doc.page.width - 40;
  const width = right - left;
  const bottom = doc.page.height - 60;

  // Header
  doc.image(opts.logoPng, left, 36, { height: 34 });
  doc.font("semibold").fontSize(17).fillColor(BRAND.navy).text("Payout statement", left, 40, { width, align: "right" });
  doc.font("regular").fontSize(9).fillColor(BRAND.slate).text(`Generated ${opts.date(data.generatedAt)}`, left, 62, { width, align: "right" });

  doc.moveTo(left, 84).lineTo(right, 84).lineWidth(1).strokeColor(BRAND.gold).stroke();

  doc.font("semibold").fontSize(13).fillColor(BRAND.navy).text(data.panditName, left, 98, { width });
  doc.font("regular").fontSize(9.5).fillColor(BRAND.slate).text(`Pandit ID: ${data.panditCode}`, left, 116, { width });

  // Summary boxes
  const boxes: [string, number][] = [
    ["Total earned", data.balances.total],
    ["Paid to you", data.balances.withdrawn],
    ["Available now", data.balances.available],
    ["Pending approval", data.balances.pending],
  ];
  const gap = 10;
  const boxW = (width - gap * 3) / 4;
  boxes.forEach(([label, value], i) => {
    const x = left + i * (boxW + gap);
    doc.roundedRect(x, 140, boxW, 52, 6).fill(BRAND.mist);
    doc.font("regular").fontSize(8.5).fillColor(BRAND.slate).text(label, x + 10, 149, { width: boxW - 20 });
    doc.font("semibold").fontSize(13).fillColor(BRAND.navy).text(opts.money(value), x + 10, 166, { width: boxW - 20 });
  });

  let y = 206;
  if (data.balances.owed > 0) {
    doc.font("regular").fontSize(9).fillColor(BRAND.slate).text(
      `${opts.money(data.balances.owed)} was taken back after a return and comes off your next payout.`,
      left,
      y,
      { width }
    );
    y += 18;
  }

  // Payouts table
  const cols: { label: string; w: number; align?: "right" }[] = [
    { label: "Date", w: 64 },
    { label: "Payout", w: 78 },
    { label: "Type", w: 62 },
    { label: "Sent to", w: 108 },
    { label: "Status", w: 60 },
    { label: "Bank ref.", w: 73 },
    { label: "Amount", w: 70, align: "right" },
  ];
  const tableHeader = (top: number) => {
    doc.rect(left, top, width, 22).fill(BRAND.mist);
    let x = left;
    doc.font("semibold").fontSize(8.5).fillColor(BRAND.slate);
    for (const col of cols) {
      doc.text(col.label, x + 6, top + 7, { width: col.w - 12, align: col.align ?? "left", lineBreak: false });
      x += col.w;
    }
    return top + 22;
  };

  y += 8;
  doc.font("semibold").fontSize(11).fillColor(BRAND.navy).text("Payouts", left, y, { width });
  y = tableHeader(y + 20);

  if (!data.payouts.length) {
    doc.font("regular").fontSize(9.5).fillColor(BRAND.slate).text("No payouts yet.", left + 6, y + 10, { width });
  }

  for (const p of data.payouts) {
    if (y + 22 > bottom) {
      doc.addPage();
      y = tableHeader(40);
    }
    const cells = [
      opts.date(p.date),
      p.code,
      p.kind === "scheduled" ? "Monthly" : "Withdrawal",
      p.methodLabel,
      PAYOUT_STATUS_LABEL[p.status],
      p.utr ?? "—",
      opts.money(p.amount),
    ];
    let x = left;
    doc.font("regular").fontSize(8.5).fillColor(BRAND.navy);
    cells.forEach((text, i) => {
      doc.text(text, x + 6, y + 7, { width: cols[i].w - 12, height: 11, align: cols[i].align ?? "left", ellipsis: true });
      x += cols[i].w;
    });
    doc.moveTo(left, y + 22).lineTo(right, y + 22).lineWidth(0.5).strokeColor(BRAND.line).stroke();
    y += 22;
  }

  // Footer on every page (inside the bottom margin, which pdfkit would
  // otherwise treat as "page full" and start a new page)
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    doc.page.margins.bottom = 0;
    doc.font("regular").fontSize(8).fillColor(BRAND.slate).text(
      `Nitya Samagri · ${opts.siteLabel} · Page ${i + 1} of ${pages.count}`,
      left,
      doc.page.height - 40,
      { width, align: "center", lineBreak: false }
    );
  }
}
