import { Request, Response, NextFunction } from "express";
import {
  getAllUsers,
  changeUserPassword,
  deleteUserAccount,
  toggleUserAccountStatus,
  requestAccountDeletion,
  getUserDeletionStatus,
  sendAccountDeletionOtpService,
} from "./user.service";
import { UserModel } from "./user.model";
import { getUserActivities, logUserActivity } from "./user-activity.service";
import { HTTP_STATUS } from "../../../constants/http-status";
import { hashPassword } from "../../../shared/utils/password.util";
import { getUserSubscriptionAndUsage } from "../subscriptions/subscription-limit.service";
import { ApiError } from "../../../errors/ApiError";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";

// GET /api/users/me - strictly retrieves the calling user's live profile from MongoDB
export const getCurrentUserHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (userId === "admin") {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: "Admin user profile fetched",
        data: {
          _id: "admin",
          id: "admin",
          fullName: "System Admin",
          email: (req as any).user?.email || "admin@jobprep.ai",
          role: "admin",
        },
      });
    }

    const [user, subscriptionDetails] = await Promise.all([
      UserModel.findById(userId).lean(),
      getUserSubscriptionAndUsage(userId).catch((subErr) => {
        console.warn("Could not retrieve subscription details for user:", subErr);
        return null;
      }),
    ]);

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "User not found",
      });
    }

    const { passwordHash, ...safeUser } = user;

    const userData: any = {
      ...safeUser,
      id: user._id.toString(),
      status: user.status || "Active",
      deletionStatus: (user as any).deletionStatus || "None",
      hasPassword: Boolean(passwordHash),
      hasActiveSubscription: Boolean(subscriptionDetails?.hasActiveSubscription),
      isSubscribed: Boolean(subscriptionDetails?.hasActiveSubscription),
      plan: subscriptionDetails?.plan?.name || user.plan || "Free",
      planId: subscriptionDetails?.plan?.id || undefined,
      planExpiry: subscriptionDetails?.expiryDate || user.planExpiry || undefined,
      subscription: subscriptionDetails || undefined,
      usage: subscriptionDetails?.usage || undefined,
    };

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Current user profile fetched from database",
      data: userData,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/profile or /me - updates the calling user's profile in MongoDB
export const updateCurrentUserHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (userId === "admin") {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: "Admin profile updated successfully",
        data: {
          _id: "admin",
          id: "admin",
          role: "admin",
          ...req.body,
        },
      });
    }

    const {
      fullName,
      full_name,
      avatarUrl,
      avatar_url,
      professionalTitle,
      professional_title,
      phoneNo,
      phone_no,
      portfolioUrl,
      portfolio_url,
      bio,
      github,
      linkedin,
      location,
      degree,
      field_of_study,
      institution,
      start_month,
      start_year,
      end_month,
      end_year,
      educationList,
      language,
      timezone,
      password,
    } = req.body;

    const updateData: Record<string, any> = {};

    const resolvedFullName = fullName !== undefined ? fullName : full_name;
    if (resolvedFullName !== undefined) {
      const trimmedName = String(resolvedFullName).trim();
      if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 50) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: "Full name must be between 2 and 50 characters",
        });
      }
      if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(trimmedName)) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: "Full name can only contain letters and spaces",
        });
      }
      updateData.fullName = trimmedName;
    }

    const resolvedAvatarUrl = avatarUrl !== undefined ? avatarUrl : avatar_url;
    if (resolvedAvatarUrl !== undefined) updateData.avatarUrl = resolvedAvatarUrl;

    const resolvedTitle = professionalTitle !== undefined ? professionalTitle : professional_title;
    if (resolvedTitle !== undefined) updateData.professionalTitle = String(resolvedTitle).trim();

    const resolvedPhone = phoneNo !== undefined ? phoneNo : phone_no;
    if (resolvedPhone !== undefined) {
      const trimmedPhone = String(resolvedPhone).trim();
      if (trimmedPhone) {
        const digitsOnly = trimmedPhone.replace(/\D/g, "");
        if (digitsOnly.length < 10 || digitsOnly.length > 15) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: "Please enter a valid phone number (10 to 15 digits)",
          });
        }
      }
      updateData.phoneNo = trimmedPhone;
    }

    const isValidHttpUrl = (val: string) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    };

    const resolvedPortfolio = portfolioUrl !== undefined ? portfolioUrl : portfolio_url;
    if (resolvedPortfolio !== undefined) {
      const trimmed = String(resolvedPortfolio).trim();
      if (trimmed && !isValidHttpUrl(trimmed)) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: "Portfolio URL must be a valid http(s) URL",
        });
      }
      updateData.portfolioUrl = trimmed;
    }

    if (bio !== undefined) updateData.bio = String(bio).trim();
    if (github !== undefined) {
      const trimmed = String(github).trim();
      if (trimmed && !isValidHttpUrl(trimmed)) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: "GitHub URL must be a valid http(s) URL",
        });
      }
      updateData.github = trimmed;
    }
    if (linkedin !== undefined) {
      const trimmed = String(linkedin).trim();
      if (trimmed && !isValidHttpUrl(trimmed)) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: "LinkedIn URL must be a valid http(s) URL",
        });
      }
      updateData.linkedin = trimmed;
    }
    if (location !== undefined) updateData.location = String(location).trim();
    if (degree !== undefined) updateData.degree = degree;
    if (field_of_study !== undefined) updateData.field_of_study = field_of_study;
    if (institution !== undefined) updateData.institution = institution;
    if (start_month !== undefined) updateData.start_month = start_month;
    if (start_year !== undefined) updateData.start_year = start_year;
    if (end_month !== undefined) updateData.end_month = end_month;
    if (end_year !== undefined) updateData.end_year = end_year;
    if (educationList !== undefined) updateData.educationList = educationList;
    if (language !== undefined) updateData.language = String(language).trim() || "en";
    if (timezone !== undefined) updateData.timezone = String(timezone).trim() || "Asia/Kolkata";
    updateData.profile_completed = true;

    if (password && typeof password === "string" && !password.includes("••")) {
      updateData.passwordHash = await hashPassword(password);
    }

    const updatedUser = await UserModel.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { new: true, runValidators: true }
    ).select("-passwordHash");

    if (!updatedUser) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "User not found",
      });
    }

    invalidateAdminUsersCache();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Profile updated successfully in database",
      data: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};


