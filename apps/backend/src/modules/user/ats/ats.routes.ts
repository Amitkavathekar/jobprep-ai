
import { Router } from "express";
import { analyzeResumeController, getAtsScanHistoryController } from "./ats.controller";
import { resumeUpload } from "../../../middlewares/upload.middleware";
import { authenticate } from "../../../middlewares/auth.middleware";

const router = Router();

router.get("/history", authenticate, getAtsScanHistoryController);

router.post(
  "/analyze",
  resumeUpload.single("resume"),
  analyzeResumeController,
);

export default router;
