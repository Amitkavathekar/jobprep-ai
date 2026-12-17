import { Router } from "express";
import registerRoutes from "./register.routes";
import loginRoutes from "./login.routes";
import adminRoutes from "./admin.routes";
import oauthRoutes from "./oauth.routes";
import forgotPasswordRoutes from "./forgot-password.routes";
import recoverAccountRoutes from "./recover-account.routes";

const router = Router();

// POST /api/auth/register
router.use(registerRoutes);

// POST /api/auth/login
router.use(loginRoutes);


// POST /api/auth/forgot-password, /api/auth/forgot-password/send-otp, etc.
router.use(forgotPasswordRoutes);

// POST /api/auth/recover-account/send-otp, /api/auth/recover-account/verify
router.use(recoverAccountRoutes);

// GET /api/auth/google, /api/auth/github, /api/auth/linkedin
router.use(oauthRoutes);

// POST /api/auth/admin
router.use(adminRoutes);

export default router;
