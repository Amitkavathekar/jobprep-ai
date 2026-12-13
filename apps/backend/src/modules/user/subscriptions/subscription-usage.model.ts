import { Schema, model, Document, Types } from "mongoose";

export interface ISubscriptionUsage extends Document {
  userId: Types.ObjectId;
  subscriptionId?: Types.ObjectId;
  planName: string;
  mockInterviewsUsed: number;
  atsScansUsed: number;
  aiAnalysesUsed: number;
  resumeOptimizationsUsed: number;
  questionBankUsed: number;
  periodStart: Date;
  periodEnd?: Date;
  lastUsedAt?: Date;
  history: Array<{
    feature: string;
    usedAt: Date;
    metadata?: Record<string, any>;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionUsageSchema = new Schema<ISubscriptionUsage>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    subscriptionId: {
      type: Schema.Types.ObjectId,
      ref: "Subscription",
      required: false,
    },
    planName: {
      type: String,
      default: "Free",
      trim: true,
    },
    mockInterviewsUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    atsScansUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    aiAnalysesUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    resumeOptimizationsUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    questionBankUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    periodStart: {
      type: Date,
      default: Date.now,
    },
    periodEnd: {
      type: Date,
    },
    lastUsedAt: {
      type: Date,
    },
    history: [
      {
        feature: { type: String, required: true },
        usedAt: { type: Date, default: Date.now },
        metadata: { type: Schema.Types.Mixed, default: {} },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Compound index for user + period lookup
SubscriptionUsageSchema.index({ userId: 1, periodStart: -1 });
SubscriptionUsageSchema.index({ userId: 1, subscriptionId: 1, createdAt: -1 });

export const SubscriptionUsageModel = model<ISubscriptionUsage>(
  "SubscriptionUsage",
  SubscriptionUsageSchema
);
