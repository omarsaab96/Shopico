import { unitLabel } from "../utils/productUnits";
import ItemPicker from "../components/ItemPicker";
import ModalSurface from "../components/ModalSurface";
import { useEffect, useId, useRef, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import Card from "../components/Card";
import ImageEditorModal from "../components/ImageEditorModal";
import type { Category, Currency, Product, ProductImage, ProductVariant } from "../types/api";
import { unpublishProductsWithoutImages, bulkUpdateProductCategories, bulkUpdateProductPrices, deleteProduct, fetchCategories, fetchCurrencies, fetchProductsAdmin, getImageKitAuth, importProductsFromExcel, previewProductsImport, saveProduct } from "../api/client";
import type { HasImageFilter } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { usePermissions } from "../hooks/usePermissions";
import { useBranch } from "../context/BranchContext";
import { confirmDelete } from "../utils/confirm";
import { confirmAction } from "../utils/confirmation";

const uploadUrl = import.meta.env.VITE_IMAGEKIT_UPLOAD_URL;
const NO_CATEGORY_FILTER = "__no_category__";
type ProductVariantDraft = ProductVariant & { attributeText?: string };

const getCurrencySymbol = (currency: Currency, lang: "en" | "ar", t: (key: string) => string) => {
  const symbol = currency.symbol as Currency["symbol"] | string;
  const en = typeof symbol === "string" ? symbol : symbol.en;
  const localized = typeof symbol === "string" ? "" : symbol[lang];
  if (lang === "ar" && (!localized || localized.toLowerCase() === en.toLowerCase())) {
    const key = `currencySymbol.${en.toUpperCase()}`;
    const translated = t(key);
    if (translated !== key) return translated;
  }
  return localized || en;
};

const formatCurrencyAmount = (amount: number, currency: Currency, lang: "en" | "ar", t: (key: string) => string) => {
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${getCurrencySymbol(currency, lang, t)}`;
};

const ProductsPage = () => {
  const priceFormId = useId();
  const [unpublishing, setUnpublishing] = useState(false);
  const unpublishPending = useRef(false);
  const [unpublishResult, setUnpublishResult] = useState<number | null>(null);
  const [unpublishError, setUnpublishError] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [draft, setDraft] = useState<Partial<Product>>({ images: [] });
  const [uploadingNew, setUploadingNew] = useState(false);
  const [newSaving, setNewSaving] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterHasImage, setFilterHasImage] = useState<"" | HasImageFilter>("");
  const [filterIsAvailable, setFilterIsAvailable] = useState<"" | "true" | "false">("");
  const [filterIsPublic, setFilterIsPublic] = useState<"" | "true" | "false">("");
  const [filterIsFeatured, setFilterIsFeatured] = useState<"" | "true" | "false">("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<Product>>({});
  const [editUploadingId, setEditUploadingId] = useState<string | null>(null);
  const [imageEditor, setImageEditor] = useState<{ file: File; target: "new" | "edit" | "variant"; productId?: string; variantIndex?: number } | null>(null);
  const [formError, setFormError] = useState("");
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editTab, setEditTab] = useState<"details" | "categories" | "variants">("details");
  const [newVariant, setNewVariant] = useState<ProductVariantDraft>({ attributes: {}, images: [], isAvailable: true, isPublic: true });
  const [variantError, setVariantError] = useState("");

  const [categorySearch, setCategorySearch] = useState("");
  const [editCategorySearch, setEditCategorySearch] = useState("");
  const [selectedProductsById, setSelectedProductsById] = useState<Record<string, Product>>({});
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [bulkCategorySearch, setBulkCategorySearch] = useState("");
  const [bulkCategoryIds, setBulkCategoryIds] = useState<string[]>([]);
  const [bulkCategoryStep, setBulkCategoryStep] = useState<"select" | "confirm">("select");
  const [bulkCategorySaving, setBulkCategorySaving] = useState(false);
  const [bulkCategoryError, setBulkCategoryError] = useState("");
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteProduct, setPromoteProduct] = useState<Product | null>(null);
  const [promotePrice, setPromotePrice] = useState("");
  const [promoteMarketValue, setPromoteMarketValue] = useState("");
  const [useMarketValue, setUseMarketValue] = useState(false);
  const [promoteActive, setPromoteActive] = useState(true);
  const [promoteSaving, setPromoteSaving] = useState(false);
  const [promoteError, setPromoteError] = useState("");
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [priceMode, setPriceMode] = useState<"INCREASE" | "DISCOUNT">("INCREASE");
  const [priceAmountType, setPriceAmountType] = useState<"FIXED" | "PERCENT">("FIXED");
  const [priceAmount, setPriceAmount] = useState("");
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceError, setPriceError] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSaving, setImportSaving] = useState(false);
  const [importPreviewLoading, setImportPreviewLoading] = useState(false);
  const [importError, setImportError] = useState("");
  const [importResult, setImportResult] = useState<{ created: number; updated: number; skipped: number; total: number } | null>(null);
  const [importDragActive, setImportDragActive] = useState(false);
  const [importShowOnlyChanges, setImportShowOnlyChanges] = useState(true);
  const [importVisibleRows, setImportVisibleRows] = useState(100);
  useEffect(() => { setImportVisibleRows(100); }, [importFile, importShowOnlyChanges]);
  const [importPreview, setImportPreview] = useState<{
    preview: {
      barcode: string;
      originalBarcode?: string;
      previousOriginalBarcode?: string;
      name: string;
      price: number | null;
      unit?: "piece" | "g" | "ml";
      unitLabel?: string;
      sourceUnit?: string;
      previousUnit?: "piece" | "g" | "ml";
      previousUnitLabel?: string;
      hasStock: boolean;
      action: string;
      reason?: string;
      reasonDetail?: string;
      previousName?: string;
      previousPrice?: number;
      previousHasStock?: boolean;
    }[];
    created: number; updated: number; skipped: number; total: number;
  } | null>(null);
  const [importPreviewProgress, setImportPreviewProgress] = useState(0);
  const [importPreviewLoaded, setImportPreviewLoaded] = useState(0);
  const [importPreviewTotal, setImportPreviewTotal] = useState(0);
  const [importPreviewStage, setImportPreviewStage] = useState<"upload" | "processing" | null>(null);
  const importPreviewAbortRef = useRef<AbortController | null>(null);
  const importPreviewTimerRef = useRef<number | null>(null);
  const { t, lang } = useI18n();
  const { selectedBranchId } = useBranch();
  const currentBranchId = useRef(selectedBranchId);
  currentBranchId.current = selectedBranchId;
  const { can } = usePermissions();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const canManage = can("products:manage");
  const canUpload = canManage;
  const canImport = can("products:import");
  const selectedProducts = Object.values(selectedProductsById);
  const selectedProductIds = selectedProducts.map((product) => product._id);
  const pageSelectionCount = products.filter((product) => selectedProductsById[product._id]).length;
  const allPageProductsSelected = products.length > 0 && pageSelectionCount === products.length;
  const somePageProductsSelected = pageSelectionCount > 0 && !allPageProductsSelected;

  const creatingProduct = showNewModal;
  const productDraft = creatingProduct ? draft : editDraft;
  const setProductDraft = creatingProduct ? setDraft : setEditDraft;
  const productSaving = creatingProduct ? newSaving : editSaving;
  const productUploading = creatingProduct ? uploadingNew : Boolean(editUploadingId);
  const productError = creatingProduct ? formError : editError;
  const setProductError = creatingProduct ? setFormError : setEditError;
  const productCategorySearch = creatingProduct ? categorySearch : editCategorySearch;
  const setProductCategorySearch = creatingProduct ? setCategorySearch : setEditCategorySearch;

  const getFilterParams = () => ({
    q: searchTerm.trim() || undefined,
    category: filterCategory || undefined,
    hasImage: filterHasImage || undefined,
    isAvailable: filterIsAvailable === "" ? undefined : filterIsAvailable === "true",
    isPublic: filterIsPublic === "" ? undefined : filterIsPublic === "true",
    isFeatured: filterIsFeatured === "" ? undefined : filterIsFeatured === "true",
    includeUnavailable: true,
  });

  const loadProducts = async (
    params?: { q?: string; category?: string; hasImage?: HasImageFilter; isPublic?: boolean; isAvailable?: boolean; isFeatured?: boolean; includeUnavailable?: boolean },
    nextPage?: number,
    nextLimit?: number
  ) => {
    try {
      setPageLoading(true);
      const currentPage = nextPage ?? page;
      const currentLimit = nextLimit ?? limit;
      const data = await fetchProductsAdmin({ ...params, includeUnavailable: true, page: currentPage, limit: currentLimit });
      setProducts(data.items);
      setTotal(data.total);
      setHasMore(data.hasMore);
      setPage(data.page);
      setLimit(data.limit);
    } catch (err) {
      console.error(err);
    } finally {
      setPageLoading(false);
    }
  };

  const load = () => {
    loadProducts(getFilterParams(), 1, limit);
    fetchCategories().then(setCategories).catch(console.error);
    fetchCurrencies().then(setCurrencies).catch(() => setCurrencies([]));
  };

  useEffect(() => {
    if (!selectedBranchId) return;
    load();
  }, [selectedBranchId]);

  const unpublishWithoutImages = async () => {
    if (!canManage || !selectedBranchId || unpublishing || unpublishPending.current) return;
    unpublishPending.current = true;
    try {
      if (!await confirmAction({
        title: t("unpublishWithoutImages"),
        message: t("confirmUnpublishWithoutImages"),
        confirmLabel: t("unpublishWithoutImages"),
        cancelLabel: t("cancel"),
      })) return;
      if (currentBranchId.current !== selectedBranchId) return;
      setUnpublishing(true);
      setUnpublishResult(null);
      setUnpublishError("");
      const result = await unpublishProductsWithoutImages();
      setUnpublishResult(result.modifiedCount);
      setSelectedProductsById({});
      await loadProducts(getFilterParams(), 1, limit);
    } catch (error: any) {
      setUnpublishError(error?.response?.data?.message || t("unpublishWithoutImagesFailed"));
    } finally {
      unpublishPending.current = false;
      setUnpublishing(false);
    }
  };

  const applyFilters = () => {
    loadProducts(getFilterParams(), 1, limit);
  };

  const resetFilters = () => {
    setSearchTerm("");
    setFilterCategory("");
    setFilterHasImage("");
    setFilterIsPublic("");
    setFilterIsFeatured("");
    setFilterIsAvailable("");
    loadProducts({ includeUnavailable: true }, 1, limit);
  };

  const openNewModal = () => {
    if (!canManage) return;
    setDraft({ images: [], categories: [], variants: [], isAvailable: true, isPublic: true });
    setFormError("");
    setCategorySearch("");
    setEditTab("details");
    setNewVariant({ attributes: {}, images: [], isAvailable: true, isPublic: true });
    setVariantError("");
    setShowNewModal(true);
  };

  const closeNewModal = () => {
    if (newSaving || uploadingNew) return;
    setShowNewModal(false);
  };

  const openPriceModal = () => {
    if (!canManage) return;
    setPriceMode("INCREASE");
    setPriceAmountType("FIXED");
    setPriceAmount("");
    setPriceError("");
    setShowPriceModal(true);
  };

  const closePriceModal = () => {
    if (priceSaving) return;
    setShowPriceModal(false);
  };

  const toggleProductSelection = (product: Product) => {
    setSelectedProductsById((prev) => {
      const next = { ...prev };
      if (next[product._id]) {
        delete next[product._id];
      } else {
        next[product._id] = product;
      }
      return next;
    });
  };

  const togglePageSelection = () => {
    setSelectedProductsById((prev) => {
      const next = { ...prev };
      if (allPageProductsSelected) {
        products.forEach((product) => {
          delete next[product._id];
        });
      } else {
        products.forEach((product) => {
          next[product._id] = product;
        });
      }
      return next;
    });
  };

  const clearProductSelection = () => {
    setSelectedProductsById({});
  };

  const openBulkCategoryModal = () => {
    if (!canManage || selectedProductIds.length === 0) return;
    setBulkCategoryIds([]);
    setBulkCategorySearch("");
    setBulkCategoryStep("select");
    setBulkCategoryError("");
    setShowBulkCategoryModal(true);
  };

  const closeBulkCategoryModal = () => {
    if (bulkCategorySaving) return;
    setShowBulkCategoryModal(false);
  };

  const openImportModal = () => {
    if (!canImport) return;
    setImportFile(null);
    setImportError("");
    setImportResult(null);
    setImportPreview(null);
    setImportSaving(false);
    setImportPreviewLoading(false);
    setImportDragActive(false);
    setImportPreviewProgress(0);
    setImportPreviewLoaded(0);
    setImportPreviewTotal(0);
    setImportPreviewStage(null);
    setImportShowOnlyChanges(true);
    importPreviewAbortRef.current?.abort();
    importPreviewAbortRef.current = null;
    setShowImportModal(true);
  };

  const closeImportModal = () => {
    if (importSaving) return;
    importPreviewAbortRef.current?.abort();
    importPreviewAbortRef.current = null;
    setShowImportModal(false);
  };

  const submitImport = async () => {
    if (!importFile) {
      setImportError(t("selectFile"));
      return;
    }
    setImportSaving(true);
    setImportError("");
    try {
      const result = await importProductsFromExcel(importFile);
      setImportResult(result);
      load();
      setShowImportModal(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Import failed";
      setImportError(msg);
    } finally {
      setImportSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const getPageList = () => {
    if (totalPages <= 10) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const result: Array<number | "..."> = [];
    if (page < 5) {
      for (let i = 1; i <= 5; i += 1) result.push(i);
      result.push("...");
      result.push(totalPages - 1, totalPages);
      return result;
    }
    if (page > totalPages - 4) {
      result.push(1, 2);
      result.push("...");
      for (let i = totalPages - 4; i <= totalPages; i += 1) result.push(i);
      return result;
    }
    result.push(1, 2);
    result.push("...");
    result.push(page - 1, page, page + 1);
    result.push("...");
    result.push(totalPages - 1, totalPages);
    return result;
  };

  const loadImportPreview = async (file: File) => {
    importPreviewAbortRef.current?.abort();
    const controller = new AbortController();
    importPreviewAbortRef.current = controller;
    let wasCanceled = false;
    setImportPreviewLoading(true);
    setImportError("");
    setImportPreviewProgress(0);
    setImportPreviewLoaded(0);
    setImportPreviewTotal(file.size);
    setImportPreviewStage("upload");
    try {
      const preview = await previewProductsImport(file, controller.signal, ({ percent, loaded, total }) => {
        setImportPreviewProgress(Math.min(70, Math.round(percent * 0.7)));
        setImportPreviewLoaded(Math.min(file.size, Math.round(file.size * loaded / total)));
        setImportPreviewTotal(file.size);
        if (percent >= 100) {
          setImportPreviewStage("processing");
        }
      });
      setImportPreview(preview);
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
        wasCanceled = true;
      } else {
        const msg = err?.response?.data?.message || "Preview failed";
        setImportError(msg);
        setImportPreview(null);
      }
    } finally {
      if (wasCanceled || controller.signal.aborted) {
        importPreviewAbortRef.current = null;
        return;
      }
      setImportPreviewLoading(false);
      setImportPreviewProgress(100);
      setImportPreviewStage(null);
      importPreviewAbortRef.current = null;
    }
  };

  useEffect(() => {
    if (!importPreviewLoading || importPreviewStage !== "processing") {
      if (importPreviewTimerRef.current) {
        window.clearInterval(importPreviewTimerRef.current);
        importPreviewTimerRef.current = null;
      }
      return;
    }
    setImportPreviewProgress((prev) => Math.max(prev, 70));
    importPreviewTimerRef.current = window.setInterval(() => {
      setImportPreviewProgress((prev) => {
        if (prev >= 95) return prev;
        const bump = 2 + Math.floor(Math.random() * 4);
        return Math.min(95, prev + bump);
      });
    }, 400);
    return () => {
      if (importPreviewTimerRef.current) {
        window.clearInterval(importPreviewTimerRef.current);
        importPreviewTimerRef.current = null;
      }
    };
  }, [importPreviewLoading, importPreviewStage]);


  const isExcelFile = (file: File) => {
    const name = file.name.toLowerCase();
    return name.endsWith(".xlsx") || name.endsWith(".xls");
  };

  const formatFileSize = (size: number) => {
    if (size < 1024) return `${size} B`;
    const kb = size / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(2)} MB`;
  };

  const handleImportFile = (file: File | null) => {
    setImportError("");
    setImportResult(null);
    setImportPreview(null);
    setImportPreviewProgress(0);
    setImportPreviewLoaded(0);
    setImportPreviewTotal(0);
    setImportPreviewStage(null);
    importPreviewAbortRef.current?.abort();
    importPreviewAbortRef.current = null;
    if (!file) {
      setImportFile(null);
      return;
    }
    if (!isExcelFile(file)) {
      setImportFile(null);
      setImportError(t("invalidFileType") || "Only Excel files (.xlsx, .xls) are supported.");
      return;
    }
    setImportFile(file);
    loadImportPreview(file);
  };

  const handleImportDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setImportDragActive(true);
  };

  const handleImportDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setImportDragActive(false);
  };

  const handleImportDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setImportDragActive(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleImportFile(file);
  };

  const formatPriceValue = (value: number | null | undefined) => {
    if (value === null || value === undefined || Number.isNaN(value)) return "-";
    return Number(value).toLocaleString(undefined, { maximumFractionDigits: 8 });
  };

  const renderDiff = (current: string, previous?: string) => {
    if (!previous || previous === current) {
      return <span>{current || "-"}</span>;
    }
    return (
      <div className="import-diff">
        <span className="import-old">{previous}</span>
        <span className="import-arrow">-&gt;</span>
        <span className="import-new">{current}</span>
      </div>
    );
  };

  const renderPriceDiff = (current: number | null, previous?: number) => {
    if (previous === undefined || previous === null || previous === current) {
      return <span>{formatPriceValue(current)}</span>;
    }
    return (
      <div className="import-diff">
        <span className="import-old">{formatPriceValue(previous)}</span>
        <span className="import-arrow">-&gt;</span>
        <span className="import-new">{formatPriceValue(current)}</span>
      </div>
    );
  };

  const renderAvailabilityDiff = (current: boolean, previous?: boolean) => {
    const currentLabel = current ? t("available") : t("unavailable");
    if (previous === undefined || previous === current) {
      return <span>{currentLabel}</span>;
    }
    const previousLabel = previous ? t("available") : t("unavailable");
    return (
      <div className="import-diff">
        <span className="import-old">{previousLabel}</span>
        <span className="import-arrow">-&gt;</span>
        <span className="import-new">{currentLabel}</span>
      </div>
    );
  };

  const formatVariantAttributes = (attributes?: Record<string, string>) =>
    Object.entries(attributes || {})
      .map(([key, value]) => `${key}: ${value}`)
      .join(", ");

  const parseVariantAttributes = (value: string) => {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .reduce<Record<string, string>>((acc, part) => {
        const [rawKey, ...rest] = part.split(":");
        const key = rawKey?.trim();
        const attrValue = rest.join(":").trim();
        if (key && attrValue) {
          acc[key] = attrValue;
        } else if (key) {
          const nameKey = acc.Name ? `Name ${Object.keys(acc).filter((attrKey) => attrKey.startsWith("Name")).length + 1}` : "Name";
          acc[nameKey] = key;
        }
        return acc;
      }, {});
  };

  const variantAttributeInputValue = (variant: ProductVariantDraft) =>
    variant.attributeText ?? formatVariantAttributes(variant.attributes);

  const cleanVariants = (variants?: ProductVariantDraft[]) =>
    (variants || [])
      .map((variant) => {
        const { attributeText, ...rest } = variant;
        return {
          ...rest,
          attributes: parseVariantAttributes(attributeText ?? formatVariantAttributes(variant.attributes)),
          sku: variant.sku?.trim() || undefined,
          barcode: variant.barcode?.trim() || undefined,
        };
      })
      .filter((variant) => {
        const hasAttributes = Object.values(variant.attributes || {}).some((value) => value.trim());
        const hasPrice = variant.price !== undefined && !Number.isNaN(variant.price);
        const hasPromoPrice = variant.promoPrice !== undefined && !Number.isNaN(variant.promoPrice);
        const hasImages = Boolean(variant.images?.length);
        return hasAttributes || Boolean(variant.sku) || Boolean(variant.barcode) || hasPrice || hasPromoPrice || hasImages;
      })
      .map((variant) => ({
        ...variant,
        price: variant.price === undefined || Number.isNaN(variant.price) ? undefined : Number(variant.price),
        promoPrice: variant.promoPrice === undefined || Number.isNaN(variant.promoPrice) ? undefined : Number(variant.promoPrice),
      }));

  const renderVariantFields = (variant: ProductVariantDraft, onChange: (next: ProductVariantDraft) => void, id: string, variantIndex?: number) => (
    <div className="variant-fields">
      <label>{t("attributes")}<input value={variantAttributeInputValue(variant)} placeholder={lang === "ar" ? "الحجم: كبير، اللون: أحمر" : "Size: Large, Color: Red"} onChange={(e) => onChange({ ...variant, attributeText: e.target.value, attributes: parseVariantAttributes(e.target.value) })} /></label>
      <label>{t("sku")}<input value={variant.sku || ""} onChange={(e) => onChange({ ...variant, sku: e.target.value })} /></label>
      <label>{t("barcode")}<input value={variant.barcode || ""} onChange={(e) => onChange({ ...variant, barcode: e.target.value })} /></label>
      <label>{t("price")} (SYP / 1 {unitLabel(productDraft, lang === "ar")})<input type="number" min="0" step="any" value={variant.price ?? ""} placeholder={`${t("inherit")} (${productDraft.price ?? 0})`} onChange={(e) => onChange({ ...variant, price: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
      <label>{t("newPrice")} (SYP / 1 {unitLabel(productDraft, lang === "ar")})<input type="number" min="0" step="any" value={variant.promoPrice ?? ""} placeholder={t("inherit")} onChange={(e) => onChange({ ...variant, promoPrice: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
      <div className="variant-flags">
        {([["isAvailable", "available"], ["isPublic", "isPublic"], ["isPromoted", "promoStatus"]] as const).map(([field, label]) => (
          <div className="checkboxContainer" key={field}>
            <input id={`${id}-${field}`} type="checkbox" checked={field === "isPromoted" ? Boolean(variant[field]) : variant[field] !== false} onChange={(e) => onChange({ ...variant, [field]: e.target.checked })} />
            <label htmlFor={`${id}-${field}`}>{t(label)}</label>
          </div>
        ))}
      </div>
      <div className="variant-images">
        <div className="subLabel">{t("images")}</div>
        <div className="thumb-row prodImgCell">
          {(variant.images || []).map((img) => (
            <div className="thumb" key={img.fileId}>
              <div className="listImage" style={{ width: 120, height: 120 }}>
                <img src={img.url} alt={formatVariantAttributes(variant.attributes) || t("variants")} style={{ borderRadius: 0 }} />
                <button type="button" className="removeImageBtn" aria-label={t("delete")} onClick={async () => (await confirmDelete(t)) && onChange({ ...variant, images: (variant.images || []).filter((image) => image.fileId !== img.fileId) })}>
                  <img src="deleteIcon.png" alt="" />
                </button>
              </div>
            </div>
          ))}
          <div className="uploadDiv">
            <label htmlFor={`${id}-image`} className="uploadBtn" aria-label={t("images")} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 60, height: 60 }}>
              <img src={productUploading ? "loading.gif" : "plusIcon.png"} alt="" style={{ width: 30, height: 30 }} />
            </label>
            <input id={`${id}-image`} className="uploadForm" type="file" accept="image/*" disabled={productUploading || productSaving || !canUpload} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => { const file = e.target.files?.[0]; if (file) setImageEditor({ file, target: "variant", productId: creatingProduct ? undefined : editingId || undefined, variantIndex }); }} />
          </div>
        </div>
      </div>
    </div>
  );

  const renderImportActionIcon = (action: string) => {
    if (action === "create") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5a1 1 0 0 1 1 1v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0v-5H6a1 1 0 1 1 0-2h5V6a1 1 0 0 1 1-1z" />
        </svg>
      );
    }
    if (action === "update") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M16.9 3.3a2.4 2.4 0 0 1 3.4 3.4l-1.4 1.4-3.4-3.4 1.4-1.4zM14.1 6.1l3.8 3.8-9.7 9.7-4.7.9.9-4.7 9.7-9.7z" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 12a1 1 0 0 1 1-1h10a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1z" />
      </svg>
    );
  };

  const getImportReasonLabel = (reason?: string, reasonDetail?: string) => {
    if (!reason || reason === "undefined") return "-";
    if (reason === "updated_fields") {
      const fields = (reasonDetail || "")
        .split(",")
        .map((field) => field.trim())
        .filter(Boolean)
        .map((field) => t(`import.field.${field}`));
      if (fields.length === 0) return t("import.reason.updated_fields") || "Updated fields";
      return `${t("import.reason.updated_fields") || "Updated fields"}: ${fields.join(", ")}`;
    }
    const key = `import.reason.${reason}`;
    const label = t(key);
    return label === key ? "-" : label;
  };

  const uploadToImageKit = async (
    file: File,
    onDone: (img: ProductImage) => void,
    setUploading: (v: boolean) => void,
    onError: (msg: string) => void
  ) => {
    setUploading(true);
    try {
      const auth = await getImageKitAuth();
      const publicKey = auth.publicKey || import.meta.env.VITE_IMAGEKIT_PUBLIC_KEY;
      const form = new FormData();
      form.append("file", file);
      form.append("fileName", file.name);
      form.append("token", auth.token);
      form.append("signature", auth.signature);
      form.append("expire", String(auth.expire));
      if (publicKey) form.append("publicKey", publicKey);
      const res = await fetch(uploadUrl, { method: "POST", body: form });
      const data = (await res.json()) as { url?: string; fileId?: string; message?: string };
      if (!res.ok || !data?.url || !data?.fileId) {
        const msg = data?.message || "Upload failed";
        throw new Error(msg);
      }
      onDone({ url: data.url, fileId: data.fileId });
    } catch (err: any) {
      const message = err?.message || "Image upload failed";
      onError(message);
    } finally {
      setUploading(false);
    }
  };

  const uploadEditedImage = (editedFile: File) => {
    const target = imageEditor;
    setImageEditor(null);
    if (!target) return;
    if (target.target === "new") {
      uploadToImageKit(
        editedFile,
        (img) => setDraft((d) => ({ ...d, images: [...((d.images as ProductImage[]) || []), img] })),
        setUploadingNew,
        (msg) => setFormError(msg)
      );
      return;
    }
    if (target.target === "variant") {
      const isNewProduct = !target.productId;
      const updateProduct = isNewProduct ? setDraft : setEditDraft;
      uploadToImageKit(
        editedFile,
        (img) => {
          if (target.variantIndex === undefined) {
            setNewVariant((prev) => ({ ...prev, images: [...(prev.images || []), img] }));
          } else {
            updateProduct((prev) => ({
              ...prev, variants: (prev.variants || []).map((variant, index) =>
                index === target.variantIndex ? { ...variant, images: [...(variant.images || []), img] } : variant
              )
            }));
          }
        },
        (flag) => isNewProduct ? setUploadingNew(flag) : setEditUploadingId(flag ? target.productId! : null),
        isNewProduct ? setFormError : setEditError
      );
      return;
    }
    if (!target.productId) return;
    setEditUploadingId(target.productId);
    uploadToImageKit(
      editedFile,
      (img) =>
        setEditDraft((prev) => ({
          ...prev,
          images: [...((prev.images as ProductImage[]) || []), img],
        })),
      (flag) => (flag ? setEditUploadingId(target.productId || null) : setEditUploadingId(null)),
      (msg) => setEditError(msg)
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || newSaving || uploadingNew) return;
    if (!draft.name?.trim() || draft.price === undefined || !Number.isFinite(draft.price)) {
      setEditTab("details");
      setFormError(!draft.name?.trim() ? t("name") : t("price"));
      return;
    }
    setNewSaving(true);
    setFormError("");
    try {
      const saved = await saveProduct({ ...draft, variants: cleanVariants(draft.variants as ProductVariantDraft[] | undefined) });
      setDraft({ images: [], variants: [] });
      setProducts((prev) => {
        const exists = prev.find((p) => p._id === saved._id);
        if (exists) return prev.map((p) => (p._id === saved._id ? saved : p));
        return [saved, ...prev];
      });
      applyFilters();
      setFormError("");
      setShowNewModal(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Create failed";
      setFormError(msg);
    } finally {
      setNewSaving(false);
    }
  };

  const startEdit = (p: Product) => {
    if (!canManage) return;
    // setShowEditCategories(false);
    // setShowEditVariants(false);
    setEditTab("details");
    setNewVariant({ attributes: {}, images: [], isAvailable: true, isPublic: true });
    setVariantError("");
    setEditingId(p._id);
    setEditDraft({
      _id: p._id,
      name: p.name,
      description: p.description,
      barcode: p.barcode,
      originalBarcode: p.originalBarcode,
      unit: p.unit || "piece",
      unitLabel: p.unitLabel,
      price: p.price,
      isAvailable: p.isAvailable,
      isPublic: p.isPublic !== false,
      isFeatured: Boolean(p.isFeatured),
      images: p.images || [],
      variants: p.variants || [],
      categories: Array.isArray(p.categories) ? p.categories.map((c) => (typeof c === "string" ? c : c._id)) : [],
    });
    setEditError("");
    setEditCategorySearch("");
  };

  const removeEditImage = async (fileId: string) => {
    if (!(await confirmDelete(t))) return;
    setEditDraft((prev) => ({
      ...prev,
      images: (prev.images as ProductImage[] | undefined)?.filter((img) => img.fileId !== fileId) || [],
    }));
  };

  const saveEdit = async () => {
    if (!editingId || editSaving || editUploadingId) return false;
    if (!canManage) return false;
    setEditSaving(true);
    setEditError("");
    try {
      const payload = { ...editDraft, _id: editingId, variants: cleanVariants(editDraft.variants as ProductVariantDraft[] | undefined) };
      const saved = await saveProduct(payload);
      setProducts((prev) => prev.map((p) => (p._id === saved._id ? saved : p)));
      setEditingId(null);
      setEditDraft({});
      // setShowEditVariants(false);
      loadProducts(getFilterParams(), page, limit);
      return true;
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Update failed";
      setEditError(msg);
      return false;
    } finally {
      setEditSaving(false);
    }
  };

  const cancelEdit = () => {
    if (editSaving || editUploadingId) return;
    // setShowEditVariants(false);
    setEditingId(null);
    setEditDraft({});
    setEditError("");
    // setShowEditCategories(false);
  };

  const closeProductModal = () => creatingProduct ? closeNewModal() : cancelEdit();

  const removeProductImage = async (fileId: string) => {
    if (!creatingProduct) { removeEditImage(fileId); return; }
    if (!(await confirmDelete(t))) return;
    setDraft((prev) => ({ ...prev, images: (prev.images || []).filter((img) => img.fileId !== fileId) }));
  };

  const openPromote = (product: Product) => {
    if (!canManage) return;
    setPromoteProduct(product);
    setPromotePrice(String(product.promoPrice ?? product.price));
    setPromoteMarketValue(String(product.marketValue ?? product.price));
    setUseMarketValue(Boolean(product.useMarketValue));
    setPromoteActive(Boolean(product.isPromoted));
    setPromoteError("");
    setShowPromoteModal(true);
  };

  const closePromote = () => {
    if (promoteSaving) return;
    setShowPromoteModal(false);
    setPromoteProduct(null);
    setPromotePrice("");
    setPromoteMarketValue("");
    setUseMarketValue(false);
    setPromoteActive(true);
    setPromoteError("");
  };

  const promoteValue = Number(promotePrice);
  const marketValue = Number(promoteMarketValue);
  const promoteOldPrice = promoteProduct?.price ?? 0;
  const hasPromoteValue =
    Boolean(promoteProduct) && promotePrice.trim().length > 0 && !Number.isNaN(promoteValue) && promoteValue > 0;
  const promoteReferencePrice = useMarketValue ? marketValue : promoteOldPrice;
  const promoteDelta = hasPromoteValue && Number.isFinite(promoteReferencePrice) && promoteReferencePrice > 0
    ? ((promoteReferencePrice - promoteValue) / promoteReferencePrice) * 100
    : null;

  const savePromote = async () => {
    if (!promoteProduct) return;
    if (!canManage) return;
    if (!promoteMarketValue.trim() || !Number.isFinite(marketValue) || marketValue < 0 || (promoteActive && !hasPromoteValue)) {
      setPromoteError(t("invalidAmount") || "Enter a valid amount");
      return;
    }
    setPromoteSaving(true);
    setPromoteError("");
    try {
      const payload: Partial<Product> = {
        _id: promoteProduct._id,
        name: promoteProduct.name,
        description: promoteProduct.description,
        price: promoteProduct.price,
        marketValue,
        useMarketValue,
        isAvailable: promoteProduct.isAvailable,
        images: promoteProduct.images || [],
        variants: promoteProduct.variants || [],
        categories: Array.isArray(promoteProduct.categories)
          ? promoteProduct.categories.map((category) => (typeof category === "string" ? category : category._id))
          : [],
        isPromoted: promoteActive,
        promoPrice: promoteActive ? promoteValue : undefined,
      };
      const saved = await saveProduct(payload);
      setProducts((prev) => prev.map((p) => (p._id === saved._id ? saved : p)));
      closePromote();
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Update failed";
      setPromoteError(msg);
    } finally {
      setPromoteSaving(false);
    }
  };

  const submitPriceUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const amountValue = Number(priceAmount);
    if (!amountValue || amountValue <= 0 || Number.isNaN(amountValue)) {
      setPriceError(t("invalidAmount") || "Enter a valid amount");
      return;
    }
    if (priceAmountType === "PERCENT" && priceMode === "DISCOUNT" && amountValue > 100) {
      setPriceError(t("maxDiscount") || "Percentage discount cannot exceed 100");
      return;
    }
    setPriceSaving(true);
    setPriceError("");
    try {
      await bulkUpdateProductPrices({
        mode: priceMode,
        amountType: priceAmountType,
        amount: amountValue,
      });
      setShowPriceModal(false);
      loadProducts(getFilterParams());
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Update failed";
      setPriceError(msg);
    } finally {
      setPriceSaving(false);
    }
  };

  const submitBulkCategoryPreview = (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (selectedProductIds.length === 0) {
      setBulkCategoryError(tx("selectProductsFirst", "Select products first"));
      return;
    }
    if (bulkCategoryIds.length === 0) {
      setBulkCategoryError(tx("selectCategoryFirst", "Select a category first"));
      return;
    }
    setBulkCategoryError("");
    setBulkCategoryStep("confirm");
  };

  const confirmBulkCategoryUpdate = async () => {
    if (!canManage || bulkCategoryIds.length === 0 || selectedProductIds.length === 0) return;
    setBulkCategorySaving(true);
    setBulkCategoryError("");
    try {
      await bulkUpdateProductCategories({
        productIds: selectedProductIds,
        categoryIds: bulkCategoryIds,
      });
      setShowBulkCategoryModal(false);
      clearProductSelection();
      loadProducts(getFilterParams());
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Update failed";
      setBulkCategoryError(msg);
    } finally {
      setBulkCategorySaving(false);
    }
  };

  const renderCategorySelect = (
    selectedIds: string[] | undefined,
    setSelected: (ids: string[]) => void,
    search: string,
    setSearch: (value: string) => void
  ) => {
    return <ItemPicker items={categories} selectedIds={selectedIds || []} onChange={setSelected}
      search={search} onSearchChange={setSearch} searchPlaceholder={t("searchCategory")} />;
  };

  const getCategoryLabels = (value?: Product["categories"]) => {
    if (!value || value.length === 0) return "-";
    const ids = value.map((c) => (typeof c === "string" ? c : c._id));
    const labels = ids.map((id) => categories.find((c) => c._id === id)?.name || id);
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
  };

  const bulkCategoryLabels = getCategoryLabels(bulkCategoryIds);

  const renderCurrencyAmounts = (amount: number) => {
    const activeCurrencies = currencies
      .filter((currency) => currency.isActive)
      .sort(
        (a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) ||
          getCurrencySymbol(a, lang, t).localeCompare(getCurrencySymbol(b, lang, t))
      );

    if (activeCurrencies.length === 0) {
      return amount.toLocaleString();
    }

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {activeCurrencies.map((currency) => {
          const converted = currency.isPrimary ? amount : amount / currency.exchangeRate;
          return (
            <span key={currency._id} className={currency.isPrimary ? "" : "muted"} style={{ whiteSpace: "nowrap" }}>
              {formatCurrencyAmount(converted, currency, lang, t)}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <Card title={t("nav.products")} subTitle={`(${total})`}>
        <div className="page-header">
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters();
            }}
          >
            <input
              className="filter-input"
              placeholder={t("searchName")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <select className="filter-select" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
              <option value="">{t("category")}</option>
              <option value={NO_CATEGORY_FILTER}>{tx("noCategories", "No categories")}</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select className="filter-select" value={filterHasImage} onChange={(e) => setFilterHasImage(e.target.value as "" | HasImageFilter)}>
              <option value="">{tx("withImages", "With images")}</option>
              <option value="yes">{tx("yes", "Yes")}</option>
              <option value="no">{tx("no", "No")}</option>
            </select>
            <select
              className="filter-select"
              aria-label={t("isPublic")}
              value={filterIsPublic}
              onChange={(e) => setFilterIsPublic(e.target.value as "" | "true" | "false")}
            >
              <option value="">{t("publicFilterAll")}</option>
              <option value="true">{t("yes")}</option>
              <option value="false">{t("no")}</option>
            </select>
            <select
              className="filter-select"
              aria-label={t("featuredProduct")}
              value={filterIsFeatured}
              onChange={(e) => setFilterIsFeatured(e.target.value as "" | "true" | "false")}
            >
              <option value="">{t("featuredFilterAll")}</option>
              <option value="true">{t("yes")}</option>
              <option value="false">{t("no")}</option>
            </select>
            <select
              className="filter-select"
              aria-label={t("isAvailable")}
              value={filterIsAvailable}
              onChange={(e) => setFilterIsAvailable(e.target.value as "" | "true" | "false")}
            >
              <option value="">{t("availableFilterAll")}</option>
              <option value="true">{t("yes")}</option>
              <option value="false">{t("no")}</option>
            </select>
            <button className="primary" type="submit">
              {t("filter")}
            </button>
            <button className="ghost-btn" type="button" onClick={resetFilters}>
              {t("clear")}
            </button>
            {canManage && selectedProducts.length > 0 && (
              <>
                <button className="primary" type="button" onClick={openBulkCategoryModal}>
                  {tx("bulkUpdateCategory", "Update category")} ({selectedProducts.length})
                </button>
                <button className="ghost-btn" type="button" onClick={clearProductSelection}>
                  {tx("clearSelection", "Clear selection")}
                </button>
              </>
            )}
          </form>
          <div className="flex" style={{ gap: 10 }}>
            {canManage && (
              <button className="ghost-btn" type="button" onClick={unpublishWithoutImages} disabled={unpublishing || !selectedBranchId}>
                {unpublishing ? t("unpublishingProducts") : t("unpublishWithoutImages")}
              </button>
            )}
            {canManage && (
              <button className="ghost-btn" type="button" onClick={openPriceModal}>
                {t("changePrices") || "Change prices"}
              </button>
            )}
            {canImport && (
              <button className="ghost-btn" type="button" onClick={openImportModal}>
                {t("importProducts")}
              </button>
            )}
            {canManage && (
              <button className="primary" onClick={openNewModal}>
                {t("addProduct")}
              </button>
            )}
          </div>
        </div>

        {unpublishResult !== null && <p role="status">{t("productsUnpublished")}: {unpublishResult}</p>}
        {unpublishError && <div className="error" role="alert">{unpublishError}</div>}
        <div className="pagination" style={{ marginBottom: 15 }}>
          <div className="flex" style={{ alignItems: 'center', gap: 8 }}>
            <button className="ghost-btn" disabled={page <= 1} onClick={() => loadProducts(getFilterParams(), page - 1, limit)}>
              {t("prev")}
            </button>

            <div className="page-number-row">
              {getPageList().map((p, idx) => (
                typeof p === "string" ? (
                  <span key={`ellipsis-${idx}`} className="page-ellipsis">…</span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    className={`page-btn${p === page ? " active" : ""}`}
                    onClick={() => loadProducts(getFilterParams(), p, limit)}
                    disabled={p === page || pageLoading}
                  >
                    {p}
                  </button>
                )
              ))}
            </div>

            <button className="ghost-btn" disabled={!hasMore} onClick={() => loadProducts(getFilterParams(), page + 1, limit)}>
              {t("next")}
            </button>
            {pageLoading && <img src="loading.gif" width="20" />}
          </div>
          <div className="flex" style={{ alignItems: 'center', gap: 8 }}>
            <div className="muted">
              {/* {t("page")} {page} {t("of")} {totalPages} · {t("total")} {total} */}
              {t("showing")}
            </div>
            <select
              className="filter-select"
              value={limit}
              onChange={(e) => loadProducts(getFilterParams(), 1, Number(e.target.value))}
            >
              {[25, 50, 100, 200].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <div className="muted">
              {/* {t("page")} {page} {t("of")} {totalPages} · {t("total")} {total} */}
              {t("perPage")}
            </div>
          </div>
        </div>

        <table className="table" style={{ marginBottom: 15 }}>
          <thead>
            <tr>
              {canManage && (
                <th className="select-col">
                  <div className="checkboxContainer row-select">
                    <input
                      id="selectProductsOnPage"
                      type="checkbox"
                      checked={allPageProductsSelected}
                      ref={(input) => {
                        if (input) input.indeterminate = somePageProductsSelected;
                      }}
                      onChange={togglePageSelection}
                    />
                    <label htmlFor="selectProductsOnPage" title={t("selectAll") || "Select all"}></label>
                  </div>
                </th>
              )}
              <th>{t("images")}</th>
              <th>{t("name")}</th>
              <th>{t("description")}</th>
              <th>{t("productCode")}</th>
              <th>{t("originalBarcode")}</th>
              <th>{t("category")}</th>
              <th>{t("unit")}</th>
              <th>{t("price")}</th>
              <th>{t("promoStatus") || "Promo"}</th>
              <th>{t("available") || "Available"}</th>
              <th>{t("isPublic") || "Public"}</th>
              <th></th>
            </tr>
          </thead>

          <tbody>
            {pageLoading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="productRow">
                  {canManage && <td><span className="skeleton-line w-60" /></td>}
                  <td className="prodImgCell">
                    <div className="skeleton-block" style={{ width: 48, height: 48 }} />
                  </td>
                  <td><span className="skeleton-line w-140" /></td>
                  <td><span className="skeleton-line w-180" /></td>
                  <td><span className="skeleton-line w-120" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                  <td><span className="skeleton-line w-60" /></td>
                  <td><span className="skeleton-line w-120" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                </tr>
              ))
            ) : products.length == 0 ? (
              <tr>
                <td colSpan={canManage ? 14 : 13} className="muted">No products</td>
              </tr>
            ) : (
              products.map((product) => (
                <tr key={product._id} className="productRow">
                  {canManage && (
                    <td className="select-col">
                      <div className="checkboxContainer row-select">
                        <input
                          id={`selectProduct${product._id}`}
                          type="checkbox"
                          checked={Boolean(selectedProductsById[product._id])}
                          onChange={() => toggleProductSelection(product)}
                          disabled={editingId === product._id}
                        />
                        <label htmlFor={`selectProduct${product._id}`} title={product.name}></label>
                      </div>
                    </td>
                  )}
                  <td className="prodImgCell">
                    {product.images?.[0]?.url ? (
                      <div className="listImage"><img src={product.images[0].url} alt={product.name} /></div>
                    ) : (
                      <div className="defaultImage"><img src="productIcon.png" alt="" className="medium" /></div>
                    )}
                  </td>
                  <td>
                    {product.isFeatured &&
                      <div>
                        <div className={`featuredTag${lang === "ar" ? " isrtl" : ""}`}>
                          <svg className="featuredTagIcon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
                            <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z" />
                          </svg>
                          {t("featuredProduct")}
                        </div>
                      </div>
                    }
                    {product.name}
                  </td>
                  <td>{product.description || "-"}</td>
                  <td>{product.barcode || "-"}</td>
                  <td>{product.originalBarcode || "-"}</td>
                  <td>{getCategoryLabels(product.categories)}</td>
                  <td>{unitLabel(product, lang === "ar")}</td>
                  <td>{renderCurrencyAmounts(product.price)} / 1 {unitLabel(product, lang === "ar")}</td>
                  <td>
                    {product.isPromoted ? t("yes") : t("no")}
                    {product.isPromoted && product.promoPrice !== undefined && (
                      <div style={{ marginTop: 4 }}>{renderCurrencyAmounts(product.promoPrice)}</div>
                    )}
                  </td>
                  <td>{product.isAvailable ? t("yes") : t("no")}</td>
                  <td>{product.isPublic !== false ? t("yes") : t("no")}</td>
                  <td>
                    {canManage && (
                      <div className="flex">
                        <button className="primary" onClick={() => startEdit(product)}>{t("edit")}</button>
                        <button className="ghost-btn" onClick={() => openPromote(product)}>{t("promote") || "Promote"}</button>
                        <button className="ghost-btn danger" onClick={async () => (await confirmDelete(t)) && deleteProduct(product._id).then(load)}>{t("delete")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="pagination">
          <div className="flex" style={{ alignItems: 'center', gap: 8 }}>
            <button className="ghost-btn" disabled={page <= 1} onClick={() => loadProducts(getFilterParams(), page - 1, limit)}>
              {t("prev")}
            </button>

            <div className="page-number-row">
              {getPageList().map((p, idx) => (
                typeof p === "string" ? (
                  <span key={`ellipsis-${idx}`} className="page-ellipsis">…</span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    className={`page-btn${p === page ? " active" : ""}`}
                    onClick={() => loadProducts(getFilterParams(), p, limit)}
                    disabled={p === page || pageLoading}
                  >
                    {p}
                  </button>
                )
              ))}
            </div>

            <button className="ghost-btn" disabled={!hasMore} onClick={() => loadProducts(getFilterParams(), page + 1, limit)}>
              {t("next")}
            </button>
            {pageLoading && <img src="loading.gif" width="20" />}
          </div>
          <div className="flex" style={{ alignItems: 'center', gap: 8 }}>
            <div className="muted">
              {/* {t("page")} {page} {t("of")} {totalPages} · {t("total")} {total} */}
              {t("showing")}
            </div>
            <select
              className="filter-select"
              value={limit}
              onChange={(e) => loadProducts(getFilterParams(), 1, Number(e.target.value))}
            >
              {[25, 50, 100, 200].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <div className="muted">
              {/* {t("page")} {page} {t("of")} {totalPages} · {t("total")} {total} */}
              {t("perPage")}
            </div>
          </div>
        </div>
      </Card>

      {(editingId || showNewModal) && canManage && (
        <div className="modal-backdrop" onClick={closeProductModal}>
          <ModalSurface className="modal product-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-product-title" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header newModalHeader">
              <div className="modal-title" id="edit-product-title">{creatingProduct ? t("newProduct") : t("editProduct")}</div>
              <button className="ghost-btn" type="button" onClick={closeProductModal} disabled={productSaving || productUploading}>{t("close")}</button>
            </div>
            <div className="product-edit-tabs" role="tablist" aria-label={t("edit")}>
              <button type="button" role="tab" id="product-details-tab" aria-controls="product-details-panel" aria-selected={editTab === "details"} onClick={() => setEditTab("details")}>{lang === "ar" ? "تفاصيل المنتج" : "Product details"}</button>
              <button type="button" role="tab" id="product-categories-tab" aria-controls="product-categories-panel" aria-selected={editTab === "categories"} onClick={() => setEditTab("categories")}>{t("category")} <span className="tab-count">{productDraft.categories?.length || 0}</span></button>
              <button type="button" role="tab" id="product-variants-tab" aria-controls="product-variants-panel" aria-selected={editTab === "variants"} onClick={() => setEditTab("variants")}>{t("variants")} <span className="tab-count">{productDraft.variants?.length || 0}</span></button>
            </div>
            <form className="form productRow nopadding" onSubmit={(e) => { if (creatingProduct) { void submit(e); return; } e.preventDefault(); if (!productDraft.name?.trim()) { setEditTab("details"); setProductError(t("name")); return; } if (!productSaving && !productUploading) void saveEdit(); }}>
              <div id="product-details-panel" className="modal-body" role="tabpanel" aria-labelledby="product-details-tab" hidden={editTab !== "details"}>

                <div className="editProductToggles">
                  <div className="checkboxContainer">
                    <input id="editProductisAvailable" type="checkbox" checked={Boolean(productDraft.isAvailable)} onChange={(e) => setProductDraft({ ...productDraft, isAvailable: e.target.checked })} />
                    <label htmlFor="editProductisAvailable">{t("available")}</label>
                  </div>
                  <div className="checkboxContainer">
                    <input id="editProductisFeatured" type="checkbox" checked={Boolean(productDraft.isFeatured)} onChange={(e) => setProductDraft({ ...productDraft, isFeatured: e.target.checked })} />
                    <label htmlFor="editProductisFeatured">{t("featuredProduct")}</label>
                  </div>
                  <div className="checkboxContainer">
                    <input id="editProductisPublic" type="checkbox" checked={productDraft.isPublic !== false} onChange={(e) => setProductDraft({ ...productDraft, isPublic: e.target.checked })} />
                    <label htmlFor="editProductisPublic">{t("isPublic")}</label>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 20 }}>
                  <div style={{ flex: 2 }}>
                    <div style={{ display: "flex", gap: 10 }}>
                      <label style={{ flex: 1 }}>
                        {t("name")}
                        <input value={productDraft.name || ""} onChange={(e) => setProductDraft({ ...productDraft, name: e.target.value })} autoFocus />
                      </label>

                      <label style={{ flex: 1 }}>
                        {t("productCode")}
                        <input value={productDraft.barcode || ""} onChange={(e) => setProductDraft({ ...productDraft, barcode: e.target.value })} />
                      </label>
                      <label>
                        {t("originalBarcode")}
                        <input value={productDraft.originalBarcode || ""} onChange={(e) => setProductDraft({ ...productDraft, originalBarcode: e.target.value })} />
                      </label>
                    </div>

                    <div style={{ display: "flex", gap: 10 }}>
                      <label style={{ flex: 1 }}>{t("unit")}
                        <select value={productDraft.unit || "piece"} onChange={e => setProductDraft({ ...productDraft, unit: e.target.value as "piece" | "g" | "ml", unitLabel: "" })}>
                          <option value="piece">{t("unit.piece")}</option>
                          <option value="g">{t("unit.g")}</option>
                          <option value="ml">{t("unit.ml")}</option>
                        </select>
                      </label>
                      <label style={{ flex: 1 }}>{t("unitLabel")}<input value={productDraft.unitLabel || ""} disabled={productDraft.unit === "g" || productDraft.unit === "ml"} onChange={e => setProductDraft({ ...productDraft, unitLabel: e.target.value })} /></label>
                    </div>
                    <div className="muted">{t("unit.priceHint")}</div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <label style={{ flex: 1 }}>
                        {t("description")}
                        <input value={productDraft.description || ""} onChange={(e) => setProductDraft({ ...productDraft, description: e.target.value })} />
                      </label>

                      <label style={{ flex: 1 }}>
                        {t("price")} (SYP / 1 {unitLabel(productDraft, lang === "ar")})
                        <input type="number" min="0" step="any" value={productDraft.price ?? ""} onChange={(e) => setProductDraft({ ...productDraft, price: Number(e.target.value) })} />
                      </label>
                    </div>
                  </div>

                  <div style={{ flex: 1, paddingLeft: 20, borderLeft: "1px solid #e9e9e9" }}>
                    <label>{t("images")}</label>
                    <div className="thumb-row prodImgCell">
                      {((productDraft.images as ProductImage[]) || []).length > 0 && (
                        ((productDraft.images as ProductImage[]) || []).map((img) => (
                          <div key={img.fileId} className="thumb">
                            <div className="listImage" style={{ width: 120, height: 120 }}>
                              <img src={img.url} alt="" style={{ borderRadius: 0 }} />
                              <button
                                type="button"
                                className="removeImageBtn"
                                style={{}}
                                onClick={() => removeProductImage(img.fileId)}
                              >
                                <img src="deleteIcon.png" alt="" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}

                      <div className="uploadDiv" style={{}}>
                        <label htmlFor={`prodImg${editingId}`} className="uploadBtn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 60, height: 60 }}>
                          {productUploading ?
                            <img src="loading.gif" style={{ width: 30, height: 30 }} />
                            :
                            <img src="plusIcon.png" style={{ width: 30, height: 30 }} />
                          }
                        </label>
                        <input
                          type="file"
                          id={`prodImg${editingId}`}
                          className="uploadForm"
                          accept="image/*"
                          onClick={(e) => {
                            e.currentTarget.value = "";
                          }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setImageEditor({ file, target: creatingProduct ? "new" : "edit", productId: editingId || undefined });
                            }
                          }}
                          disabled={productUploading || !canUpload}
                        />
                      </div>

                    </div>
                  </div>
                </div>
              </div>

              <div id="product-categories-panel" className="modal-body" role="tabpanel" aria-labelledby="product-categories-tab" hidden={editTab !== "categories"}>
                <div className="edit-section-heading">
                  <div>
                    {/* <h3>{t("category")}</h3> */}
                    <p className="muted">{lang === "ar" ? "اختر تصنيفات المنتج." : "Choose the categories this product belongs to."}</p>
                  </div>
                  {/* <span className="variant-count">{productDraft.categories?.length || 0}</span> */}
                </div>
                {/* <div className="category-tab-selection"> */}
                {/* <label>{t("category")}</label> */}
                {renderCategorySelect(
                  productDraft.categories as string[] | undefined,
                  (ids) => setProductDraft({ ...productDraft, categories: ids as any }),
                  productCategorySearch,
                  setProductCategorySearch
                )}
                {/* </div> */}
              </div>

              <div id="product-variants-panel" className="modal-body" role="tabpanel" aria-labelledby="product-variants-tab" hidden={editTab !== "variants"}>
                <fieldset className="variant-sections" disabled={productSaving || productUploading}>
                  <section className="variant-section variant-create">
                    <h3>{lang === "ar" ? "إضافة متغير جديد" : "Add a new variant"}</h3>
                    <p className="muted">{lang === "ar" ? "أدخل التفاصيل ثم أضف المتغير." : "Enter the variant details, then add it to the list below."}</p>
                    {renderVariantFields(newVariant, setNewVariant, "new-variant")}
                    {variantError && <div className="error" role="alert">{variantError}</div>}
                    <button className="primary" type="button" onClick={() => {
                      if (!Object.keys(parseVariantAttributes(variantAttributeInputValue(newVariant))).length && !newVariant.sku?.trim() && !newVariant.barcode?.trim()) {
                        setVariantError(lang === "ar" ? "أدخل صفة أو SKU أو باركود لتعريف المتغير." : "Enter attributes, a SKU, or a barcode to identify the variant.");
                        return;
                      }
                      setProductDraft((prev) => ({ ...prev, variants: [...(prev.variants || []), newVariant] }));
                      setNewVariant({ attributes: {}, images: [], isAvailable: true, isPublic: true });
                      setVariantError("");
                    }}>{t("addVariant")}</button>
                  </section>
                  <section className="variant-section variant-existing">
                    <h3>{lang === "ar" ? "المتغيرات الحالية" : "Existing variants"} ({productDraft.variants?.length || 0})</h3>
                    <p className="muted">{lang === "ar" ? "اختر متغيراً لتعديله، ثم احفظ المنتج." : "Select a variant to edit its details and images. Save the product to apply changes."}</p>
                    {!productDraft.variants?.length && <div className="variant-empty-state">{t("noVariants")}<p className="muted">{lang === "ar" ? "أضف أول متغير باستخدام النموذج." : "Add your first variant using the new variant form."}</p></div>}
                    {(productDraft.variants as ProductVariantDraft[] || []).map((variant, index) => (
                      <details className="variant-card" key={variant._id || index}>
                        <summary className="variant-card-summary">
                          <div className="variant-summary-image">{variant.images?.[0] ? <img src={variant.images[0].url} alt="" /> : <img src="productIcon.png" alt="" />}</div>
                          <div className="variant-summary-info">
                            <strong>{formatVariantAttributes(variant.attributes) || variant.sku || variant.barcode || `${t("variants")} ${index + 1}`}</strong>
                            <span className="muted">{variant.sku ? `${t("sku")}: ${variant.sku}` : variant.barcode ? `${t("barcode")}: ${variant.barcode}` : `${t("variants")} ${index + 1}`}</span>
                            <span className={`variant-status ${variant.isAvailable === false ? "unavailable" : ""}`}>{variant.isAvailable !== false ? t("available") : t("no")}</span>
                          </div>
                          <div className="variant-summary-price">{renderCurrencyAmounts(variant.price ?? productDraft.price ?? 0)}<span className="muted">{t("edit")} <span aria-hidden="true">&#8964;</span></span></div>
                        </summary>
                        <div className="variant-card-body">
                          {renderVariantFields(variant, (next) => setProductDraft((prev) => ({ ...prev, variants: (prev.variants || []).map((item, idx) => idx === index ? next : item) })), `existing-variant-${index}`, index)}
                          <div className="variant-card-actions"><button className="ghost-btn danger" type="button" onClick={async () => (await confirmDelete(t)) && setProductDraft((prev) => ({ ...prev, variants: (prev.variants || []).filter((_, idx) => idx !== index) }))}>{t("delete")}</button></div>
                        </div>
                      </details>
                    ))}
                  </section>
                </fieldset>
              </div>

              {productError && <div className="error" role="alert">{productError}</div>}
              <div className="modal-actions">
                <button className="ghost-btn" type="button" onClick={closeProductModal} disabled={productSaving || productUploading}>{t("cancel")}</button>
                <button className="primary" type="submit" disabled={productSaving || productUploading}>{productSaving ? t("saving") : t("save")}</button>
              </div>
            </form>
          </ModalSurface >
        </div >
      )}

      {
        imageEditor && (
          <ImageEditorModal
            file={imageEditor.file}
            onApply={uploadEditedImage}
            onCancel={() => setImageEditor(null)}
          />
        )
      }

      {
        showPromoteModal && promoteProduct && canManage && (
          <div className="modal-backdrop" onClick={closePromote}>
            <ModalSurface className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">{t("promote") || "Promote"}</div>
                <button className="ghost-btn" type="button" onClick={closePromote}>
                  {t("close")}
                </button>
              </div>
              <div className="form">
                <div className="checkboxContainer">
                  <input
                    id="promoteActive"
                    type="checkbox"
                    checked={promoteActive}
                    onChange={(e) => setPromoteActive(e.target.checked)}
                  />
                  <label htmlFor="promoteActive" className="promoteLabel">{t("active") || "Active"}</label>
                </div>
                <label>
                  {t("oldPrice") || "Old price"}
                  <input value={promoteOldPrice.toLocaleString()} readOnly />
                </label>
                <div className="checkboxContainer">
                  <input
                    id="useMarketValue"
                    type="checkbox"
                    checked={useMarketValue}
                    onChange={(e) => setUseMarketValue(e.target.checked)}
                  />
                  <label htmlFor="useMarketValue" className="promoteLabel">{t("useMarketValue")}</label>
                </div>
                <label>
                  {t("marketValue")}
                  <input
                    type="number"
                    value={promoteMarketValue}
                    onChange={(e) => setPromoteMarketValue(e.target.value)}
                    disabled={!useMarketValue}
                    min="0"
                    step="any"
                  />
                </label>
                <label>
                  {t("newPrice") || "New price"}
                  <input
                    type="number"
                    value={promotePrice}
                    onChange={(e) => setPromotePrice(e.target.value)}
                    min="0"
                    step="any"
                    disabled={!promoteActive}
                  />
                </label>
                <label>
                  {t("priceChange") || "Price change"}
                  <div>
                    {!promoteActive || promoteDelta === null
                      ? "-"
                      : promoteDelta >= 0
                        ? `${t("discount") || "Discount"}: ${promoteDelta.toFixed(1)}%`
                        : `${t("increase") || "Increase"}: ${Math.abs(promoteDelta).toFixed(1)}%`}
                  </div>
                </label>
              </div>
              {promoteError && <div className="error">{promoteError}</div>}
              <div className="modal-actions">
                <button className="ghost-btn" type="button" onClick={closePromote} disabled={promoteSaving}>
                  {t("close")}
                </button>
                <button className="primary" type="button" onClick={savePromote} disabled={promoteSaving}>
                  {promoteSaving ? (t("saving") || "Saving...") : t("save")}
                </button>
              </div>
            </ModalSurface>
          </div>
        )
      }

      {
        showPriceModal && canManage && (
          <div className="modal-backdrop" onClick={closePriceModal}>
            <ModalSurface className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">{t("changePrices") || "Change prices"}</div>
                <button className="ghost-btn" type="button" onClick={closePriceModal}>
                  {t("close")}
                </button>
              </div>
              <form id={priceFormId} className="form" onSubmit={submitPriceUpdate}>
                <p className="muted">{t("unit.bulkPriceHint")}</p>
                <label>
                  {t("changeType") || "Change type"}
                  <div className="flex-col">
                    <div className="radioOption">
                      <input
                        id="priceChangeIncrease"
                        type="radio"
                        name="priceMode"
                        checked={priceMode === "INCREASE"}
                        onChange={() => setPriceMode("INCREASE")}
                      />
                      <label htmlFor="priceChangeIncrease">{t("increase") || "Increase"}</label>
                    </div>
                    <div className="radioOption">
                      <input
                        id="priceChangeDecrease"
                        type="radio"
                        name="priceMode"
                        checked={priceMode === "DISCOUNT"}
                        onChange={() => setPriceMode("DISCOUNT")}
                      />
                      <label htmlFor="priceChangeDecrease">{t("discount") || "Discount"}</label>
                    </div>
                  </div>
                </label>
                <label>
                  {t("amountType") || "Amount type"}
                  <select
                    value={priceAmountType}
                    onChange={(e) => setPriceAmountType(e.target.value as "FIXED" | "PERCENT")}
                  >
                    <option value="FIXED">{t("fixed") || "Fixed"}</option>
                    <option value="PERCENT">{t("percent") || "Percent"}</option>
                  </select>
                </label>
                <label>
                  {t("amount")}
                  <input
                    type="number"
                    value={priceAmount}
                    onChange={(e) => setPriceAmount(e.target.value)}
                    min="0"
                    step="any"
                  />
                </label>
                {priceError && <div className="error">{priceError}</div>}

              </form>
              <div className="modal-actions">
                <button className="ghost-btn" type="button" onClick={closePriceModal} disabled={priceSaving}>
                  {t("cancel")}
                </button>
                <button className="primary" type="submit" form={priceFormId} disabled={priceSaving}>
                  {priceSaving ? (t("saving") || "Saving...") : t("apply")}
                </button>
              </div>
            </ModalSurface>
          </div>
        )
      }

      {
        showBulkCategoryModal && canManage && (
          <div className="modal-backdrop" onClick={closeBulkCategoryModal}>
            <ModalSurface className="modal bulk-category-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">
                  {bulkCategoryStep === "select"
                    ? tx("bulkUpdateCategory", "Update category")
                    : tx("confirmCategoryUpdate", "Confirm category update")}
                </div>
                <button className="ghost-btn" type="button" onClick={closeBulkCategoryModal} disabled={bulkCategorySaving}>
                  {t("close")}
                </button>
              </div>

              {bulkCategoryStep === "select" ? (
                <form className="form" onSubmit={submitBulkCategoryPreview}>
                  <div className="bulk-summary">
                    {tx("selectedProductsCount", "Selected products")}: {selectedProducts.length}
                  </div>
                  {renderCategorySelect(
                    bulkCategoryIds,
                    setBulkCategoryIds,
                    bulkCategorySearch,
                    setBulkCategorySearch
                  )}
                  {bulkCategoryError && <div className="error">{bulkCategoryError}</div>}
                  <div className="modal-actions">
                    <button className="ghost-btn" type="button" onClick={closeBulkCategoryModal}>
                      {t("cancel")}
                    </button>
                    <button className="primary" type="submit">
                      {t("save")}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="form">
                  <div className="flex" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 50 }}>
                    <div className="bulk-summary">
                      {tx("categoryWillChangeTo", "Category will change to")}: {bulkCategoryLabels}
                    </div>

                    <div className="bulk-summary">
                      {tx("selectedProductsCount", "Selected products")}: {selectedProducts.length}
                    </div>
                  </div>

                  <div className="bulk-preview-list">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t("name")}</th>
                          <th>{t("productCode")}</th>
              <th>{t("originalBarcode")}</th>
                          <th>{tx("currentCategory", "Current category")}</th>
                          <th>{t("newCategory") || "New Category"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedProducts.map((product) => (
                          <tr key={product._id}>
                            <td>{product.name}</td>
                            <td>{product.barcode || "-"}</td>
                  <td>{product.originalBarcode || "-"}</td>
                            <td>{getCategoryLabels(product.categories)}</td>
                            <td>{bulkCategoryLabels}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {bulkCategoryError && <div className="error">{bulkCategoryError}</div>}
                  <div className="modal-actions">
                    <button
                      className="ghost-btn"
                      type="button"
                      onClick={() => {
                        setBulkCategoryStep("select");
                        setBulkCategoryError("");
                      }}
                      disabled={bulkCategorySaving}
                    >
                      {t("edit")}
                    </button>
                    <button className="ghost-btn" type="button" onClick={closeBulkCategoryModal} disabled={bulkCategorySaving}>
                      {t("cancel")}
                    </button>
                    <button className="primary" type="button" onClick={confirmBulkCategoryUpdate} disabled={bulkCategorySaving}>
                      {bulkCategorySaving ? (t("saving") || "Saving...") : tx("confirm", "Confirm")}
                    </button>
                  </div>
                </div>
              )}
            </ModalSurface>
          </div>
        )
      }

      {
        showImportModal && canImport && (
          <div className="modal-backdrop" onClick={closeImportModal}>
            <ModalSurface className="modal import-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">{t("importProducts")}</div>
                <button className="ghost-btn" type="button" onClick={closeImportModal}>
                  {t("close")}
                </button>
              </div>
              <div className="form" style={{ minWidth: '30vw', display: 'flex', flexDirection: 'column' }}>
                <div className="muted">{t("importProductsHint")}</div>
                <div className="import-upload">
                  {importFile ? (
                    <div className="import-file-card">
                      <div className="import-file-details">
                        <div>
                          <div className="import-file-name">{importFile.name || "FileName"}</div>
                          {!importPreviewLoading && <div className="import-file-size">{formatFileSize(importFile.size) || "0.00"}</div>}
                        </div>
                        <div className="import-file-actions">
                          {importPreviewLoading ? (
                            <>
                              <div className="import-loading">
                                <div className="import-progress" style={{ marginBottom: 5 }}>
                                  <div className="import-progress-bar" style={{ width: `${importPreviewProgress}%` }} />
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div className="import-file-size" style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                    <img src="loading.gif" className="noFilter" width="15" />
                                    {importPreviewStage === "processing"
                                      ? t("loadingPreview")
                                      : `${t("upload") || "Uploading"}...`}
                                  </div>

                                  {importPreviewStage === "upload" && importPreviewTotal > 0 && (
                                    <div className="muted import-progress-meta">
                                      {formatFileSize(importPreviewLoaded)} / {formatFileSize(importPreviewTotal)}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                className="ghost-btn"
                                type="button"
                                onClick={() => {
                                  importPreviewAbortRef.current?.abort();
                                  importPreviewAbortRef.current = null;
                                  setImportPreviewLoading(false);
                                  setImportPreviewProgress(0);
                                  setImportPreviewLoaded(0);
                                  setImportPreviewTotal(0);
                                  setImportPreviewStage(null);
                                  setImportFile(null);
                                  setImportPreview(null);
                                  setImportResult(null);
                                  setImportError("");
                                }}
                              >
                                {t("cancel") || "Cancel"}
                              </button>
                            </>
                          ) : (
                            <button
                              className="ghost-btn"
                              type="button"
                              onClick={() => {
                                setImportFile(null);
                                setImportPreview(null);
                                setImportResult(null);
                                setImportError("");
                                setImportPreviewProgress(0);
                                setImportPreviewLoaded(0);
                                setImportPreviewTotal(0);
                                setImportPreviewStage(null);
                                importPreviewAbortRef.current?.abort();
                                importPreviewAbortRef.current = null;
                              }}
                            >
                              {t("remove") || "Remove"}
                            </button>
                          )}
                        </div>

                      </div>
                    </div>
                  ) : (
                    <div
                      className={`import-dropzone${importDragActive ? " active" : ""}${importFile ? " has-file" : ""}`}
                      onDragOver={handleImportDragOver}
                      onDragEnter={handleImportDragOver}
                      onDragLeave={handleImportDragLeave}
                      onDrop={handleImportDrop}
                    >
                      <input
                        id="importExcelFile"
                        type="file"
                        accept=".xlsx,.xls"
                        className="import-file-input"
                        onChange={(e) => handleImportFile(e.target.files?.[0] || null)}
                      />
                      <label htmlFor="importExcelFile" className="import-dropzone-inner">
                        <div className="import-icon">
                          <img src="uploadIcon.png" alt="" />
                        </div>
                        {/* <div className="import-title">{t("selectFile") || "Select file"}</div> */}
                        <div className="import-sub">{t("importDropzoneHint")}</div>
                        <div className="import-meta muted">{t("importAllowedExtensions")}</div>
                      </label>
                    </div>
                  )}
                </div>
                {importError && <div className="error">{importError}</div>}
                {importPreview && !importPreviewLoading && (
                  <>
                    <div className="import-preview-heading">
                      <div>
                        <div className="modal-title">
                          {t("importPreviewSummaryPrefix")}
                        </div>
                        <div className="success">
                          {t("importPreviewSummary")
                            .replace("{created}", String(importPreview.created))
                            .replace("{updated}", String(importPreview.updated))
                            .replace("{skipped}", String(importPreview.skipped))
                            .replace("{total}", String(importPreview.total))}
                        </div>
                      </div>
                      <div className="import-preview-controls">
                        <label className="checkboxContainer" style={{ margin: 0 }}>
                          <input
                            id="importShowOnlyChanges"
                            type="checkbox"
                            checked={importShowOnlyChanges}
                            onChange={(e) => setImportShowOnlyChanges(e.target.checked)}
                          />
                          <label htmlFor="importShowOnlyChanges" style={{ cursor: 'pointer', fontSize: '12px', margin: 0, fontWeight: '400' }}>
                            {t("showChangesOnly") || "Show only changes"}
                          </label>
                        </label>
                      </div>
                    </div>
                    <div className="import-preview-scroll" role="region" aria-label={t("importPreviewSummaryPrefix")} tabIndex={0}
                      onScroll={(event) => {
                        const container = event.currentTarget;
                        if (container.scrollHeight - container.scrollTop - container.clientHeight < 200) {
                          setImportVisibleRows((count) => Math.min(count + 100, importPreview.preview.length));
                        }
                      }}>
                    <table className="table import-preview-table">
                      <colgroup>
                        <col className="import-col-action" />
                        <col className="import-col-code" />
                        <col className="import-col-barcode" />
                        <col />
                        <col className="import-col-unit" />
                        <col className="import-col-price" />
                        <col className="import-col-availability" />
                        <col className="import-col-change" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th></th>
                          <th>{t("productCode")}</th>
                          <th>{t("originalBarcode")}</th>
                          <th>{t("name")}</th>
                          <th>{t("unit")}</th>
                          <th>{t("price")}</th>
                          <th>{t("availability")}</th>
                          <th>{t("change")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.preview
                          .filter((row) => (importShowOnlyChanges ? row.action !== "skip" : true))
                          .slice(0, importVisibleRows)
                          .map((row, idx) => (
                            <tr key={`${row.barcode}-${idx}`}>
                              <td>
                                <span className={`import-change-badge ${row.action}`} title={t(`import.action.${row.action}`)}>
                                  {renderImportActionIcon(row.action)}
                                </span>
                              </td>
                              <td className="import-identifier">{row.barcode}</td>
                              <td className="import-identifier">{renderDiff(row.originalBarcode || "-", row.previousOriginalBarcode || "-")}</td>
                              <td className="import-product-name" dir="auto">{renderDiff(row.name, row.previousName)}</td>
                              <td>{row.reason === "invalid_unit" ? row.sourceUnit || "-" : renderDiff(unitLabel(row, lang === "ar"), row.previousUnit ? unitLabel({ unit: row.previousUnit, unitLabel: row.previousUnitLabel }, lang === "ar") : undefined)}</td>
                              <td>{renderPriceDiff(row.price, row.previousPrice)}</td>
                              <td>{renderAvailabilityDiff(row.hasStock, row.previousHasStock)}</td>
                              <td>{getImportReasonLabel(row.reason, row.reasonDetail)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    </div>
                  </>
                )}
                {importResult && (
                  <div className="success" style={{ marginTop: 10 }}>
                    {t("importSummary")
                      .replace("{created}", String(importResult.created))
                      .replace("{updated}", String(importResult.updated))
                      .replace("{skipped}", String(importResult.skipped))
                      .replace("{total}", String(importResult.total))}
                  </div>
                )}
              </div>
              <div className="modal-actions">
                <button className="ghost-btn" type="button" onClick={closeImportModal} disabled={importSaving}>
                  {t("cancel")}
                </button>
                <button className="primary" type="button" onClick={submitImport} disabled={importSaving || !importPreview}>
                  {importSaving ? t("saving") : t("import")}
                </button>
              </div>
            </ModalSurface>
          </div >
        )
      }
    </>
  );
};

export default ProductsPage;
