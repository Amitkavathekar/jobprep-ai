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
    invoiceId?: string;
    invoiceNumber?: string;
    emailSent?: boolean;
  };
}

export interface InvoiceGstDetails {
  applicable: boolean;
  rate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  companyGstin?: string;
}

export interface InvoiceItem {
  id: string;
  _id: string;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  planDuration?: string;
  currency: string;
  amount: number;
  subtotalAmount: number;
  discountAmount: number;
  couponCode?: string;
  razorpayPaymentId: string;
  razorpayOrderId: string;
  paymentGateway: string;
  paymentMethod?: string;
  paymentDate: string;
  issuedAt: string;
  transactionStatus: "Pending" | "Success" | "Failed" | "Refunded" | string;
  gstDetails?: InvoiceGstDetails;
  pdfFileName: string;
  pdfSizeBytes?: number;
  pdfAccessPath: string;
  emailStatus?: "pending" | "sending" | "sent" | "failed" | string;
  emailSentAt?: string;
}

export const createRazorpayOrderApi = async (
  planId: string,
  couponCode?: string
) => {
  const res = await api.post<{ success: boolean; data: CreateOrderResponse }>(
    "/payments/create-order",
    { planId, couponCode }
  );
  return res.data.data;
};

export const verifyRazorpayPaymentApi = async (
  payload: VerifyPaymentPayload
) => {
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

export const getMyInvoicesApi = async (): Promise<InvoiceItem[]> => {
  const res = await api.get<{ success: boolean; data: InvoiceItem[] }>(
    "/payments/invoices"
  );
  return Array.isArray(res.data?.data) ? res.data.data : [];
};

export const fetchInvoicePdfBlobApi = async (
  invoiceIdOrNumber: string,
  download: boolean = false
): Promise<Blob> => {
  const query = download ? "?download=1" : "";
  const res = await api.get(
    `/payments/invoices/${encodeURIComponent(invoiceIdOrNumber)}/pdf${query}`,
    {
      responseType: "blob",
    }
  );
  return res.data as Blob;
};
