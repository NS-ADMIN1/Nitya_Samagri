// src/modules/pandit/qr.service.ts
//
// My QR Code and the files the API makes for a Pandit:
//   • the QR code (SVG) — always made here, from the Pandit's own Pandit ID,
//     so it can only ever point to their referral link
//   • the QR card as PNG (for WhatsApp) and print-ready PDF (A6 card, A5
//     poster or 80 mm sticker, with 3 mm bleed and crop marks)
//   • the payout statement (PDF)
//
// Layouts are in pandit.templates.ts. Packages: qrcode (the code itself),
// @resvg/resvg-js (SVG → PNG, with the fonts in backend/assets/fonts),
// pdfkit (PDFs). The print PDF holds the card as a 300 dpi image.
import fs from "fs";
import path from "path";
import { Types } from "mongoose";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { env } from "../../config/env";
import { PanditProfile } from "../../database/models/PanditProfile";
import { Payout } from "../../database/models/Payout";
import { ReferralScan } from "../../database/models/ReferralScan";
import { User } from "../../database/models/User";
import { AppError } from "../../utils/AppError";
import { hasRole } from "../../utils/roles";
import { istDateLabel } from "./commission.service";
import { customerOrderStats } from "./customers.service";
import { balancesFor } from "./ledger.service";
import { formatRupees, percentOf, referralUrl, round2 } from "./pandit.rules";
import { CardPage, CardStyle, cardSvg, drawStatement, QrMatrix, qrSvg } from "./pandit.templates";

// ── Assets ────────────────────────────────────────────────────────────

// backend/assets — the same distance from src/ and from dist/.
const ASSETS = path.resolve(__dirname, "../../../assets");
const FONTS = {
  regular: path.join(ASSETS, "fonts/Inter-Regular.otf"),
  semibold: path.join(ASSETS, "fonts/Inter-SemiBold.otf"),
  serif: path.join(ASSETS, "fonts/CrimsonText-SemiBold.ttf"),
};

const cache = new Map<string, Buffer>();
function asset(file: string): Buffer {
  let data = cache.get(file);
  if (!data) {
    data = fs.readFileSync(path.join(ASSETS, file));
    cache.set(file, data);
  }
  return data;
}

/** "nityasamagri.in" from STORE_URL. */
const siteLabel = () => new URL(env.STORE_URL).host.replace(/^www\./, "");

// ── The Pandit and their code ─────────────────────────────────────────

async function loadPandit(userId: string) {
  const [user, profile] = await Promise.all([
    User.findById(userId).select("name role roles").lean(),
    PanditProfile.findOne({ userId }).select("panditCode partnerStatus qrIssuedAt partnerSince createdAt").lean(),
  ]);
  if (!user || !hasRole(user, "pandit") || !profile?.panditCode) throw new AppError("Pandit profile not found", 404);
  return { name: user.name, code: profile.panditCode, profile };
}

/** The QR code for this Pandit: their referral link, marked as a QR scan. */
function qrMatrix(code: string): QrMatrix {
  return QRCode.create(referralUrl(env.STORE_URL, code, "qr"), { errorCorrectionLevel: "M" }).modules;
}

// ── My QR Code page ───────────────────────────────────────────────────

