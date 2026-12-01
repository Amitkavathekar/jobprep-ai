import PDFDocument from "pdfkit";
import { ENV } from "../../../config/env";
import type { IInvoiceGstDetails } from "./invoice.model";

export interface InvoicePdfPayload {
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
  paymentDate: Date;
  issuedAt: Date;
  paymentGateway: string;
  paymentMethod?: string;
  transactionStatus: string;
  gstDetails: IInvoiceGstDetails;
}

function formatCurrencyAscii(amount: number, currency: string = "INR"): string {
  const safeCurrency = (currency || "INR").toUpperCase();
  const formatted = Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safeCurrency} ${formatted}`;
}

function formatDateTime(dateInput: Date | string): string {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return String(dateInput || "");
  }
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }) + " IST";
}

function formatDateOnly(dateInput: Date | string): string {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return String(dateInput || "");
  }
  return date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export async function generateInvoicePdfBuffer(
  data: InvoicePdfPayload
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 44,
      info: {
        Title: `JobPrep AI Invoice ${data.invoiceNumber}`,
        Author: ENV.COMPANY_NAME || "JobPrep AI",
        Subject: `Payment Invoice for ${data.planName}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (err: Error) => reject(err));

    const pageWidth = doc.page.width;
    const margin = 44;
    const contentWidth = pageWidth - margin * 2;

    const colors = {
      headerBg: "#0f0e26",
      accent: "#6d28d9",
      accentLight: "#ede9fe",
      cyan: "#0891b2",
      darkText: "#0f172a",
      mutedText: "#475569",
      lightText: "#94a3b8",
      border: "#e2e8f0",
      cardBg: "#f8fafc",
      successBg: "#dcfce7",
      successText: "#166534",
      refundBg: "#f3e8ff",
      refundText: "#6b21a8",
      failBg: "#fee2e2",
      failText: "#991b1b",
    };

    // --- 1. Top Branded Header Banner ---
    doc.rect(0, 0, pageWidth, 118).fill(colors.headerBg);
    doc.rect(0, 114, pageWidth, 4).fill(colors.accent);

    // Brand monogram badge
    doc.roundedRect(margin, 28, 42, 42, 10).fill(colors.accent);
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text("JP", margin, 41, { width: 42, align: "center" });

    // Brand name & tagline
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(20)
      .text(ENV.COMPANY_NAME || "JobPrep AI", margin + 54, 30);

    doc
      .fillColor("#cbd5e1")
      .font("Helvetica")
      .fontSize(9.5)
      .text("AI-Powered Career Intelligence Platform", margin + 54, 54);

    doc
      .fillColor("#94a3b8")
      .fontSize(8.5)
      .text(
        `${ENV.COMPANY_WEBSITE}  |  ${ENV.COMPANY_EMAIL}`,
        margin + 54,
        69
      );

    // Right side: Invoice Title & Number
    const invoiceTitle = data.gstDetails?.applicable ? "TAX INVOICE" : "INVOICE";
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(18)
      .text(invoiceTitle, margin, 28, {
        width: contentWidth,
        align: "right",
      });

    doc
      .fillColor("#c4b5fd")
      .font("Helvetica-Bold")
      .fontSize(10.5)
      .text(data.invoiceNumber, margin, 51, {
        width: contentWidth,
        align: "right",
      });

    doc
      .fillColor("#cbd5e1")
      .font("Helvetica")
      .fontSize(8.5)
      .text(`Issued: ${formatDateOnly(data.issuedAt)}`, margin, 67, {
        width: contentWidth,
        align: "right",
      });

    // Status pill in header
    const statusUpper = (data.transactionStatus || "Success").toUpperCase();
    const isRefunded = statusUpper === "REFUNDED";
    const isFailed = statusUpper === "FAILED";
    const pillBg = isRefunded
      ? colors.refundBg
      : isFailed
      ? colors.failBg
      : colors.successBg;
    const pillText = isRefunded
      ? colors.refundText
      : isFailed
      ? colors.failText
      : colors.successText;
    const pillLabel = statusUpper === "SUCCESS" ? "PAID" : statusUpper;

    const pillW = 72;
    const pillX = pageWidth - margin - pillW;
    doc.roundedRect(pillX, 84, pillW, 18, 9).fill(pillBg);
    doc
      .fillColor(pillText)
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text(pillLabel, pillX, 89, { width: pillW, align: "center" });

    // --- 2. Billed To & Issued By ---
    let y = 140;
    const colWidth = (contentWidth - 20) / 2;

    doc
      .fillColor(colors.mutedText)
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text("BILLED TO", margin, y);

    doc
      .fillColor(colors.mutedText)
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text("ISSUED BY", margin + colWidth + 20, y);

    y += 14;
    doc
      .fillColor(colors.darkText)
      .font("Helvetica-Bold")
      .fontSize(11.5)
      .text(data.customerName || "Valued Customer", margin, y, {
        width: colWidth,
      });

    doc
      .fillColor(colors.darkText)
      .font("Helvetica-Bold")
      .fontSize(11.5)
      .text(ENV.COMPANY_NAME || "JobPrep AI", margin + colWidth + 20, y, {
        width: colWidth,
      });

    y += 16;
    doc
      .fillColor(colors.mutedText)
      .font("Helvetica")
      .fontSize(9.5)
      .text(data.customerEmail, margin, y, { width: colWidth });

    let sellerY = y;
    doc
      .fillColor(colors.mutedText)
      .font("Helvetica")
      .fontSize(9.5)
      .text(ENV.COMPANY_EMAIL, margin + colWidth + 20, sellerY, {
        width: colWidth,
      });

    if (ENV.COMPANY_ADDRESS) {
      sellerY += 13;
      doc.text(ENV.COMPANY_ADDRESS, margin + colWidth + 20, sellerY, {
        width: colWidth,
      });
    }

    if (data.gstDetails?.applicable && data.gstDetails?.companyGstin) {
      sellerY += 13;
      doc
        .font("Helvetica-Bold")
        .text(
          `GSTIN: ${data.gstDetails.companyGstin}`,
          margin + colWidth + 20,
          sellerY,
          { width: colWidth }
        );
    }

    // --- 3. Payment & Transaction Details Box ---
    y = Math.max(y, sellerY) + 30;
    const boxHeight = 76;
    doc
      .roundedRect(margin, y, contentWidth, boxHeight, 8)
      .fillAndStroke(colors.cardBg, colors.border);

    const col1X = margin + 14;
    const col2X = margin + contentWidth * 0.36;
    const col3X = margin + contentWidth * 0.7;

    doc
      .fillColor(colors.lightText)
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text("RAZORPAY PAYMENT ID", col1X, y + 12)
      .text("RAZORPAY ORDER ID", col2X, y + 12)
      .text("PAYMENT DATE", col3X, y + 12);

    doc
      .fillColor(colors.darkText)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(data.razorpayPaymentId, col1X, y + 24, { width: contentWidth * 0.32 })
      .text(data.razorpayOrderId, col2X, y + 24, { width: contentWidth * 0.32 })
      .text(formatDateTime(data.paymentDate), col3X, y + 24, {
        width: contentWidth * 0.28,
      });

    doc
      .fillColor(colors.lightText)
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text("PAYMENT GATEWAY", col1X, y + 44)
      .text("TRANSACTION STATUS", col2X, y + 44)
      .text("CURRENCY", col3X, y + 44);

    const gatewayDisplay = data.paymentMethod
      ? `${data.paymentGateway} (${data.paymentMethod.toUpperCase()})`
      : data.paymentGateway || "Razorpay";

    doc
      .fillColor(colors.darkText)
      .font("Helvetica")
      .fontSize(9)
      .text(gatewayDisplay, col1X, y + 56, { width: contentWidth * 0.32 })
      .text(data.transactionStatus || "Success", col2X, y + 56, {
        width: contentWidth * 0.32,
      })
      .text((data.currency || "INR").toUpperCase(), col3X, y + 56, {
        width: contentWidth * 0.28,
      });

    // --- 4. Line Items Table ---
    y += boxHeight + 24;

    // Table Header
    doc.roundedRect(margin, y, contentWidth, 26, 4).fill(colors.headerBg);
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text("DESCRIPTION", margin + 12, y + 8, { width: 240 })
      .text("DURATION", margin + 260, y + 8, { width: 85, align: "center" })
      .text("QTY", margin + 350, y + 8, { width: 40, align: "center" })
      .text("AMOUNT", margin + 395, y + 8, {
        width: contentWidth - 407,
        align: "right",
      });

    // Table Row
    y += 26;
    const rowHeight = 46;
    doc
      .rect(margin, y, contentWidth, rowHeight)
      .fillAndStroke("#ffffff", colors.border);

    doc
      .fillColor(colors.darkText)
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(`${data.planName} Membership Plan`, margin + 12, y + 10, {
        width: 240,
      });

    doc
      .fillColor(colors.mutedText)
      .font("Helvetica")
      .fontSize(8.5)
      .text(
        "JobPrep AI Subscription Access (AI Analysis, ATS & Mock Interviews)",
        margin + 12,
        y + 24,
        { width: 240 }
      );

    doc
      .fillColor(colors.darkText)
      .font("Helvetica")
      .fontSize(9.5)
      .text(data.planDuration || "Standard", margin + 260, y + 17, {
        width: 85,
        align: "center",
      })
      .text("1", margin + 350, y + 17, { width: 40, align: "center" })
      .font("Helvetica-Bold")
      .text(
        formatCurrencyAscii(data.subtotalAmount, data.currency),
        margin + 395,
        y + 17,
        {
          width: contentWidth - 407,
          align: "right",
        }
      );

    // --- 5. Totals & Optional GST Breakdown ---
    y += rowHeight + 18;
    const summaryWidth = 240;
    const summaryX = pageWidth - margin - summaryWidth;

    const addSummaryRow = (
      label: string,
      value: string,
      isMuted: boolean = false
    ) => {
      doc
        .fillColor(isMuted ? colors.mutedText : colors.darkText)
        .font("Helvetica")
        .fontSize(9.5)
        .text(label, summaryX, y, { width: 130 })
        .font("Helvetica-Bold")
        .text(value, summaryX + 130, y, {
          width: summaryWidth - 130,
          align: "right",
        });
      y += 18;
    };

    if (data.discountAmount > 0) {
      addSummaryRow(
        "Plan Subtotal",
        formatCurrencyAscii(data.subtotalAmount, data.currency),
        true
      );
      addSummaryRow(
        data.couponCode ? `Discount (${data.couponCode})` : "Coupon Discount",
        `- ${formatCurrencyAscii(data.discountAmount, data.currency)}`,
        true
      );
    }

    if (data.gstDetails?.applicable && data.gstDetails.totalTaxAmount > 0) {
      addSummaryRow(
        "Taxable Value",
        formatCurrencyAscii(data.gstDetails.taxableAmount, data.currency),
        true
      );
      if (data.gstDetails.cgstAmount > 0 || data.gstDetails.sgstAmount > 0) {
        const halfRate = data.gstDetails.rate / 2;
        addSummaryRow(
          `CGST (${halfRate}%)`,
          formatCurrencyAscii(data.gstDetails.cgstAmount, data.currency),
          true
        );
        addSummaryRow(
          `SGST (${halfRate}%)`,
          formatCurrencyAscii(data.gstDetails.sgstAmount, data.currency),
          true
        );
      } else {
        addSummaryRow(
          `GST (${data.gstDetails.rate}%)`,
          formatCurrencyAscii(data.gstDetails.totalTaxAmount, data.currency),
          true
        );
      }
    }

    // Total Paid Highlight Bar
    y += 4;
    doc.roundedRect(summaryX - 8, y, summaryWidth + 8, 32, 6).fill(colors.accentLight);
    doc
      .fillColor(colors.accent)
      .font("Helvetica-Bold")
      .fontSize(10.5)
      .text("TOTAL PAID", summaryX + 4, y + 10, { width: 110 })
      .fontSize(11.5)
      .text(
        formatCurrencyAscii(data.amount, data.currency),
        summaryX + 114,
        y + 9,
        {
          width: summaryWidth - 122,
          align: "right",
        }
      );

    // --- 6. Notes & Footer ---
    const footerY = doc.page.height - 96;
    doc
      .moveTo(margin, footerY)
      .lineTo(pageWidth - margin, footerY)
      .strokeColor(colors.border)
      .lineWidth(1)
      .stroke();

    doc
      .fillColor(colors.darkText)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text("Thank you for choosing JobPrep AI!", margin, footerY + 12);

    doc
      .fillColor(colors.mutedText)
      .font("Helvetica")
      .fontSize(8.2)
      .text(
        `For billing inquiries or support, please reach out to ${ENV.COMPANY_EMAIL} or visit your JobPrep AI dashboard.`,
        margin,
        footerY + 26,
        { width: contentWidth }
      )
      .text(
        "This is a computer-generated invoice and does not require a physical signature.",
        margin,
        footerY + 40,
        { width: contentWidth }
      );

    doc.end();
  });
}
