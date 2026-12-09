import crypto from "crypto";
import { Types } from "mongoose";
import { ENV } from "../../../config/env";
import { MailService } from "../../../services/mail.service";
import {
  IInvoice,
  IInvoiceGstDetails,
  InvoiceCounterModel,
  InvoiceModel,
} from "./invoice.model";
import { generateInvoicePdfBuffer } from "./invoice-pdf.service";
import { PaymentModel } from "./payment.model";
import { TransactionModel } from "./transaction.model";

export function computeGstDetails(finalAmount: number): IInvoiceGstDetails {
  const rate = Number(ENV.GST_RATE) || 0;
  if (!ENV.GST_ENABLED || rate <= 0 || finalAmount <= 0) {
    return {
      applicable: false,
      rate: 0,
      taxableAmount: Number(finalAmount.toFixed(2)),
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalTaxAmount: 0,
      companyGstin: "",
    };
  }

  // Extract tax-inclusive GST so total matches the exact Razorpay charged amount
  const taxableAmount = Number((finalAmount / (1 + rate / 100)).toFixed(2));
  const totalTaxAmount = Number((finalAmount - taxableAmount).toFixed(2));
  const halfTax = Number((totalTaxAmount / 2).toFixed(2));
  const remainderTax = Number((totalTaxAmount - halfTax).toFixed(2));

  return {
    applicable: true,
    rate,
    taxableAmount,
    cgstAmount: halfTax,
    sgstAmount: remainderTax,
    igstAmount: 0,
    totalTaxAmount,
    companyGstin: ENV.COMPANY_GSTIN || "",
  };
}

