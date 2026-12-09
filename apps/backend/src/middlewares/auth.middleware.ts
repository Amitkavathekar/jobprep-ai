
import { NextFunction, Request, Response } from "express";
import { verifyToken } from "../shared/utils/jwt.utils";
import { HTTP_STATUS } from "../constants/http-status";
import { UserModel } from "../modules/user/users/user.model";

// Required authentication (verifies token & blocks deleted/suspended accounts)
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: "Authentication token is required",
    });
  }

  try {
    const user: any = verifyToken(token);
    (req as any).user = user;

    if (user?.role === "admin" || user?.id === "admin") {
      return next();
    }

    const userId = user?.id || user?._id;
    if (userId) {
      const dbUser = await UserModel.findById(userId)
        .select("status isDeleted")
        .lean();

      if (!dbUser) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          message: "Account not found",
        });
      }

      if ((dbUser as any).isDeleted || dbUser.status === "Deleted") {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          accountDeleted: true,
          message: "Your account has been deleted and can no longer be accessed.",
        });
      }

      if (dbUser.status === "Suspended") {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          accountSuspended: true,
          message: "Your account has been suspended. Please contact support.",
        });
      }

      (req as any).userStatus = dbUser.status || "Active";
    }

    return next();
  } catch {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};

// Blocks deactivated accounts from accessing protected features while allowing them
// to access profile / Danger Zone endpoints needed to reactivate.
export const requireActiveAccount = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const user: any = (req as any).user;
  if (!user || user?.role === "admin" || user?.id === "admin") {
    return next();
  }

  let status = (req as any).userStatus as string | undefined;
  if (!status && (user?.id || user?._id)) {
    const dbUser = await UserModel.findById(user.id || user._id)
      .select("status isDeleted")
      .lean();
    if (dbUser?.isDeleted || dbUser?.status === "Deleted") {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        accountDeleted: true,
        message: "Your account has been deleted and can no longer be accessed.",
      });
    }
    status = dbUser?.status;
  }

  if (status === "Deactivated") {
    return res.status(HTTP_STATUS.FORBIDDEN).json({
      success: false,
      accountDeactivated: true,
      message:
        "Your account is currently deactivated. Please reactivate your account in Danger Zone to access this feature.",
    });
  }

  return next();
};


