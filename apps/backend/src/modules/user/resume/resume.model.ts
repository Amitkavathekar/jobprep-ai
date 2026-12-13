import { Schema, Types, model } from "mongoose";

const JobResumeSchema = new Schema(
  {
    user_id: {
      type: Types.ObjectId,
      ref: "User",
      required: false,
    },
    resume_skills_id: {
      type: Types.ObjectId,
      ref: "ResumeSkill",
    },
    cource_certification_id: {
      type: Types.ObjectId,
      ref: "CourseCertification",
    },
    resume_project_id: {
      type: Types.ObjectId,
      ref: "ResumeProject",
    },
    job_description_raw: {
      type: String,
      required: false,
      default: "",
    },
    resume_title: {
      type: String,
      required: true,
      default: "Resume",
    },
    resume_summary: {
      type: String,
      required: false,
      default: "",
    },
    total_experience: {
      type: Number,
      required: false,
      default: 0,
    },
    job_title: {
      type: String,
      required: false,
      default: "",
    },
    latest_company_name: {
      type: String,
      required: false,
      default: "",
    },
    candidate_name: {
      type: String,
      default: "",
    },
    contact_info: {
      type: String,
      default: "",
    },
    personal_details: {
      type: Schema.Types.Mixed,
      default: () => ({
        full_name: "",
        email: "",
        phone: "",
        location: "",
        linkedin: "",
        github: "",
        portfolio: "",
        other_links: [],
      }),
    },
    resume_raw_text: {
      type: String,
      default: "",
    },
    resume_sections: {
      type: Schema.Types.Mixed,
      default: [],
    },
    skills: {
      type: [String],
      default: [],
    },
    projects: {
      type: Schema.Types.Mixed,
      default: [],
    },
    education: {
      type: Schema.Types.Mixed,
      default: [],
    },
    work_experience: {
      type: Schema.Types.Mixed,
      default: [],
    },
    certifications: {
      type: Schema.Types.Mixed,
      default: [],
    },
    achievements: {
      type: Schema.Types.Mixed,
      default: [],
    },
    parsed_data: {
      type: Schema.Types.Mixed,
      default: null,
    },
    file_name: {
      type: String,
      default: "",
    },
    file_size: {
      type: Number,
      default: 0,
    },
    file_hash: {
      type: String,
      default: "",
    },
    text_hash: {
      type: String,
      default: "",
    },
    is_parsed: {
      type: Boolean,
      default: false,
    },
    parsed_at: {
      type: Date,
      required: false,
    },
    ats_score: {
      type: Number,
      default: 0,
    },
    is_pinned: {
      type: Boolean,
      default: false,
    },
    selected_template_id: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

JobResumeSchema.index({ user_id: 1, is_pinned: -1, updatedAt: -1 });
JobResumeSchema.index({ user_id: 1, updatedAt: -1, createdAt: -1 });
JobResumeSchema.index({ user_id: 1, file_hash: 1 });
JobResumeSchema.index({ user_id: 1, text_hash: 1 });

export const JobResume = model("JobResume", JobResumeSchema);
