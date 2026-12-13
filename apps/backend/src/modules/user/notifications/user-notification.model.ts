import { model, Schema, Document, Types } from "mongoose";

export interface IUserNotification extends Document {
  notificationId: string;
  ruleId: string;
  type: "coupon" | "maintenance" | "renewal" | "support" | "system";
  title: string;
  message: string;
  audience: "all" | "user";
  targetUserId?: Types.ObjectId | null;
  metadata?: Record<string, any>;
  readBy: string[];
  dismissedBy: string[];
  expiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserNotificationSchema = new Schema(
  {
    notificationId: {
      type: String,
      required: true,
      unique: true,
    },
    ruleId: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["coupon", "maintenance", "renewal", "support", "system"],
      default: "system",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    audience: {
      type: String,
      enum: ["all", "user"],
      default: "all",
    },
    targetUserId: {
      type: Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    readBy: {
      type: [String],
      default: [],
    },
    dismissedBy: {
      type: [String],
      default: [],
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc: any, ret: any) {
        ret.id = ret.notificationId || (ret._id ? ret._id.toString() : "");
        return ret;
      },
    },
  }
);

UserNotificationSchema.index({ audience: 1, targetUserId: 1, createdAt: -1 });
UserNotificationSchema.index({ expiresAt: 1 });

export const UserNotificationModel = model<IUserNotification>(
  "UserNotification",
  UserNotificationSchema
);

export interface INotificationDeliveryLog extends Document {
  ruleId: string;
  userId: string;
  referenceKey: string;
  channel: "email" | "website";
  deliveredAt: Date;
}

const NotificationDeliveryLogSchema = new Schema(
  {
    ruleId: {
      type: String,
      required: true,
    },
    userId: {
      type: String,
      required: true,
    },
    referenceKey: {
      type: String,
      required: true,
    },
    channel: {
      type: String,
      enum: ["email", "website"],
      required: true,
    },
    deliveredAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

NotificationDeliveryLogSchema.index(
  { ruleId: 1, userId: 1, referenceKey: 1 },
  { unique: true }
);

export const NotificationDeliveryLogModel = model<INotificationDeliveryLog>(
  "NotificationDeliveryLog",
  NotificationDeliveryLogSchema
);
