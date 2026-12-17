import { model, Schema, Document } from "mongoose";

export interface IAdminNotificationRead extends Document {
  notificationKey: string;
  readAt: Date;
  dismissed?: boolean;
  dismissedAt?: Date | null;
}

const AdminNotificationReadSchema = new Schema(
  {
    notificationKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    readAt: {
      type: Date,
      default: Date.now,
    },
    dismissed: {
      type: Boolean,
      default: false,
      index: true,
    },
    dismissedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const AdminNotificationReadModel = model<IAdminNotificationRead>(
  "AdminNotificationRead",
  AdminNotificationReadSchema
);
