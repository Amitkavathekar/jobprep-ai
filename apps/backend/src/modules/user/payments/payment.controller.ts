import type { Request, Response, NextFunction } from "express";
import { HTTP_STATUS } from "../../../constants/http-status";
import {
  createRazorpayOrderService,
  verifyRazorpayPaymentService,
} from "./payment.service";
import { TransactionModel } from "./transaction.model";

// POST /api/payments/create-order
export const createPaymentOrder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    const { planId, couponCode } = req.body;

    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "User must be authenticated",
      });
      return;
    }

    if (!planId) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "planId is required",
      });
      return;
    }

    const orderData = await createRazorpayOrderService({
      userId,
      planId,
      couponCode,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Razorpay order created successfully",
      data: orderData,
    });
  } catch (error: any) {
    next(error);
  }
};

// POST /api/payments/verify
export const verifyPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      couponCode,
    } = req.body;

    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "User must be authenticated",
      });
      return;
    }

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !planId) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Missing required payment verification parameters",
      });
      return;
    }

    const result = await verifyRazorpayPaymentService({
      userId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      couponCode,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error: any) {
    next(error);
  }
};

// GET /api/payments/my-transactions
export const getMyTransactions = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userEmail = (req as any).user?.email;

    const transactions = await TransactionModel.find({ userEmail })
      .sort({ createdAt: -1 })
      .lean();

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: transactions,
    });
  } catch (error: any) {
    next(error);
  }
};