/** GET /pandit/qr — the link, and how the QR code and the link are each doing. */
export async function getQrInfo(userId: string) {
  const { name, code, profile } = await loadPandit(userId);
  const panditId = new Types.ObjectId(userId);

  const [customers, stats, scans] = await Promise.all([
    User.find({ referredBy: panditId }).select("referralSource").lean(),
    customerOrderStats(panditId),
    ReferralScan.countDocuments({ panditId }),
  ]);

  const bySource = {
    qr: { registered: 0, ordered: 0, successfulOrders: 0, commission: 0 },
    link: { registered: 0, ordered: 0, successfulOrders: 0, commission: 0 },
  };
  for (const c of customers) {
    const source = c.referralSource === "qr" ? bySource.qr : bySource.link;
    const s = stats.get(String(c._id));
    source.registered++;
    if (s && s.orders > 0) source.ordered++;
    source.successfulOrders += s?.delivered ?? 0;
    source.commission += s?.commission ?? 0;
  }
  const lifetime = bySource.qr.commission + bySource.link.commission;
  const view = (s: typeof bySource.qr, scanCount: number | null) => ({
    scans: scanCount,
    registered: s.registered,
    ordered: s.ordered,
    successfulOrders: s.successfulOrders,
    commission: round2(s.commission),
    commissionShare: percentOf(s.commission, lifetime),
  });

  return {
    panditCode: code,
    panditName: name,
    referralUrl: referralUrl(env.STORE_URL, code),
    issuedAt: profile.qrIssuedAt ?? profile.partnerSince ?? profile.createdAt,
    active: profile.partnerStatus === "active",
    stats: { qr: view(bySource.qr, scans), link: view(bySource.link, null) },
  };
}

/** GET /pandit/qr/code.svg */
export async function qrCodeSvg(userId: string): Promise<string> {
  const { code } = await loadPandit(userId);
  return qrSvg(qrMatrix(code));
}

// ── The card ──────────────────────────────────────────────────────────

export type PrintSize = "a6" | "a5" | "sticker";

/** Trim sizes in millimetres. */
const PRINT_SIZES: Record<PrintSize, { w: number; h: number; layout: "card" | "sticker"; label: string }> = {
  a6: { w: 105, h: 148, layout: "card", label: "A6 card · 105 × 148 mm" },
  a5: { w: 148, h: 210, layout: "card", label: "A5 poster · 148 × 210 mm" },
  sticker: { w: 80, h: 80, layout: "sticker", label: "Sticker · 80 × 80 mm" },
};

const BLEED_MM = 3;
const SAFE_MM = 3;
/** Space around the bleed for the crop marks. */
const SLUG_MM = 8;
const MARK_MM = 5;
const PRINT_DPI = 300;
const PNG_WIDTH = 1080;

const mmToPt = (mm: number) => (mm * 72) / 25.4;
const mmToPx = (mm: number) => Math.round((mm / 25.4) * PRINT_DPI);

/**
 * SVG → PNG. @resvg/resvg-js is a native package, so it is loaded on first
 * use: if it ever failed to load, only the PNG/PDF downloads would stop,
 * never the whole API.
 */
async function renderPng(svg: string, widthPx: number): Promise<Buffer> {
  const { Resvg } = await import("@resvg/resvg-js");
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: widthPx },
    font: { fontFiles: [FONTS.regular, FONTS.semibold, FONTS.serif], loadSystemFonts: false, defaultFontFamily: "Inter" },
  });
  return resvg.render().asPng();
}

async function cardContent(userId: string, style: CardStyle, showId: boolean) {
  const { name, code } = await loadPandit(userId);
  return {
    style,
    showId,
    panditName: name,
    panditCode: code,
    siteLabel: siteLabel(),
    qr: qrMatrix(code),
    logoPng: asset("brand/logo-mark.png"),
  };
}

/** GET /pandit/qr/card.png — the card as a 1080 px wide picture, ready for WhatsApp. */
export async function cardPng(userId: string, opts: { style: CardStyle; showId: boolean }): Promise<Buffer> {
  const content = await cardContent(userId, opts.style, opts.showId);
  const page: CardPage = { width: 360, height: 540, bleed: 0, safe: 0, rounded: true };
  return renderPng(cardSvg(content, "card", page), PNG_WIDTH);
}

/** Collect a pdfkit document into one Buffer. Call before drawing. */
function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

