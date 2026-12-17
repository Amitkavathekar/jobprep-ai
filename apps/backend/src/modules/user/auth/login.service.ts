import { UserModel } from "../users/user.model";
import { LoginUserInput } from "./login.types";
import { UnauthorizedError } from "../../../errors/UnauthorizedError";
import { comparePassword } from "../../../shared/utils/password.util";
import { generateToken } from "../../../shared/utils/jwt.utils";
import { ForbiddenError } from "../../../errors/ForbiddenError";
import { getActiveMaintenanceAlertService } from "../notifications/user-notification.service";
import {
  buildSuspensionMessage,
  recordFailedAuthAttempt,
  resetFailedAuthAttempts,
  resolveAndAutoUnlockSuspension,
} from "./account-lock.util";

export const loginUser = async (data: LoginUserInput) => {
  const email = data.email.trim().toLowerCase();

  // Admin login
  if (email === process.env.ADMIN_EMAIL?.toLowerCase()) {
    if (data.password !== process.env.ADMIN_PASSWORD) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const token = generateToken({
      id: "admin",
      email,
      role: "admin",
    });

    return {
      token,
      user: {
        id: "admin",
        fullName: "System Admin",
        email,
        role: "admin",
      },
    };
  }

  // Normal user login
  const maintenanceAlert = await getActiveMaintenanceAlertService();
  if (maintenanceAlert) {
    throw new ForbiddenError(maintenanceAlert.message);
  }

  const user = await UserModel.findOne({ email });

  if (!user || !user.passwordHash) {
    throw new UnauthorizedError("Invalid emailid or password");
  }

  if ((user as any).isDeleted || user.status === "Deleted") {
    throw new UnauthorizedError(
      "This account has been deleted and can no longer be accessed."
    );
  }

  const suspensionState = await resolveAndAutoUnlockSuspension(user);
  if (suspensionState.isSuspended) {
    throw new UnauthorizedError(
      buildSuspensionMessage(suspensionState.suspendedUntil, suspensionState.reason)
    );
  }

  const passwordMatch = await comparePassword(
    data.password,
    user.passwordHash
  );

  if (!passwordMatch) {
    const attemptResult = await recordFailedAuthAttempt(user, "password");
    if (attemptResult.suspended && attemptResult.message) {
      throw new UnauthorizedError(attemptResult.message);
    }
    throw new UnauthorizedError(
      `Invalid email or password. ${attemptResult.remainingAttempts} attempt${attemptResult.remainingAttempts === 1 ? "" : "s"} remaining before 1-day account suspension.`
    );
  }

  await resetFailedAuthAttempts(user, ["password", "otp"]);

  // Generate jwt token
  const token = generateToken({
    id: user._id.toString(),
    email: user.email,
    role: "user",
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      _id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role: "user",
      status: user.status || "Active",
      deletionStatus: (user as any).deletionStatus || "None",
      plan: user.plan || "None",
      planExpiry: user.planExpiry,
      hasActiveSubscription: Boolean(
        user.plan &&
        user.plan !== "None" &&
        user.plan !== "Free" &&
        (!user.planExpiry || new Date(user.planExpiry) >= new Date())
      ),
      profile_completed: Boolean(user.profile_completed),
      createdAt: user.createdAt,
    },
  };
};
