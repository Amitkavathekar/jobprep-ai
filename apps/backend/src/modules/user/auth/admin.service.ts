import { UnauthorizedError } from "../../../errors/UnauthorizedError";
import { generateToken } from "../../../shared/utils/jwt.utils";

export const loginAdmin = async (data: { email: string; password: string }) => {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (data.email.trim().toLowerCase() !== adminEmail?.toLowerCase()) {
    throw new UnauthorizedError("Invalid admin email or password");
  }

  if (data.password !== adminPassword) {
    throw new UnauthorizedError("Invalid admin email or password");
  }

  const token = generateToken({
    id: "admin",
    email: adminEmail,
    role: "admin",
  });

  return {
    token,
    user: {
      id: "admin",
      fullName: "System Admin",
      email: adminEmail,
      role: "admin",
    },
    email: adminEmail,
    message: "Admin login successful",
  };
};