/** GET /pandit/qr/card.pdf — print-ready: 3 mm bleed, crop marks, card as a 300 dpi image. */
export async function cardPdf(userId: string, opts: { style: CardStyle; size: PrintSize; showId: boolean }): Promise<Buffer> {
  const content = await cardContent(userId, opts.style, opts.showId);
  const size = PRINT_SIZES[opts.size];

  // The artwork: trim size plus bleed on every side, in millimetres.
  const artW = size.w + BLEED_MM * 2;
  const artH = size.h + BLEED_MM * 2;
  const svg = cardSvg(content, size.layout, { width: artW, height: artH, bleed: BLEED_MM, safe: SAFE_MM, rounded: false });
  const png = await renderPng(svg, mmToPx(artW));

  const pageW = artW + SLUG_MM * 2;
  const pageH = artH + SLUG_MM * 2;
  const doc = new PDFDocument({
    size: [mmToPt(pageW), mmToPt(pageH)],
    margin: 0,
    info: { Title: `Nitya Samagri QR — ${content.panditCode}`, Author: "Nitya Samagri" },
  });
  const done = collect(doc);
  doc.registerFont("regular", FONTS.regular);

  doc.image(png, mmToPt(SLUG_MM), mmToPt(SLUG_MM), { width: mmToPt(artW), height: mmToPt(artH) });

  // Crop marks at the four trim corners, kept clear of the bleed.
  const trim = { left: SLUG_MM + BLEED_MM, top: SLUG_MM + BLEED_MM, right: SLUG_MM + BLEED_MM + size.w, bottom: SLUG_MM + BLEED_MM + size.h };
  const from = BLEED_MM; // gap between the trim and the mark
  doc.lineWidth(0.25).strokeColor("#000000");
  for (const x of [trim.left, trim.right]) {
    for (const y of [trim.top, trim.bottom]) {
      const outX = x === trim.left ? -1 : 1;
      const outY = y === trim.top ? -1 : 1;
      doc.moveTo(mmToPt(x + outX * from), mmToPt(y)).lineTo(mmToPt(x + outX * (from + MARK_MM)), mmToPt(y)).stroke();
      doc.moveTo(mmToPt(x), mmToPt(y + outY * from)).lineTo(mmToPt(x), mmToPt(y + outY * (from + MARK_MM))).stroke();
    }
  }

  doc.font("regular").fontSize(5.5).fillColor("#000000").text(
    `${content.panditCode} · ${size.label} · 3 mm bleed`,
    mmToPt(trim.left),
    mmToPt(pageH - SLUG_MM / 2 - 1),
    { width: mmToPt(size.w), align: "center", lineBreak: false }
  );

  doc.end();
  return done;
}

// ── Payout statement ──────────────────────────────────────────────────

const STATEMENT_ROWS = 500;

/** GET /pandit/payouts/statement — balances and every payout, as an A4 PDF. */
export async function statementPdf(userId: string): Promise<Buffer> {
  const { name, code } = await loadPandit(userId);
  const panditId = new Types.ObjectId(userId);
  const [money, payouts] = await Promise.all([
    balancesFor(panditId),
    Payout.find({ panditId }).sort({ createdAt: -1 }).limit(STATEMENT_ROWS).lean(),
  ]);

  const doc = new PDFDocument({
    size: "A4",
    margin: 40,
    bufferPages: true,
    info: { Title: `Payout statement — ${code}`, Author: "Nitya Samagri" },
  });
  const done = collect(doc);
  doc.registerFont("regular", FONTS.regular);
  doc.registerFont("semibold", FONTS.semibold);

  drawStatement(
    doc,
    {
      panditName: name,
      panditCode: code,
      generatedAt: new Date(),
      balances: { total: money.total, available: money.available, pending: money.pending, withdrawn: money.withdrawn, owed: money.owed },
      payouts: payouts.map((p) => ({
        date: p.createdAt,
        code: p.code,
        kind: p.kind,
        methodLabel: p.methodLabel,
        status: p.status,
        utr: p.utr,
        amount: p.amount,
      })),
    },
    { logoPng: asset("brand/logo-full.png"), money: formatRupees, date: (d) => istDateLabel(d), siteLabel: siteLabel() }
  );

  doc.end();
  return done;
}