import { Router } from "express";
import {
  getInterviewPrepController,
  regenerateInterviewPrepController,
} from "./interview-prep.controller";
import { authenticate, requireActiveAccount } from "../../../middlewares/auth.middleware";

const router = Router();

router.get("/", authenticate, requireActiveAccount, getInterviewPrepController);
router.post("/generate", authenticate, requireActiveAccount, regenerateInterviewPrepController);

export default router;
