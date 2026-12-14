import Razorpay from "razorpay";
import { ENV } from "./env";
import { ApiError } from "../errors/ApiError";

let cachedInstance: Razorpay | null = null;
let cachedKeyPair = "";

export function getRazorpayInstance(): Razorpay {
  const keyId = ENV.RAZORPAY_KEY_ID;
  const keySecret = ENV.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new ApiError(
      500,
      "Payment gateway is not configured on the server (missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET)."
    );
  }

  const currentKeyPair = `${keyId}:${keySecret}`;
  if (!cachedInstance || cachedKeyPair !== currentKeyPair) {
    cachedInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    cachedKeyPair = currentKeyPair;
  }

  return cachedInstance;
}
