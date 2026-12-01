import { Router } from "express";
import {
  analyzeController,
  clearLatestAnalysisController,
  getEditorSuggestionsController,
  getLatestAnalysisController,
} from "./ai-analysis.controller";
import { resumeUpload } from "../../../middlewares/upload.middleware";
import { authenticate } from "../../../middlewares/auth.middleware";

const router = Router();

router.post(
  "/analyze",
  authenticate,
  resumeUpload.single("resume"),
  analyzeController,
);

router.post("/editor-suggestions", authenticate, getEditorSuggestionsController);
router.get("/latest", authenticate, getLatestAnalysisController);
router.post("/clear", authenticate, clearLatestAnalysisController);
router.delete("/latest", authenticate, clearLatestAnalysisController);

export default router;