export async function generateNextInvoiceNumber(): Promise<string> {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const counterKey = `invoice_${ym}`;

  const counter = await InvoiceCounterModel.findOneAndUpdate(
    { key: counterKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );

  const seqPart = String(counter.seq).padStart(4, "0");
  return `INV-${ym}-${seqPart}`;
}

export interface CreateOrGetInvoiceParams {
  userId: Types.ObjectId | string;
  paymentDocId?: Types.ObjectId;
  transactionDocId?: Types.ObjectId;
  subscriptionDocId?: Types.ObjectId;
  razorpayPaymentId: string;
  razorpayOrderId: string;
  customerName: string;
  customerEmail: string;
  planId?: Types.ObjectId;
  planName: string;
  planDuration?: string;
  currency?: string;
  amount: number;
  subtotalAmount?: number;
  discountAmount?: number;
  couponCode?: string;
  paymentMethod?: string;
  paymentDate?: Date;
  transactionStatus?: "Pending" | "Success" | "Failed" | "Refunded";
  webhookEventId?: string;
}

export async function createOrGetInvoiceForPayment(
  params: CreateOrGetInvoiceParams
): Promise<IInvoice> {
  const existing = await InvoiceModel.findOne({
    razorpayPaymentId: params.razorpayPaymentId,
  });

  if (existing) {
    if (params.webhookEventId) {
      await InvoiceModel.updateOne(
        { _id: existing._id },
        { $addToSet: { webhookEventIds: params.webhookEventId } }
      );
    }
    await linkInvoiceReferences(existing, params.transactionDocId, params.paymentDocId);
    return existing;
  }

  const invoiceNumber = await generateNextInvoiceNumber();
  const paymentDate = params.paymentDate || new Date();
  const issuedAt = new Date();
  const currency = (params.currency || "INR").toUpperCase();
  const finalAmount = Number(params.amount || 0);
  const subtotalAmount =
    params.subtotalAmount !== undefined && params.subtotalAmount >= finalAmount
      ? Number(params.subtotalAmount)
      : finalAmount;
  const discountAmount =
    params.discountAmount !== undefined
      ? Math.max(0, Number(params.discountAmount))
      : Math.max(0, Number((subtotalAmount - finalAmount).toFixed(2)));
  const gstDetails = computeGstDetails(finalAmount);
  const transactionStatus = params.transactionStatus || "Success";
  const pdfFileName = `JobPrepAI_Invoice_${invoiceNumber}.pdf`;
  const pdfAccessPath = `/api/payments/invoices/${invoiceNumber}/pdf`;

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber,
    customerName: params.customerName || "Candidate",
    customerEmail: params.customerEmail,
    planName: params.planName,
    planDuration: params.planDuration,
    currency,
    amount: finalAmount,
    subtotalAmount,
    discountAmount,
    couponCode: params.couponCode,
    razorpayPaymentId: params.razorpayPaymentId,
    razorpayOrderId: params.razorpayOrderId,
    paymentDate,
    issuedAt,
    paymentGateway: "Razorpay",
    paymentMethod: params.paymentMethod,
    transactionStatus,
    gstDetails,
  });

  const pdfSha256 = crypto.createHash("sha256").update(pdfBuffer).digest("hex");

  try {
    const created = await InvoiceModel.create({
      invoiceNumber,
      userId: new Types.ObjectId(String(params.userId)),
      paymentId: params.paymentDocId,
      transactionId: params.transactionDocId,
      subscriptionId: params.subscriptionDocId,
      razorpayPaymentId: params.razorpayPaymentId,
      razorpayOrderId: params.razorpayOrderId,
      customerName: params.customerName || "Candidate",
      customerEmail: params.customerEmail,
      planId: params.planId,
      planName: params.planName,
      planDuration: params.planDuration || "",
      currency,
      amount: finalAmount,
      subtotalAmount,
      discountAmount,
      couponCode: params.couponCode || "",
      gstDetails,
      transactionStatus,
      paymentGateway: "Razorpay",
      paymentMethod: params.paymentMethod || "",
      paymentDate,
      issuedAt,
      pdfFileName,
      pdfMimeType: "application/pdf",
      pdfSizeBytes: pdfBuffer.length,
      pdfStorage: "mongodb",
      pdfBuffer,
      pdfSha256,
      pdfAccessPath,
      emailStatus: "pending",
      emailRecipient: params.customerEmail,
      webhookEventIds: params.webhookEventId ? [params.webhookEventId] : [],
    });

    await linkInvoiceReferences(created, params.transactionDocId, params.paymentDocId);
    console.info(
      `[InvoiceService] Generated invoice ${created.invoiceNumber} (${pdfBuffer.length} bytes) for payment ${params.razorpayPaymentId}`
    );
    return created;
  } catch (err: any) {
    // Handle concurrent creation race safely via unique index on razorpayPaymentId
    if (err?.code === 11000) {
      const concurrentInvoice = await InvoiceModel.findOne({
        razorpayPaymentId: params.razorpayPaymentId,
      });
      if (concurrentInvoice) {
        if (params.webhookEventId) {
          await InvoiceModel.updateOne(
            { _id: concurrentInvoice._id },
            { $addToSet: { webhookEventIds: params.webhookEventId } }
          );
        }
        await linkInvoiceReferences(
          concurrentInvoice,
          params.transactionDocId,
          params.paymentDocId
        );
        return concurrentInvoice;
      }
    }
    throw err;
  }
}

async function linkInvoiceReferences(
  invoice: IInvoice,
  transactionDocId?: Types.ObjectId,
  paymentDocId?: Types.ObjectId
) {
  const updates: Promise<any>[] = [];

  if (transactionDocId || invoice.transactionId) {
    updates.push(
      TransactionModel.updateOne(
        { _id: transactionDocId || invoice.transactionId },
        {
          $set: {
            invoiceId: invoice._id,
            invoiceNumber: invoice.invoiceNumber,
          },
        }
      )
    );
  }

  if (paymentDocId || invoice.paymentId) {
    updates.push(
      PaymentModel.updateOne(
        { _id: paymentDocId || invoice.paymentId },
        {
          $set: {
            invoiceId: invoice._id,
          },
        }
      )
    );
  }

  if (updates.length > 0) {
    await Promise.all(updates);
  }
}

