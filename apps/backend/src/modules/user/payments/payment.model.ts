import { model, Schema, Types } from "mongoose";

const PaymentSchema = new Schema(
  {
    paymentId: {
      type: String,
      required: true,
      unique: true,
    },

    transactionId: {
      type: Types.ObjectId,
      ref: "Transaction",
    },

    userId: {
      type: Types.ObjectId,
      ref: "User",
      required: true,
    },

    subscriptionId: {
      type: Types.ObjectId,
      ref: "Subscription",
      required: true,
    },

    couponId: {
      type: Types.ObjectId,
      ref: "Coupon",
    },

    gatewayName: {
      type: String,
      trim: true,
    },

    orderId: {
      type: String,
      trim: true,
      index: true,
    },

    amount: {
      type: Number,
    },

    currency: {
      type: String,
      default: "INR",
      trim: true,
    },

    paymentMethod: {
      type: String,
      trim: true,
    },

    invoiceId: {
      type: Types.ObjectId,
      ref: "Invoice",
    },

    paymentMethodId: {
      type: Types.ObjectId,
      ref: "PaymentMethod",
    },

    statusId: {
      type: Types.ObjectId,
      ref: "Status",
      required: true,
    },

    paidAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

PaymentSchema.index({ userId: 1, paidAt: -1, createdAt: -1 });

export const PaymentModel = model("Payment", PaymentSchema);
