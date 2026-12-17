import { model, Schema, Types } from "mongoose";

export interface IDeletionHistoryEntry {
  status: "Pending" | "Confirmed" | "Rejected" | "Recovered";
  action: string;
  actor: "user" | "admin" | "system";
  actorLabel?: string;
  note?: string;
  timestamp: Date;
}

const DeletionHistoryEntrySchema = new Schema<IDeletionHistoryEntry>(
  {
    status: {
      type: String,
      enum: ["Pending", "Confirmed", "Rejected", "Recovered"],
      required: true,
    },
    action: { type: String, required: true, trim: true },
    actor: {
      type: String,
      enum: ["user", "admin", "system"],
      required: true,
    },
    actorLabel: { type: String, trim: true },
    note: { type: String, trim: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const AccountDeletionRequestSchema = new Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Confirmed", "Rejected", "Recovered"],
      default: "Pending",
      index: true,
    },
    requestedBy: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    scheduledDeletionAt: {
      type: Date,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
    },
    reviewedBy: {
      type: String,
      trim: true,
    },
    adminNote: {
      type: String,
      default: "",
      trim: true,
    },
    retentionExpiresAt: {
      type: Date,
    },
    confirmationEmailSent: {
      type: Boolean,
      default: false,
    },
    confirmationEmailSentAt: {
      type: Date,
    },
    archivedSnapshot: {
      type: Schema.Types.Mixed,
    },
    history: {
      type: [DeletionHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

AccountDeletionRequestSchema.index({ userId: 1, status: 1 });
AccountDeletionRequestSchema.index({ requestedAt: -1, createdAt: -1 });

export const AccountDeletionRequestModel = model(
  "AccountDeletionRequest",
  AccountDeletionRequestSchema
);