// GET /api/users/getUsers
export const getUsers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await getAllUsers();

    return res.status(HTTP_STATUS.OK).json({
      message: "Users fetched successfully",
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/users/activities - strictly authenticated to the calling user
export const getUserActivitiesHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to retrieve user activities",
      });
    }

    const limit = Math.min(Number(req.query.limit) || 10, 50);
    const activities = await getUserActivities(userId, limit);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "User activities fetched successfully",
      data: activities,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/users/activity - log an activity for the calling user
export const createUserActivityHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to create activity",
      });
    }

    const { type, title, description, metadata } = req.body;
    if (!type || !title) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Activity 'type' and 'title' are required",
      });
    }

    const activity = await logUserActivity(userId, type, title, description, metadata);

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Activity logged successfully",
      data: activity,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/change-password - change password for the authenticated user
export const changeUserPasswordHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    const result = await changeUserPassword(userId, {
      currentPassword,
      newPassword,
      confirmPassword,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: { hasPassword: true },
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// POST /api/users/account/toggle-status - toggle Active <-> Deactivated status
export const toggleAccountStatusHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const action = req.body?.action as "deactivate" | "reactivate" | undefined;
    const result = await toggleUserAccountStatus(userId, action);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// POST /api/users/account/deletion-otp - send OTP to verify identity before self-deletion
export const sendAccountDeletionOtpHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const result = await sendAccountDeletionOtpService(String(userId));
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// POST /api/users/account/deletion-request - verify password or OTP and schedule permanent deletion (30-day grace)
export const requestAccountDeletionHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
    const verificationMethod =
      req.body?.verificationMethod === "otp" ? "otp" : req.body?.verificationMethod === "password" ? "password" : undefined;
    const password = typeof req.body?.password === "string" ? req.body.password : undefined;
    const otp = typeof req.body?.otp === "string" ? req.body.otp : undefined;

    const result = await requestAccountDeletion(String(userId), reason, {
      verificationMethod,
      password,
      otp,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// GET /api/users/account/deletion-status - retrieve deletion request status and history from MongoDB
export const getAccountDeletionStatusHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const result = await getUserDeletionStatus(userId);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Deletion status fetched",
      data: result,
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// POST /api/users/account/delete & DELETE /api/users/account - schedule permanent deletion with 30-day recovery window
export const deleteCurrentUserHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
    const verificationMethod =
      req.body?.verificationMethod === "otp" ? "otp" : req.body?.verificationMethod === "password" ? "password" : undefined;
    const password = typeof req.body?.password === "string" ? req.body.password : undefined;
    const otp = typeof req.body?.otp === "string" ? req.body.otp : undefined;

    const result = await deleteUserAccount(String(userId), reason, {
      verificationMethod,
      password,
      otp,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};
