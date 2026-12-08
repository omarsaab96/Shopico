// UPC-A is sometimes reported by cameras as EAN-13 with a leading zero.
export const productBarcodeFilter = (barcode: string, publicVariantsOnly = false) => {
  const value = String(barcode).trim();
  if (!value || value.length > 256) throw { status: 400, message: "Invalid barcode" };
  const values = /^0[0-9]{12}$/.test(value) ? [value, value.slice(1)] : /^[0-9]{12}$/.test(value) ? [value, `0${value}`] : [value];
  return { $or: [
    { originalBarcode: { $in: values } },
    { barcode: { $in: values } },
    publicVariantsOnly
      ? { variants: { $elemMatch: { barcode: { $in: values }, isPublic: { $ne: false } } } }
      : { "variants.barcode": { $in: values } },
  ] };
};
