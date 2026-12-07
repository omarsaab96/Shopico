import { Router } from "express";
import multer from "multer";
import { getProductSummary, unpublishProductsWithoutImages, bulkUpdateCategories, bulkUpdatePrices, createProduct, deleteProduct, getProduct, importProductsFromExcel, listAllProductsAdmin, listProducts, listProductsAdminPaginated, previewProductsImport, updateProduct } from "../controllers/productController";
import { authenticate, authorize, requirePermissions } from "../middleware/auth";
import { attachBranchContext, requireBranchContext } from "../middleware/branch";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.get("/", attachBranchContext, listProducts);
router.get("/staff/catalog", authenticate, authorize("staff", "admin", "manager"), requirePermissions("products:view"), requireBranchContext, listProductsAdminPaginated);
router.get("/summary", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view"), requireBranchContext, getProductSummary);
router.get(
  "/admin/all",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("products:view"),
  requireBranchContext,
  listAllProductsAdmin
);
router.get(
  "/admin",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("products:view"),
  requireBranchContext,
  listProductsAdminPaginated
);
router.post("/unpublish-without-images", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, unpublishProductsWithoutImages);
router.post("/bulk-price", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, bulkUpdatePrices);
router.post("/bulk-category", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, bulkUpdateCategories);
router.post(
  "/import",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("products:view", "products:import"),
  requireBranchContext,
  upload.single("file"),
  importProductsFromExcel
);
router.post(
  "/import/preview",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("products:view", "products:import"),
  requireBranchContext,
  upload.single("file"),
  previewProductsImport
);
router.get("/:id", attachBranchContext, getProduct);
router.post("/", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, createProduct);
router.put("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, updateProduct);
router.delete("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("products:view", "products:manage"), requireBranchContext, deleteProduct);

export default router;
