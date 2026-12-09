import { Router } from "express";
import {
  getTargetRoleController,
  syncJdController,
  chatWithAlexController,
  evaluateAnswerController,
  generateQuestionsController,
  generateScorecardController,
  getMockInterviewsController,
} from "./mock.controller";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";

const router = Router();

// Protect mock interview endpoints with authentication and active account status
router.use(authenticate, requireActiveAccount);

router.get("/", getMockInterviewsController);
router.get("/target-role", getTargetRoleController);
router.post("/target-role", getTargetRoleController);
router.post("/sync-jd", syncJdController);
router.post("/chat", chatWithAlexController);
router.post("/evaluate-answer", evaluateAnswerController);
router.post("/generate-questions", generateQuestionsController);
router.post("/scorecard", generateScorecardController);

export default router;
