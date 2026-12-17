import { Router } from "express";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";
import {
  getUsers,
  getCurrentUserHandler,
  updateCurrentUserHandler,
  getUserActivitiesHandler,
  createUserActivityHandler,
  changeUserPasswordHandler,
  toggleAccountStatusHandler,
  requestAccountDeletionHandler,
  getAccountDeletionStatusHandler,
  sendAccountDeletionOtpHandler,
  deleteCurrentUserHandler,
} from "./user.controller";

const router = Router();

// GET /api/users/me - live profile from MongoDB (accessible while deactivated so user can reactivate)
router.get("/me", authenticate, getCurrentUserHandler);

// PUT & PATCH /api/users/profile & /api/users/me - update live profile in MongoDB (active accounts only)
router.put("/profile", authenticate, requireActiveAccount, updateCurrentUserHandler);
router.put("/me", authenticate, requireActiveAccount, updateCurrentUserHandler);
router.patch("/profile", authenticate, requireActiveAccount, updateCurrentUserHandler);
router.patch("/me", authenticate, requireActiveAccount, updateCurrentUserHandler);

// PUT /api/users/change-password - update account password (active accounts only)
router.put("/change-password", authenticate, requireActiveAccount, changeUserPasswordHandler);

// Danger Zone: toggle Active <-> Deactivated status (accessible while deactivated so user can reactivate)
router.post("/account/toggle-status", authenticate, toggleAccountStatusHandler);
router.post("/account/deactivate", authenticate, (req, res, next) => {
  req.body = { ...(req.body || {}), action: "deactivate" };
  return toggleAccountStatusHandler(req, res, next);
});
router.post("/account/reactivate", authenticate, (req, res, next) => {
  req.body = { ...(req.body || {}), action: "reactivate" };
  return toggleAccountStatusHandler(req, res, next);
});

// Danger Zone: account deletion OTP, scheduled deletion (DELETION_PENDING, 30-day recovery) & status
router.post("/account/deletion-otp", authenticate, sendAccountDeletionOtpHandler);
router.post("/account/delete", authenticate, deleteCurrentUserHandler);
router.post("/account/deletion-request", authenticate, requestAccountDeletionHandler);
router.get("/account/deletion-status", authenticate, getAccountDeletionStatusHandler);
router.delete("/account", authenticate, deleteCurrentUserHandler);

// GET /api/users/getUsers
router.get("/getUsers", getUsers);

// User Activities (Strictly isolated by user_id from auth token)
router.get("/activities", authenticate, getUserActivitiesHandler);
router.post("/activity", authenticate, createUserActivityHandler);

export default router;
