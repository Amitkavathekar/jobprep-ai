import { Router, Request, Response, NextFunction } from "express";
import {
  sendAccountRecoveryOtp,
  verifyOtpAndRecoverAccount,
} from "../users/account-lifecycle.service";
import { HTTP_STATUS } from "@/constants/http-status";

const router = Router();

// POST /api/auth/recover-account/send-otp
router.post(
  "/recover-account/send-otp",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await sendAccountRecoveryOtp(req.body?.email || "");
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/recover-account/verify
router.post(
  "/recover-account/verify",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await verifyOtpAndRecoverAccount(
        req.body?.email || "",
        req.body?.otp || ""
      );
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
