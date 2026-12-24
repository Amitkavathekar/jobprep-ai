import { model, Schema, Types } from "mongoose";

const UserSchema = new Schema({
    educationDegreeId: {
      type: Types.ObjectId,
      ref: "EducationDegree",
    },

    fullName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    portfolioUrl: {
      type: String,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: false,
    },

    provider: {
      type: String,
      enum: ["local", "google", "linkedin"],
      default: "local",
    },

    providerId: {
      type: String,
      trim: true,
    },

    professionalTitle: {
      type: String,
      trim: true,
    },

    bio: {
      type: String,
      trim: true,
    },

    avatarUrl: {
      type: String,
      trim: true,
    },

    phoneNo: {
      type: String,
      trim: true,
    },

    github: {
      type: String,
      trim: true,
    },

    linkedin: {
      type: String,
      trim: true,
    },

    location: {
      type: String,
      trim: true,
    },

    degree: {
      type: String,
      trim: true,
    },

    field_of_study: {
      type: String,
      trim: true,
    },

    institution: {
      type: String,
      trim: true,
    },

    start_month: {
      type: Schema.Types.Mixed,
    },

    start_year: {
      type: Schema.Types.Mixed,
    },

    end_month: {
      type: Schema.Types.Mixed,
    },

    end_year: {
      type: Schema.Types.Mixed,
    },

    educationList: {
      type: [Schema.Types.Mixed],
      default: [],
    },

    profile_completed: {
      type: Boolean,
      default: false,
    },

    language: {
      type: String,
      default: "en",
      trim: true,
    },

    timezone: {
      type: String,
      default: "Asia/Kolkata",
      trim: true,
    },

    status: {
      type: String,
      enum: ["Active", "Suspended", "Expired", "Deactivated", "DELETION_PENDING", "Deleted"],
      default: "Active",
    },

    accountStatus: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "DEACTIVATED", "EXPIRED", "DELETION_PENDING", "DELETED"],
      default: "ACTIVE",
      index: true,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },

    failedLoginAttempts: {
      type: Number,
      default: 0,
    },

    failedOtpAttempts: {
      type: Number,
      default: 0,
    },

    suspendedUntil: {
      type: Date,
      default: null,
    },

    suspensionReason: {
      type: String,
      default: "",
      trim: true,
    },

    autoSuspendedAt: {
      type: Date,
      default: null,
    },

    deactivatedAt: {
      type: Date,
    },

    reactivatedAt: {
      type: Date,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },

    deletedAt: {
      type: Date,
      default: null,
    },

    retentionUntil: {
      type: Date,
    },

    deletionStatus: {
      type: String,
      enum: ["None", "Pending", "Confirmed", "Rejected", "Recovered"],
      default: "None",
    },

    deletionRequestedAt: {
      type: Date,
      default: null,
    },

    scheduledDeletionAt: {
      type: Date,
      default: null,
    },

    deletionReason: {
      type: String,
      default: "",
      trim: true,
    },

    recoveredAt: {
      type: Date,
      default: null,
    },

    deletionRequestedBy: {
      type: String,
      enum: ["user", "admin", null],
      default: null,
    },

    plan: {
      type: String,
      default: "None",
    },

    planExpiry: {
      type: Date,
    },
  },
  {
    timestamps: true,
    strict: false,
  }
);

UserSchema.index({ status: 1, isDeleted: 1 });
UserSchema.index({ createdAt: -1 });
UserSchema.index({ provider: 1, providerId: 1 });
UserSchema.index({ planExpiry: 1, status: 1, isDeleted: 1 });
UserSchema.index({ accountStatus: 1, scheduledDeletionAt: 1 });
UserSchema.index({ isDeleted: 1, scheduledDeletionAt: 1 });

export const UserModel = model("User", UserSchema);
