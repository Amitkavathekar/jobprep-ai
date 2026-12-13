import { model, Schema, Document, Types } from "mongoose";

export interface ITransaction extends Document {
  id?: string;
  transactionId: string;
  userId?: Types.ObjectId;
  paymentId?: any;
  gatewayTransactionId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  planId?: Types.ObjectId;
  couponCode?: string;
  currency?: string;
  invoiceId?: Types.ObjectId;
  invoiceNumber?: string;
  statusId?: any;
  status?: string;
  planName?: string;
  userName?: string;
  userEmail?: string;
  gatewayName?: string;
  refundId?: any;
  amount: number;
  reason?: string;
  attemptNumber?: number;
  failureReason?: string;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TransactionSchema = new Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    paymentId: {
      type: Schema.Types.Mixed,
    },
    gatewayTransactionId: {
      type: String,
      trim: true,
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      index: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: "MembershipPlan",
    },
    couponCode: {
      type: String,
      trim: true,
    },
    currency: {
      type: String,
      default: "INR",
      trim: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
    },
    invoiceNumber: {
      type: String,
      trim: true,
    },
    statusId: {
      type: Schema.Types.Mixed,
    },
    status: {
      type: String,
      enum: ["Success", "Pending", "Failed", "Refunded"],
      default: "Success",
    },
    planName: {
      type: String,
      default: "Membership Plan",
    },
    userName: {
      type: String,
      default: "Candidate",
    },
    userEmail: {
      type: String,
      default: "",
    },
    gatewayName: {
      type: String,
      default: "Razorpay",
    },
    refundId: {
      type: Schema.Types.Mixed,
    },
    amount: {
      type: Number,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
    },
    attemptNumber: {
      type: Number,
      default: 1,
    },
    failureReason: {
      type: String,
      trim: true,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc: any, ret: any) {
        ret.id = ret.transactionId || (ret._id ? ret._id.toString() : "");
        return ret;
      },
    },
  }
);

TransactionSchema.index({ status: 1, completedAt: -1, createdAt: -1 });
TransactionSchema.index({ userId: 1, createdAt: -1 });
TransactionSchema.index({ userEmail: 1 });
TransactionSchema.index({ gatewayTransactionId: 1 });

export const TransactionModel = model<ITransaction>(
  "Transaction",
  TransactionSchema
);
