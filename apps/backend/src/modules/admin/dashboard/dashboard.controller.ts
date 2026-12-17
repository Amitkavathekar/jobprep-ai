import { Request, Response, NextFunction } from "express";
import {
  getDashboardStatsService,
  getDashboardCandidatesService,
  getDashboardDrilldownService,
} from "./dashboard.service";
import { HTTP_STATUS } from "../../../constants/http-status";

// GET /api/admin/dashboard/stats
export const getDashboardStats = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { period, startDate, endDate, status } = req.query as any;
    const stats = await getDashboardStatsService({
      period,
      startDate,
      endDate,
      status,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Admin dashboard stats fetched from MongoDB",
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/dashboard/candidates
export const getDashboardCandidates = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { period, startDate, endDate, status, cardFilter, plan, search, page, limit } = req.query as any;
    const result = await getDashboardCandidatesService({
      period,
      startDate,
      endDate,
      status,
      cardFilter,
      plan,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 8,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Dashboard recent candidates fetched from MongoDB",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/dashboard/drilldown
export const getDashboardDrilldown = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { type = "total", period, startDate, endDate, status } = req.query as any;
    const candidates = await getDashboardDrilldownService(type, {
      period,
      startDate,
      endDate,
      status,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `KPI drilldown for '${type}' fetched from MongoDB`,
      data: candidates,
    });
  } catch (error) {
    next(error);
  }
};
