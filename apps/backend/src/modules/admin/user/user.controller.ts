import { Request, Response, NextFunction } from "express";
import {
  getAdminUsersService,
  getAdminUserDetailService,
  suspendAdminUserService,
  changeAdminUserPlanService,
  issueAdminUserRefundService,
  resetAdminUserPasswordService,
  getAdminDeletionRequestsService,
  confirmDeletionRequestService,
  rejectDeletionRequestService,
} from "./user.service";
import { HTTP_STATUS } from "../../../constants/http-status";

// GET /api/admin/users
export const getAdminUsers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const users = await getAdminUsersService();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Admin users fetched successfully from MongoDB",
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/users/:id
export const getAdminUserDetail = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const user = await getAdminUserDetailService(id);
    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Candidate not found",
      });
      return;
    }
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Candidate detail fetched successfully",
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/users/:id/suspend
export const suspendAdminUser = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const user = await suspendAdminUserService(id);
    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Candidate not found",
      });
      return;
    }
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Candidate account status updated to ${user.status}`,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/users/:id/plan
export const changeAdminUserPlan = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const { plan } = req.body;
    if (!plan) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Plan name is required",
      });
      return;
    }
    const user = await changeAdminUserPlanService(id, plan);
    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Candidate not found",
      });
      return;
    }
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Candidate plan updated to ${plan}`,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/admin/users/:id/refund
export const issueAdminUserRefund = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const { amount = "₹0" } = req.body;
    const result = await issueAdminUserRefundService(id, amount);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/admin/users/:id/reset-password
export const resetAdminUserPassword = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const result = await resetAdminUserPasswordService(id);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/users/deletion-requests
export const getAdminDeletionRequests = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const result = await getAdminDeletionRequestsService();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Account deletion requests fetched successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/users/deletion-requests/:requestId/confirm
export const confirmAdminDeletionRequest = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const requestId = String(req.params.requestId || "");
    const adminNote = typeof req.body?.adminNote === "string" ? req.body.adminNote : "";
    const adminEmail = (req as any).user?.email || "System Admin";
    const result = await confirmDeletionRequestService(requestId, adminNote, adminEmail);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error?.message?.includes("not found")) {
      res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: error.message });
      return;
    }
    if (error?.message?.includes("already been")) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

// PATCH /api/admin/users/deletion-requests/:requestId/reject
export const rejectAdminDeletionRequest = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const requestId = String(req.params.requestId || "");
    const adminNote = typeof req.body?.adminNote === "string" ? req.body.adminNote : "";
    const adminEmail = (req as any).user?.email || "System Admin";
    const result = await rejectDeletionRequestService(requestId, adminNote, adminEmail);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    if (error?.message?.includes("not found")) {
      res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: error.message });
      return;
    }
    if (error?.message?.includes("already been")) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};
