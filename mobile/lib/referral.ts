import qrcode from "qrcode-generator";

export const normalizeReferralCode = (value: string) => value.trim().toUpperCase();
export const validReferralCode = (value: string) => /^[A-F0-9]{12}$/.test(value);
export const referralLink = (code: string) => `shopico://auth/register?referralCode=${encodeURIComponent(code)}`;

export const parseReferralQr = (value: string): string | null => {
  const raw = value.trim();
  const code = normalizeReferralCode(raw);
  if (validReferralCode(code)) return code;
  try {
    const url = new URL(raw);
    if (url.protocol !== "shopico:" || url.hostname !== "auth" || url.pathname !== "/register" || url.username || url.password || url.port) return null;
    const codes = url.searchParams.getAll("referralCode");
    if (codes.length !== 1) return null;
    const parsed = normalizeReferralCode(codes[0]);
    return validReferralCode(parsed) ? parsed : null;
  } catch { return null; }
};

export const referralQrPath = (code: string) => {
  const qr = qrcode(0, "M");
  qr.addData(referralLink(code));
  qr.make();
  const count = qr.getModuleCount();
  const cells: string[] = [];
  // Preserve a four-module quiet zone for reliable scanning.
  for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
    if (qr.isDark(row, col)) cells.push(`M${col + 4},${row + 4}h1v1h-1z`);
  }
  return { path: cells.join(""), size: count + 8 };
};
