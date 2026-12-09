import { Router } from "express";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";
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
router.post("/create-order", authenticate, requireActiveAccount, createPaymentOrder);
router.post("/verify", authenticate, requireActiveAccount, verifyPayment);
router.get("/my-transactions", authenticate, requireActiveAccount, getMyTransactions);
router.get("/invoices", authenticate, requireActiveAccount, getMyInvoices);
router.get("/invoices/:invoiceId", authenticate, requireActiveAccount, getMyInvoiceDetail);
router.get("/invoices/:invoiceId/pdf", authenticate, requireActiveAccount, getMyInvoicePdf);

export default router;
