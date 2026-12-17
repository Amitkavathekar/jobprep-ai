
import { NextFunction, Request, Response } from "express";
import { verifyToken } from "../shared/utils/jwt.utils";
import { HTTP_STATUS } from "../constants/http-status";
import { UserModel } from "../modules/user/users/user.model";

const AUTH_STATUS_CACHE_TTL_MS = 20_000;
const AUTH_STATUS_CACHE_MAX_SIZE = 5_000;

interface CachedAuthUserState {
  exists: boolean;
  status: string;
  isDeleted: boolean;
  expiresAt: number;
}

const authUserStateCache = new Map<string, CachedAuthUserState>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserStateCache.delete(String(userId));
    return;
  }
  authUserStateCache.clear();
}

async function getAuthUserState(userId: string): Promise<CachedAuthUserState> {
  const key = String(userId);
  const now = Date.now();
  const cached = authUserStateCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const dbUser = await UserModel.findById(key)
    .select("status isDeleted suspendedUntil")
    .lean();

  let resolvedStatus = dbUser?.status || "Active";
  if (
    dbUser &&
    resolvedStatus === "Suspended" &&
    (dbUser as any).suspendedUntil &&
    Date.now() >= new Date((dbUser as any).suspendedUntil).getTime()
  ) {
    await UserModel.updateOne(
      { _id: dbUser._id },
      {
        $set: {
          status: "Active",
          failedLoginAttempts: 0,
          failedOtpAttempts: 0,
          suspendedUntil: null,
          suspensionReason: "",
          autoSuspendedAt: null,
        },
      }
    ).catch(() => {});
    resolvedStatus = "Active";
  }

  const state: CachedAuthUserState = dbUser
    ? {
        exists: true,
        status: resolvedStatus,
        isDeleted: Boolean((dbUser as any).isDeleted),
        expiresAt: now + AUTH_STATUS_CACHE_TTL_MS,
      }
    : {
        exists: false,
        status: "Deleted",
        isDeleted: true,
        expiresAt: now + AUTH_STATUS_CACHE_TTL_MS,
      };

  if (authUserStateCache.size >= AUTH_STATUS_CACHE_MAX_SIZE) {
    const firstKey = authUserStateCache.keys().next().value;
    if (firstKey) authUserStateCache.delete(firstKey);
  }
  authUserStateCache.set(key, state);
  return state;
}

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
      const dbUser = await getAuthUserState(String(userId));

      if (!dbUser.exists) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          message: "Account not found",
        });
      }

      if (dbUser.isDeleted || dbUser.status === "Deleted") {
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
    const dbUser = await getAuthUserState(String(user.id || user._id));
    if (!dbUser.exists || dbUser.isDeleted || dbUser.status === "Deleted") {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        accountDeleted: true,
        message: "Your account has been deleted and can no longer be accessed.",
      });
    }
    status = dbUser.status;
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


