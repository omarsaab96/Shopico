export function matchesProductBarcode(product: {
  barcode?: string; originalBarcode?: string; variants?: { barcode?: string; isPublic?: boolean }[];
}, scanned: string, publicVariantsOnly = false) {
  const value = scanned.trim();
  if (!value) return false;
  const codes = /^0[0-9]{12}$/.test(value) ? [value, value.slice(1)] : /^[0-9]{12}$/.test(value) ? [value, `0${value}`] : [value];
  return [product.originalBarcode, product.barcode].some(code => code !== undefined && codes.includes(code))
    || Boolean(product.variants?.some(variant => (!publicVariantsOnly || variant.isPublic !== false) && variant.barcode !== undefined && codes.includes(variant.barcode)));
}