export async function sendPaymentConfirmationEmailOnce(
  invoiceId: Types.ObjectId | string
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  // Atomic claim ensures only one concurrent worker/webhook can ever send the email
  const claimed = await InvoiceModel.findOneAndUpdate(
    {
      _id: invoiceId,
      emailStatus: { $in: ["pending", "failed"] },
    },
    {
      $set: { emailStatus: "sending" },
      $inc: { emailAttempts: 1 },
    },
    { new: true }
  ).select("+pdfBuffer");

  if (!claimed) {
    return { sent: false, skipped: true };
  }

  if (!claimed.customerEmail || !claimed.customerEmail.includes("@")) {
    await InvoiceModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          emailStatus: "failed",
          lastEmailError: "Customer email address is missing or invalid",
        },
      }
    );
    return { sent: false, error: "Invalid recipient email" };
  }

  try {
    let pdfBuffer = claimed.pdfBuffer;
    if (!pdfBuffer || pdfBuffer.length === 0) {
      pdfBuffer = await generateInvoicePdfBuffer({
        invoiceNumber: claimed.invoiceNumber,
        customerName: claimed.customerName,
        customerEmail: claimed.customerEmail,
        planName: claimed.planName,
        planDuration: claimed.planDuration,
        currency: claimed.currency,
        amount: claimed.amount,
        subtotalAmount: claimed.subtotalAmount,
        discountAmount: claimed.discountAmount,
        couponCode: claimed.couponCode,
        razorpayPaymentId: claimed.razorpayPaymentId,
        razorpayOrderId: claimed.razorpayOrderId,
        paymentDate: claimed.paymentDate,
        issuedAt: claimed.issuedAt,
        paymentGateway: claimed.paymentGateway,
        paymentMethod: claimed.paymentMethod,
        transactionStatus: claimed.transactionStatus,
        gstDetails: claimed.gstDetails,
      });
    }

    const mailRes = await MailService.sendPaymentConfirmationEmail({
      to: claimed.customerEmail,
      customerName: claimed.customerName,
      invoiceNumber: claimed.invoiceNumber,
      planName: claimed.planName,
      planDuration: claimed.planDuration,
      amount: claimed.amount,
      currency: claimed.currency,
      paymentId: claimed.razorpayPaymentId,
      orderId: claimed.razorpayOrderId,
      paymentDate: claimed.paymentDate,
      transactionStatus: claimed.transactionStatus,
      gstDetails: claimed.gstDetails,
      pdfBuffer,
      pdfFileName: claimed.pdfFileName,
    });

    await InvoiceModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          emailStatus: "sent",
          emailSentAt: new Date(),
          emailMessageId: mailRes.messageId || "",
          lastEmailError: "",
        },
      }
    );

    console.info(
      `[InvoiceService] Payment confirmation email sent for invoice ${claimed.invoiceNumber} to ${claimed.customerEmail}`
    );
    return { sent: true };
  } catch (err: any) {
    const errMsg = err?.message || "Failed to send confirmation email";
    console.error(
      `[InvoiceService] Error sending payment confirmation email for ${claimed.invoiceNumber}:`,
      err
    );
    await InvoiceModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          emailStatus: "failed",
          lastEmailError: errMsg,
        },
      }
    );
    return { sent: false, error: errMsg };
  }
}

function buildInvoiceLookupFilter(userId: string, invoiceIdOrNumber: string) {
  const idConditions: any[] = [{ invoiceNumber: invoiceIdOrNumber }];
  if (Types.ObjectId.isValid(invoiceIdOrNumber)) {
    idConditions.push({ _id: new Types.ObjectId(invoiceIdOrNumber) });
  }
  return {
    userId: new Types.ObjectId(userId),
    $or: idConditions,
  };
}

