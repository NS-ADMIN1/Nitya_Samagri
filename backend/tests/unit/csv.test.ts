import { csvCell, toCsv } from "../../src/utils/csv";

describe("csvCell()", () => {
  it("stops spreadsheet formulas from running", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+91 98765")).toBe("'+91 98765");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-x")).toBe("'-x");
  });

  it("keeps numbers as numbers, negative ones included", () => {
    expect(csvCell(-50)).toBe("-50");
    expect(csvCell(44.95)).toBe("44.95");
    expect(csvCell(Number.NaN)).toBe("");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
  });

  it("writes empty cells for missing values", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
});

describe("toCsv()", () => {
  it("starts with a byte-order mark so Excel reads ₹ and Hindi", () => {
    const csv = toCsv(
      [
        { label: "Order", value: (r: { id: string; amount: number }) => r.id },
        { label: "Commission (₹)", value: (r: { id: string; amount: number }) => r.amount },
      ],
      [{ id: "NS-20261124-0001", amount: 44.95 }]
    );
    expect(csv).toBe("﻿Order,Commission (₹)\r\nNS-20261124-0001,44.95\r\n");
  });
});
