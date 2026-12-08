import { expect, test } from "vitest";
import { matchesProductBarcode } from "../lib/barcodeMatch";

test("barcode results require an exact actual, legacy, or permitted variant match", () => {
  expect(matchesProductBarcode({ originalBarcode: "6281103290336" }, "6281103290336", true)).toBe(true);
  expect(matchesProductBarcode({ barcode: "008.000.013" }, "008.000.013", true)).toBe(true);
  expect(matchesProductBarcode({ originalBarcode: "6281103290336" }, "628110", true)).toBe(false);
  expect(matchesProductBarcode({ barcode: "008.000.014" }, "008.000.013", true)).toBe(false);
  const product = { variants: [{ barcode: "PRIVATE", isPublic: false }] };
  expect(matchesProductBarcode(product, "PRIVATE", true)).toBe(false);
  expect(matchesProductBarcode(product, "PRIVATE")).toBe(true);
  expect(matchesProductBarcode({}, "")).toBe(false);
});
test("camera UPC and EAN representations are equivalent without dropping arbitrary leading zeros", () => {
  expect(matchesProductBarcode({ originalBarcode: "012345678905" }, "0012345678905")).toBe(true);
  expect(matchesProductBarcode({ originalBarcode: "0012345678905" }, "012345678905")).toBe(true);
  expect(matchesProductBarcode({ originalBarcode: "000123" }, "123")).toBe(false);
});
