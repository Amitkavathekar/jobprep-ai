import { Router } from "express";
import { authenticate } from "../../../middlewares/auth.middleware";
import {
  createPaymentOrder,
  verifyPayment,
  getMyTransactions,
} from "./payment.controller";

const router = Router();

// Protected endpoints for candidates
router.post("/create-order", authenticate, createPaymentOrder);
router.post("/verify", authenticate, verifyPayment);
router.get("/my-transactions", authenticate, getMyTransactions);

export default router;
