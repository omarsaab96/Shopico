import { Router } from "express";
import { authenticate, authorize, requireAnyPermissions, requirePermissions } from "../middleware/auth";
import {
  createUser,
  exportUsers,
  deleteUser,
  getUserDetails,
  listUsers,
  listAccountActivity,
  updateUser,
  updateUserBranches,
  updateUserPermissions,
} from "../controllers/userController";
import { requireBranchContext } from "../middleware/branch";

const router = Router();
router.get("/account-activity", authenticate, authorize("admin"), requireBranchContext, listAccountActivity);

router.get(
  "/",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("users:view"),
  requireBranchContext,
  listUsers
);
router.post("/export", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view"), requireBranchContext, exportUsers);
router.post("/", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view", "users:create"), requireBranchContext, createUser);
router.put("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view", "users:about:view", "users:about:manage"), requireBranchContext, updateUser);
router.get(
  "/:id",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("users:view"),
  requireAnyPermissions("users:about:view", "users:ledger:view", "users:branches:view", "users:permissions:view"),
  requireBranchContext,
  getUserDetails
);
router.put("/:id/permissions", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view", "users:permissions:view", "users:permissions:manage"), requireBranchContext, updateUserPermissions);
router.put("/:id/branches", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view", "users:branches:view", "users:branches:manage"), requireBranchContext, updateUserBranches);
router.delete("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("users:view", "users:about:view", "users:about:manage"), requireBranchContext, deleteUser);

export default router;
