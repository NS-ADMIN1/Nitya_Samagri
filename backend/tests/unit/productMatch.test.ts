import { compareSizes, searchWords, sizeKey, toAsciiDigits } from "../../src/modules/products/product.match.rules";

describe("sizeKey()", () => {
  it("groups the ways one weight is written", () => {
    const keys = ["1 KG", "1kg", "1 Kg.", "1000 g", "1000gm", "१ किलो"].map((label) => sizeKey(label).key);
    expect(new Set(keys)).toEqual(new Set(["1000g"]));
  });

  it("groups grams, litres and pieces", () => {
    expect(sizeKey("500 gm").key).toBe(sizeKey("500g").key);
    expect(sizeKey("1 ltr").key).toBe("1000ml");
    expect(sizeKey("1.5 L").key).toBe("1500ml");
    expect(sizeKey("200 ml")).toEqual({ key: "200ml", amount: 200, unit: "ml" });
    expect(sizeKey("20 sticks").key).toBe(sizeKey("20 pcs").key);
  });

  it("keeps a label that isn't a number and a unit as tidy text", () => {
    expect(sizeKey("Family Pack")).toEqual({ key: "familypack", amount: null, unit: null });
    expect(sizeKey("Pack of 2").key).toBe("packof2");
  });
});

describe("compareSizes()", () => {
  it("puts weights first, smallest first, then volumes, then other labels", () => {
    const labels = ["Small", "1 L", "5 kg", "200 g", "500 ml", "1 kg"];
    const sorted = labels.map(sizeKey).sort(compareSizes).map((s) => s.key);
    expect(sorted).toEqual(["200g", "1000g", "5000g", "500ml", "1000ml", "small"]);
  });
});

describe("searchWords()", () => {
  it("drops sizes, numbers and filler words", () => {
    expect(searchWords("Desi ghee 1 kg")).toEqual(["desi", "ghee"]);
    expect(searchWords("2 pkt Agarbatti 100g")).toEqual(["agarbatti"]);
    expect(searchWords("Kapoor ka packet")).toEqual(["kapoor"]);
  });

  it("keeps Hindi words whole", () => {
    expect(searchWords("सरसों का तेल")).toEqual(["सरसों", "तेल"]);
  });

  it("turns Hindi digits into 0-9", () => {
    expect(toAsciiDigits("१२५ ग्राम")).toBe("125 ग्राम");
  });
});
