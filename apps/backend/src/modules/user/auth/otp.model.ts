import { model, Schema, Document } from "mongoose";

export type OtpPurpose = "password_reset" | "account_deletion" | "account_recovery";

export interface IOtpDocument extends Document {
  email: string;
  otp: string;
  purpose: OtpPurpose;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OtpSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otp: {
      type: String,
      required: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ["password_reset", "account_deletion", "account_recovery"],
      default: "password_reset",
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    timestamps: true,
  }
);

export const OtpModel = model<IOtpDocument>("PasswordResetOtp", OtpSchema);

