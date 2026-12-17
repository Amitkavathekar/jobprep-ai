import { UserModel } from "../users/user.model";
import { RegisterUserInput } from "./register.types";
import { BadRequestError } from "../../../errors/BadRequestError";
import { hashPassword } from "../../../shared/utils/password.util";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";
import {
  buildDeletionPendingMessage,
  isDeletionPendingUser,
  isPermanentlyDeletedUser,
} from "../users/account-lifecycle.service";

export const registerUser = async (data: RegisterUserInput) => {
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const fullName = typeof data.fullName === "string" ? data.fullName.trim() : "";
  const password = typeof data.password === "string" ? data.password : "";

  if (!fullName || fullName.length < 2 || fullName.length > 50) {
    throw new BadRequestError("Full name must be between 2 and 50 characters");
  }

  if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(fullName)) {
    throw new BadRequestError("Full name can only contain letters and spaces");
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BadRequestError("Please provide a valid email address");
  }

  if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new BadRequestError(
      "Password must be at least 8 characters and include at least one uppercase letter and one number"
    );
  }

  const existingUser = await UserModel.findOne({
    email,
  });

  if (existingUser) {
    if (isPermanentlyDeletedUser(existingUser)) {
      throw new BadRequestError(
        "This email belongs to a permanently deleted account and cannot be re-registered."
      );
    }
    if (isDeletionPendingUser(existingUser)) {
      throw new BadRequestError(
        buildDeletionPendingMessage((existingUser as any).scheduledDeletionAt)
      );
    }
    throw new BadRequestError("User already exists in database");
  }

  const { password: _password, ...userData } = data;
  const passwordHash = await hashPassword(password);

  const user = await UserModel.create({
    ...userData,
    fullName,
    email,
    passwordHash,
  });

  invalidateAdminUsersCache();

  return {
    fullName: user.fullName,
    email: user.email,
    createdAt: user.createdAt,
  };
};
