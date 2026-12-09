import { Router } from "express";
import {
  getDashboardStats,
  getDashboardCandidates,
  getDashboardDrilldown,
} from "./dashboard.controller";

const router = Router();

// GET /api/admin/dashboard/stats
router.get("/stats", getDashboardStats);

// GET /api/admin/dashboard/candidates
router.get("/candidates", getDashboardCandidates);

// GET /api/admin/dashboard/drilldown
router.get("/drilldown", getDashboardDrilldown);

export default router;
