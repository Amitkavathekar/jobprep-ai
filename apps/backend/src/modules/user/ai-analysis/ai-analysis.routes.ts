import { Router } from "express";
import {
  analyzeController,
  clearLatestAnalysisController,
  getEditorSuggestionsController,
  getLatestAnalysisController,
  syncAnalysisResumeController,
} from "./ai-analysis.controller";
import { resumeUpload } from "../../../middlewares/upload.middleware";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";

const router = Router();

router.post(
  "/analyze",
  authenticate,
  requireActiveAccount,
  resumeUpload.single("resume"),
  analyzeController,
);

router.post("/editor-suggestions", authenticate, requireActiveAccount, getEditorSuggestionsController);
router.get("/latest", authenticate, requireActiveAccount, getLatestAnalysisController);
router.patch("/latest/sync", authenticate, requireActiveAccount, syncAnalysisResumeController);
router.post("/clear", authenticate, requireActiveAccount, clearLatestAnalysisController);
router.delete("/latest", authenticate, requireActiveAccount, clearLatestAnalysisController);

export default router;
