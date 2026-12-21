import { expect, test } from "vitest";
import jsQR from "jsqr";
import { parseReferralQr, referralLink, referralQrPath } from "../lib/referral";

test("accepts Shopico invitations and manually encoded codes", () => {
  expect(parseReferralQr(referralLink("AB12CD34EF56"))).toBe("AB12CD34EF56");
  expect(parseReferralQr(" ab12cd34ef56 ")).toBe("AB12CD34EF56");
});
test("rejects unrelated products, links and ambiguous invitation payloads", () => {
  for (const value of ["1234567890123", "random", "https://example.com/?referralCode=AB12CD34EF56", "shopico://products/register?referralCode=AB12CD34EF56", "shopico://auth/register?referralCode=bad", "shopico://auth/register?referralCode=AB12CD34EF56&referralCode=FFFFFFFFFFFF", "shopico://user@auth/register?referralCode=AB12CD34EF56"]) {
    expect(parseReferralQr(value)).toBeNull();
  }
});
test("the rendered QR decodes back to the registration invitation", () => {
  const code = "AB12CD34EF56";
  const qr = referralQrPath(code);
  const scale = 6;
  const width = qr.size * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const match of qr.path.matchAll(/M(\d+),(\d+)h1v1h-1z/g)) {
    const x = Number(match[1]) * scale, y = Number(match[2]) * scale;
    expect(x).toBeGreaterThanOrEqual(4 * scale); expect(y).toBeGreaterThanOrEqual(4 * scale);
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const offset = ((y + dy) * width + x + dx) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
    }
  }
  const decoded = jsQR(pixels, width, width);
  expect(decoded?.data).toBe(referralLink(code));
  expect(parseReferralQr(decoded!.data)).toBe(code);
});
