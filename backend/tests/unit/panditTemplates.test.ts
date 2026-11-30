import { cardSvg, qrSvg, QrMatrix } from "../../src/modules/pandit/pandit.templates";

/** A small stand-in code: modules on a checkerboard. */
const qr: QrMatrix = { size: 21, get: (row, col) => (row + col) % 2 };

const content = {
  style: "classic" as const,
  showId: true,
  panditName: "Pandit Ramesh Tiwari",
  panditCode: "NSP-1042",
  siteLabel: "nityasamagri.in",
  qr,
  logoPng: Buffer.from("logo"),
};
const pngPage = { width: 360, height: 540, bleed: 0, safe: 0, rounded: true };

describe("qrSvg()", () => {
  it("draws every dark module, inside a quiet zone", () => {
    const svg = qrSvg(qr);
    expect(svg).toContain('viewBox="0 0 29 29"'); // 21 modules + 4 on each side
    expect((svg.match(/h1v1h-1z/g) ?? []).length).toBe(220); // the dark half of 21 × 21
  });
});

describe("cardSvg()", () => {
  it("shows the Pandit's name and, when asked, their ID", () => {
    expect(cardSvg(content, "card", pngPage)).toContain("Referral ID: NSP-1042");
    expect(cardSvg({ ...content, showId: false }, "card", pngPage)).not.toContain("Referral ID");
    expect(cardSvg(content, "card", pngPage)).toContain("Pandit Ramesh Tiwari");
  });

  it("can't be broken by a name with markup in it", () => {
    const svg = cardSvg({ ...content, panditName: 'Ram <script>"x"</script>' }, "card", pngPage);
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("Ram &lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  });

  it("uses each style's colours", () => {
    expect(cardSvg({ ...content, style: "navy" }, "card", pngPage)).toContain('fill="#071C42" stroke="#D6AF43"');
    expect(cardSvg({ ...content, style: "saffron" }, "card", pngPage)).toContain('fill="#FFF3E6" stroke="#F28C28"');
  });

  it("runs the colour to the edge for print and draws the border inside the trim", () => {
    const svg = cardSvg(content, "sticker", { width: 86, height: 86, bleed: 3, safe: 3, rounded: false });
    expect(svg).toContain('<rect width="86" height="86" fill="#FFFFFF"/>');
    expect(svg).toContain('<rect x="6" y="6" width="74" height="74"');
  });
});
