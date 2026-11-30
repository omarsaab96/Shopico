import { Router } from "express";
import { createCategory, deleteCategory, getCategories, reorderCategories, updateCategory } from "../controllers/categoryController";
import { authenticate, authorize, requirePermissions } from "../middleware/auth";
import { attachBranchContext, requireBranchContext } from "../middleware/branch";

const router = Router();

router.get("/", attachBranchContext, getCategories);
router.post("/", authenticate, authorize("admin", "manager", "staff"), requirePermissions("categories:view", "categories:manage"), requireBranchContext, createCategory);
router.put("/reorder", authenticate, authorize("admin", "manager", "staff"), requirePermissions("categories:view", "categories:manage"), requireBranchContext, reorderCategories);
router.put("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("categories:view", "categories:manage"), requireBranchContext, updateCategory);
router.delete("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("categories:view", "categories:manage"), requireBranchContext, deleteCategory);

export default router;
