import type { Request, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { HTTP_STATUS } from "../../../constants/http-status";
import {
  createRazorpayOrderService,
  handleRazorpayWebhookService,
  verifyRazorpayPaymentService,
} from "./payment.service";
import {
  getUserInvoiceByIdService,
  getUserInvoicePdfService,
  getUserInvoicesService,
} from "./invoice.service";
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

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature ||
      !planId
    ) {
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

// POST /api/payments/webhook (Public - verified via X-Razorpay-Signature)
export const razorpayWebhookHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const eventId = req.headers["x-razorpay-event-id"];
    const rawBody: Buffer | undefined = (req as any).rawBody;

    if (!signature || typeof signature !== "string") {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Missing X-Razorpay-Signature header",
      });
      return;
    }

    const payloadBuffer =
      rawBody && Buffer.isBuffer(rawBody)
        ? rawBody
        : Buffer.from(JSON.stringify(req.body || {}), "utf8");

    const result = await handleRazorpayWebhookService({
      rawBody: payloadBuffer,
      signature,
      eventId: typeof eventId === "string" ? eventId : undefined,
      parsedBody: req.body,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error("[RazorpayWebhook] Error handling webhook:", error);
    const statusCode =
      error?.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
    res.status(statusCode).json({
      success: false,
      message: error?.message || "Webhook processing failed",
    });
  }
};

// GET /api/payments/my-transactions
export const getMyTransactions = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    const userEmail = (req as any).user?.email;

    const filterConditions: any[] = [];
    if (userId && Types.ObjectId.isValid(userId)) {
      filterConditions.push({ userId: new Types.ObjectId(userId) });
    }
    if (userEmail) {
      filterConditions.push({ userEmail });
    }

    const transactions =
      filterConditions.length > 0
        ? await TransactionModel.find({ $or: filterConditions })
            .sort({ createdAt: -1 })
            .lean()
        : [];

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: transactions,
    });
  } catch (error: any) {
    next(error);
  }
};

// GET /api/payments/invoices
export const getMyInvoices = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "User must be authenticated",
      });
      return;
    }

    const invoices = await getUserInvoicesService(userId);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: invoices,
    });
  } catch (error: any) {
    next(error);
  }
};

// GET /api/payments/invoices/:invoiceId
export const getMyInvoiceDetail = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    const invoiceId = String(req.params.invoiceId || "");

    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "User must be authenticated",
      });
      return;
    }

    const invoice = await getUserInvoiceByIdService(userId, invoiceId);
    if (!invoice) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Invoice not found",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: invoice,
    });
  } catch (error: any) {
    next(error);
  }
};

// GET /api/payments/invoices/:invoiceId/pdf
export const getMyInvoicePdf = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    const invoiceId = String(req.params.invoiceId || "");
    const isDownload =
      req.query.download === "1" || req.query.download === "true";

    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "User must be authenticated",
      });
      return;
    }

    const result = await getUserInvoicePdfService(userId, invoiceId);
    if (!result) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Invoice not found",
      });
      return;
    }

    const { invoice, pdfBuffer } = result;
    const disposition = isDownload ? "attachment" : "inline";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${invoice.pdfFileName}"`
    );
    res.setHeader("Content-Length", String(pdfBuffer.length));
    res.setHeader("Cache-Control", "private, max-age=86400, immutable");
    res.status(HTTP_STATUS.OK).send(pdfBuffer);
  } catch (error: any) {
    next(error);
  }
};
