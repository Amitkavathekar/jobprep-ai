import { Router } from "express";
import { getAdminPlans } from "../../admin/plan/plan.controller";
import {
  getMySubscriptionHandler,
  checkFeatureLimitHandler,
  consumeFeatureLimitHandler,
} from "./subscription.controller";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";

const router = Router();

// GET /api/subscriptions/plans (Public / Authenticated - fetch dynamic plans)
router.get("/plans", getAdminPlans);

// GET /api/subscriptions/my-subscription (Authenticated - user's active plan, usage, limits)
router.get("/my-subscription", authenticate, getMySubscriptionHandler);

// POST /api/subscriptions/check-limit (Authenticated - validate specific feature allowance)
router.post("/check-limit", authenticate, requireActiveAccount, checkFeatureLimitHandler);

// POST /api/subscriptions/consume-limit (Authenticated - check and increment feature usage)
router.post("/consume-limit", authenticate, requireActiveAccount, consumeFeatureLimitHandler);

export default router;