export async function getUserInvoicesService(userId: string) {
  const invoices = await InvoiceModel.find({
    userId: new Types.ObjectId(userId),
  })
    .select("-pdfBuffer -webhookEventIds")
    .sort({ paymentDate: -1, createdAt: -1 })
    .lean();

  return invoices.map((inv) => ({
    ...inv,
    id: inv.invoiceNumber || String(inv._id),
  }));
}

export async function getUserInvoiceByIdService(
  userId: string,
  invoiceIdOrNumber: string
) {
  const invoice = await InvoiceModel.findOne(
    buildInvoiceLookupFilter(userId, invoiceIdOrNumber)
  )
    .select("-pdfBuffer -webhookEventIds")
    .lean();

  if (!invoice) return null;
  return {
    ...invoice,
    id: invoice.invoiceNumber || String(invoice._id),
  };
}

export async function getUserInvoicePdfService(
  userId: string,
  invoiceIdOrNumber: string
): Promise<{ invoice: IInvoice; pdfBuffer: Buffer } | null> {
  const invoice = await InvoiceModel.findOne(
    buildInvoiceLookupFilter(userId, invoiceIdOrNumber)
  ).select("+pdfBuffer");

  if (!invoice) return null;

  let pdfBuffer = invoice.pdfBuffer;
  if (!pdfBuffer || pdfBuffer.length === 0) {
    pdfBuffer = await generateInvoicePdfBuffer({
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      customerEmail: invoice.customerEmail,
      planName: invoice.planName,
      planDuration: invoice.planDuration,
      currency: invoice.currency,
      amount: invoice.amount,
      subtotalAmount: invoice.subtotalAmount,
      discountAmount: invoice.discountAmount,
      couponCode: invoice.couponCode,
      razorpayPaymentId: invoice.razorpayPaymentId,
      razorpayOrderId: invoice.razorpayOrderId,
      paymentDate: invoice.paymentDate,
      issuedAt: invoice.issuedAt,
      paymentGateway: invoice.paymentGateway,
      paymentMethod: invoice.paymentMethod,
      transactionStatus: invoice.transactionStatus,
      gstDetails: invoice.gstDetails,
    });

    await InvoiceModel.updateOne(
      { _id: invoice._id },
      {
        $set: {
          pdfBuffer,
          pdfSizeBytes: pdfBuffer.length,
          pdfSha256: crypto.createHash("sha256").update(pdfBuffer).digest("hex"),
        },
      }
    );
  }

  return { invoice, pdfBuffer };
}

export async function syncInvoiceRefundStatus(
  transactionId: Types.ObjectId | string
): Promise<void> {
  const invoice = await InvoiceModel.findOne({
    transactionId: new Types.ObjectId(String(transactionId)),
  });
  if (!invoice) return;

  invoice.transactionStatus = "Refunded";
  const regeneratedPdf = await generateInvoicePdfBuffer({
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName,
    customerEmail: invoice.customerEmail,
    planName: invoice.planName,
    planDuration: invoice.planDuration,
    currency: invoice.currency,
    amount: invoice.amount,
    subtotalAmount: invoice.subtotalAmount,
    discountAmount: invoice.discountAmount,
    couponCode: invoice.couponCode,
    razorpayPaymentId: invoice.razorpayPaymentId,
    razorpayOrderId: invoice.razorpayOrderId,
    paymentDate: invoice.paymentDate,
    issuedAt: invoice.issuedAt,
    paymentGateway: invoice.paymentGateway,
    paymentMethod: invoice.paymentMethod,
    transactionStatus: "Refunded",
    gstDetails: invoice.gstDetails,
  });

  invoice.pdfBuffer = regeneratedPdf;
  invoice.pdfSizeBytes = regeneratedPdf.length;
  invoice.pdfSha256 = crypto
    .createHash("sha256")
    .update(regeneratedPdf)
    .digest("hex");
  await invoice.save();
}
