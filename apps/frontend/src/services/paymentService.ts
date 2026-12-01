import api from "@/lib/axios";

export interface CreateOrderResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  planName: string;
  transactionId: string;
  finalPrice: number;
}

export interface VerifyPaymentPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  planId: string;
  couponCode?: string;
}

export interface VerifyPaymentResponse {
  success: boolean;
  message: string;
  data: {
    success: boolean;
    message: string;
    planName: string;
    expiryDate: string;
    transactionId: string;
  };
}

export const createRazorpayOrderApi = async (planId: string, couponCode?: string) => {
  const res = await api.post<{ success: boolean; data: CreateOrderResponse }>(
    "/payments/create-order",
    { planId, couponCode }
  );
  return res.data.data;
};

export const verifyRazorpayPaymentApi = async (payload: VerifyPaymentPayload) => {
  const res = await api.post<VerifyPaymentResponse>(
    "/payments/verify",
    payload
  );
  return res.data;
};

export const getMyTransactionsApi = async () => {
  const res = await api.get<{ success: boolean; data: any[] }>(
    "/payments/my-transactions"
  );
  return res.data.data;
};
