import notificationCampaignRoutes from "./notificationCampaign.routes";
import cashSettlementRoutes from "./cashSettlement.routes";
import notificationRoutes from "./notification.routes";
import { Router } from "express";
import authRoutes from "./auth.routes";
import categoryRoutes from "./category.routes";
import productRoutes from "./product.routes";
import cartRoutes from "./cart.routes";
import orderRoutes from "./order.routes";
import walletRoutes from "./wallet.routes";
import pointsRoutes from "./points.routes";
import settingsRoutes from "./settings.routes";
import uploadRoutes from "./upload.routes";
import userRoutes from "./user.routes";
import auditRoutes from "./audit.routes";
import addressRoutes from "./address.routes";
import announcementRoutes from "./announcement.routes";
import couponRoutes from "./coupon.routes";
import branchRoutes from "./branch.routes";
import currencyRoutes from "./currency.routes";

import bannerRoutes from "./banner.routes";

const router = Router();
router.use("/banners", bannerRoutes);

router.get("/health", (_req, res) => res.json({ success: true, message: "OK" }));
router.use("/auth", authRoutes);
router.use("/notifications", notificationRoutes);
router.use("/notification-campaigns", notificationCampaignRoutes);
router.use("/categories", categoryRoutes);
router.use("/products", productRoutes);
router.use("/cart", cartRoutes);
router.use("/orders", orderRoutes);
router.use("/cash-settlements", cashSettlementRoutes);
router.use("/wallet", walletRoutes);
router.use("/points", pointsRoutes);
router.use("/settings", settingsRoutes);
router.use("/uploads", uploadRoutes);
router.use("/users", userRoutes);
router.use("/audit", auditRoutes);
router.use("/addresses", addressRoutes);
router.use("/announcements", announcementRoutes);
router.use("/coupons", couponRoutes);
router.use("/branches", branchRoutes);
router.use("/currencies", currencyRoutes);

export default router;
