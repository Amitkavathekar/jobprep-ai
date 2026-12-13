import { model, Schema, Types, Document } from "mongoose";

export interface IInvoiceGstDetails {
  applicable: boolean;
  rate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  companyGstin?: string;
}

export interface IInvoice extends Document {
  invoiceNumber: string;
  userId: Types.ObjectId;
  paymentId?: Types.ObjectId;
  transactionId?: Types.ObjectId;
  subscriptionId?: Types.ObjectId;
  razorpayPaymentId: string;
  razorpayOrderId: string;
  customerName: string;
  customerEmail: string;
  planId?: Types.ObjectId;
  planName: string;
  planDuration?: string;
  currency: string;
  amount: number;
  subtotalAmount: number;
  discountAmount: number;
  couponCode?: string;
  gstDetails: IInvoiceGstDetails;
  transactionStatus: "Pending" | "Success" | "Failed" | "Refunded";
  paymentGateway: string;
  paymentMethod?: string;
  paymentDate: Date;
  issuedAt: Date;
  pdfFileName: string;
  pdfMimeType: string;
  pdfSizeBytes: number;
  pdfStorage: "mongodb" | "regenerable";
  pdfBuffer?: Buffer;
  pdfSha256?: string;
  pdfAccessPath: string;
  emailStatus: "pending" | "sending" | "sent" | "failed";
  emailSentAt?: Date;
  emailMessageId?: string;
  emailRecipient?: string;
  emailAttempts: number;
  lastEmailError?: string;
  webhookEventIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

const GstDetailsSchema = new Schema<IInvoiceGstDetails>(
  {
    applicable: { type: Boolean, default: false },
    rate: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    totalTaxAmount: { type: Number, default: 0 },
    companyGstin: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const InvoiceSchema = new Schema<IInvoice>(
  {
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      index: true,
    },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      index: true,
    },
    subscriptionId: {
      type: Schema.Types.ObjectId,
      ref: "Subscription",
    },
    razorpayPaymentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    razorpayOrderId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: "MembershipPlan",
    },
    planName: {
      type: String,
      required: true,
      trim: true,
    },
    planDuration: {
      type: String,
      trim: true,
      default: "",
    },
    currency: {
      type: String,
      default: "INR",
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    subtotalAmount: {
      type: Number,
      required: true,
    },
    discountAmount: {
      type: Number,
      default: 0,
    },
    couponCode: {
      type: String,
      trim: true,
    },
    gstDetails: {
      type: GstDetailsSchema,
      default: () => ({
        applicable: false,
        rate: 0,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTaxAmount: 0,
        companyGstin: "",
      }),
    },
    transactionStatus: {
      type: String,
      enum: ["Pending", "Success", "Failed", "Refunded"],
      default: "Success",
    },
    paymentGateway: {
      type: String,
      default: "Razorpay",
      trim: true,
    },
    paymentMethod: {
      type: String,
      trim: true,
    },
    paymentDate: {
      type: Date,
      required: true,
    },
    issuedAt: {
      type: Date,
      default: Date.now,
    },
    pdfFileName: {
      type: String,
      required: true,
      trim: true,
    },
    pdfMimeType: {
      type: String,
      default: "application/pdf",
    },
    pdfSizeBytes: {
      type: Number,
      default: 0,
    },
    pdfStorage: {
      type: String,
      enum: ["mongodb", "regenerable"],
      default: "mongodb",
    },
    pdfBuffer: {
      type: Buffer,
      select: false,
    },
    pdfSha256: {
      type: String,
      trim: true,
    },
    pdfAccessPath: {
      type: String,
      required: true,
      trim: true,
    },
    emailStatus: {
      type: String,
      enum: ["pending", "sending", "sent", "failed"],
      default: "pending",
    },
    emailSentAt: {
      type: Date,
    },
    emailMessageId: {
      type: String,
      trim: true,
    },
    emailRecipient: {
      type: String,
      trim: true,
    },
    emailAttempts: {
      type: Number,
      default: 0,
    },
    lastEmailError: {
      type: String,
      trim: true,
    },
    webhookEventIds: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc: any, ret: any) {
        ret.id = ret.invoiceNumber || (ret._id ? ret._id.toString() : "");
        delete ret.pdfBuffer;
        return ret;
      },
    },
  }
);

InvoiceSchema.index({ userId: 1, paymentDate: -1 });
InvoiceSchema.index({ webhookEventIds: 1 });

export const InvoiceModel = model<IInvoice>("Invoice", InvoiceSchema);

const InvoiceCounterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    seq: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const InvoiceCounterModel = model("InvoiceCounter", InvoiceCounterSchema);
