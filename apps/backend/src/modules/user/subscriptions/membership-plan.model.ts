import { model, Schema, Types, Document } from "mongoose";

export type UsageAccessMode = "limited" | "unlimited" | "disabled";

export interface IResourceUsageLimit {
  mode: UsageAccessMode;
  quota: number;
}

export interface IPlanFeaturePermissions {
  aiAnalysis: boolean;
  resumeOptimization: boolean;
  atsResumeAnalysis: boolean;
  technicalQuestionBank: boolean;
  aiMockInterviews: boolean;
  detailedReports: boolean;
  prioritySupport: boolean;
}

export interface IPlanUsageLimits {
  mockInterviews: IResourceUsageLimit;
  atsScans: IResourceUsageLimit;
  aiAnalyses: IResourceUsageLimit;
  resumeOptimizations: IResourceUsageLimit;
  questionBank: IResourceUsageLimit;
}

export interface IMembershipPlan extends Document {
  membershipPlanId: string;
  name: string;
  description?: string;
  duration: string;
  durationMonths: number;
  sellingPrice: number;
  originalPrice: number;
  badge?: string;
  popular?: boolean;
  features: string[];
  featurePermissions?: IPlanFeaturePermissions;
  usageLimits?: IPlanUsageLimits;
  mockLimitText?: string;
  atsLimitText?: string;
  mockLimit: number;
  atsLimit: number;
  aiCredits?: number;
  status: "Active" | "Draft" | "Archived";
  subscribersCount: number;
  membershipPlanNameId?: Types.ObjectId;
  badgeId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ResourceUsageLimitSchema = new Schema<IResourceUsageLimit>(
  {
    mode: {
      type: String,
      enum: ["limited", "unlimited", "disabled"],
      default: "limited",
    },
    quota: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

const MembershipPlanSchema = new Schema(
  {
    membershipPlanId: {
      type: String,
      required: true,
      unique: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    duration: {
      type: String,
      default: "1 Month",
    },

    durationMonths: {
      type: Number,
      required: true,
      default: 1,
    },

    sellingPrice: {
      type: Number,
      required: true,
    },

    originalPrice: {
      type: Number,
      default: 0,
    },

    badge: {
      type: String,
      default: "",
    },

    popular: {
      type: Boolean,
      default: false,
    },

    features: {
      type: [String],
      default: [],
    },

    featurePermissions: {
      type: {
        aiAnalysis: { type: Boolean, default: true },
        resumeOptimization: { type: Boolean, default: true },
        atsResumeAnalysis: { type: Boolean, default: true },
        technicalQuestionBank: { type: Boolean, default: true },
        aiMockInterviews: { type: Boolean, default: true },
        detailedReports: { type: Boolean, default: true },
        prioritySupport: { type: Boolean, default: false },
      },
      required: false,
    },

    usageLimits: {
      type: {
        mockInterviews: { type: ResourceUsageLimitSchema },
        atsScans: { type: ResourceUsageLimitSchema },
        aiAnalyses: { type: ResourceUsageLimitSchema },
        resumeOptimizations: { type: ResourceUsageLimitSchema },
        questionBank: { type: ResourceUsageLimitSchema },
      },
      required: false,
    },

    mockLimitText: {
      type: String,
      default: "",
    },

    atsLimitText: {
      type: String,
      default: "",
    },

    mockLimit: {
      type: Number,
      required: true,
      default: 10,
    },

    atsLimit: {
      type: Number,
      required: true,
      default: 25,
    },

    aiCredits: {
      type: Number,
      default: 50,
    },

    status: {
      type: String,
      enum: ["Active", "Draft", "Archived"],
      default: "Active",
    },

    subscribersCount: {
      type: Number,
      default: 0,
    },

    membershipPlanNameId: {
      type: Types.ObjectId,
      ref: "MembershipPlanName",
      required: false,
    },

    badgeId: {
      type: Types.ObjectId,
      ref: "Badge",
      required: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc: any, ret: any) {
        ret.id = ret.membershipPlanId || (ret._id ? ret._id.toString() : ret.id);
        return ret;
      },
    },
  }
);

MembershipPlanSchema.index({ status: 1, sellingPrice: 1 });
MembershipPlanSchema.index({ status: 1, durationMonths: 1 });
MembershipPlanSchema.index({ name: 1 });

export const MembershipPlanModel = model<IMembershipPlan>(
  "MembershipPlan",
  MembershipPlanSchema
);
