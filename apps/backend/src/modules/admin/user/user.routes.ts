import { Router } from "express";
import {
  getAdminUsers,
  getAdminUserDetail,
  suspendAdminUser,
  changeAdminUserPlan,
  issueAdminUserRefund,
  resetAdminUserPassword,
  getAdminDeletionRequests,
  confirmAdminDeletionRequest,
  rejectAdminDeletionRequest,
} from "./user.controller";

const router = Router();

// GET /api/admin/users
router.get("/", getAdminUsers);

// Account Deletion Approval Workflow routes (must come before /:id)
router.get("/deletion-requests", getAdminDeletionRequests);
router.patch("/deletion-requests/:requestId/confirm", confirmAdminDeletionRequest);
router.patch("/deletion-requests/:requestId/reject", rejectAdminDeletionRequest);

// GET /api/admin/users/:id
router.get("/:id", getAdminUserDetail);

// PATCH /api/admin/users/:id/suspend
router.patch("/:id/suspend", suspendAdminUser);

// PATCH /api/admin/users/:id/plan
router.patch("/:id/plan", changeAdminUserPlan);

// POST /api/admin/users/:id/refund
router.post("/:id/refund", issueAdminUserRefund);

// POST /api/admin/users/:id/reset-password
router.post("/:id/reset-password", resetAdminUserPassword);

export default router;
