import { Router } from "express";
import { authenticate } from "../../../middlewares/auth.middleware";
import {
  createPaymentOrder,
  verifyPayment,
  razorpayWebhookHandler,
  getMyTransactions,
  getMyInvoices,
  getMyInvoiceDetail,
  getMyInvoicePdf,
} from "./payment.controller";

const router = Router();

// Public Razorpay webhook endpoint (verified via X-Razorpay-Signature)
router.post("/webhook", razorpayWebhookHandler);

// Protected endpoints for candidates
router.post("/create-order", authenticate, createPaymentOrder);
router.post("/verify", authenticate, verifyPayment);
router.get("/my-transactions", authenticate, getMyTransactions);
router.get("/invoices", authenticate, getMyInvoices);
router.get("/invoices/:invoiceId", authenticate, getMyInvoiceDetail);
router.get("/invoices/:invoiceId/pdf", authenticate, getMyInvoicePdf);

export default router;
