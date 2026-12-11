import { model, Schema, Document } from "mongoose";

export interface IAdminNotificationRead extends Document {
  notificationKey: string;
  readAt: Date;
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
  },
  {
    timestamps: true,
  }
);

export const AdminNotificationReadModel = model<IAdminNotificationRead>(
  "AdminNotificationRead",
  AdminNotificationReadSchema
);
