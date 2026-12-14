import { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors/ApiError";
import { HTTP_STATUS } from "../constants/http-status";


export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      status: "error",
      message: "Invalid JSON format in request body. Please check quotes, commas, and formatting.",
    });
  }

  if (err instanceof ApiError) {
    if (err.statusCode >= 500) {
      console.error("[ErrorHandler] ApiError:", err.statusCode, err.message);
    }
    return res.status(err.statusCode).json({
      status: "error",
      message: err.message,
    });
  }

  const extractedMessage =
    err?.message ||
    err?.error?.description ||
    err?.error?.message ||
    "Internal Server Error";

  console.error("[ErrorHandler] Unhandled error:", {
    message: extractedMessage,
    statusCode: err?.statusCode,
    error: err?.error,
    stack: err?.stack,
  });

  return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
    status: "error",
    message: extractedMessage,
  });
};

