import nodemailer, { Transporter } from "nodemailer";
import { ENV } from "../config/env";

interface MailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

interface SendMailOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  attachments?: MailAttachment[];
}

export class MailService {
  private static transporter: Transporter | null = null;

  private static getTransporter(): Transporter | null {
    if (this.transporter) {
      return this.transporter;
    }

    if (ENV.SMTP_USER && ENV.SMTP_PASS) {
      const cleanPass = ENV.SMTP_PASS.replace(/\s+/g, "");

      if (ENV.SMTP_HOST.includes("gmail") || ENV.SMTP_USER.includes("@gmail.com")) {
        this.transporter = nodemailer.createTransport({
          service: "gmail",
          auth: {
            user: ENV.SMTP_USER,
            pass: cleanPass,
          },
        });
      } else {
        this.transporter = nodemailer.createTransport({
          host: ENV.SMTP_HOST,
          port: ENV.SMTP_PORT,
          secure: ENV.SMTP_SECURE,
          auth: {
            user: ENV.SMTP_USER,
            pass: cleanPass,
          },
        });
      }
      return this.transporter;
    }

    return null;
  }

  public static async sendMail(options: SendMailOptions): Promise<{ success: boolean; messageId?: string }> {
    const transporter = this.getTransporter();

    if (!transporter) {
      console.warn("\n=======================================================");
      console.warn("[MailService] No SMTP credentials configured in .env!");
      console.warn(`[MailService] Mock sending email to: ${options.to}`);
      console.warn(`[MailService] Subject: ${options.subject}`);
      if (options.text) {
        console.warn(`[MailService] Body: ${options.text}`);
      }
      console.warn("=======================================================\n");
      return { success: true, messageId: "mock-message-id" };
    }

    try {
      const info = await transporter.sendMail({
        from: ENV.EMAIL_FROM || ENV.SMTP_USER,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments,
      });

      console.log(`[MailService] Email sent successfully to ${options.to}. MessageId: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error("[MailService] Error sending email via Nodemailer:", error);
      throw error;
    }
  }

  private static escapeHtml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  public static async sendPasswordResetOtp(email: string, otp: string): Promise<void> {
    const subject = "JobPrep AI - Your Password Reset Verification Code";

    const text = `Your JobPrep AI verification code is: ${otp}\n\nThis code is valid for 10 minutes. If you did not request this, please ignore this email.`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 26px; font-weight: 800; background: linear-gradient(135deg, #a78bfa 0%, #38bdf8 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">
            JobPrep AI
          </h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: rgba(148, 163, 184, 0.7);">
            AI-Powered Career Intelligence Platform
          </p>
        </div>

        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 24px; text-align: center;">
          <h2 style="font-size: 18px; font-weight: 700; color: #ffffff; margin: 0 0 12px 0;">
            Password Reset Request
          </h2>
          <p style="font-size: 14px; color: rgba(148, 163, 184, 0.85); line-height: 1.5; margin: 0 0 20px 0;">
            We received a request to reset the password for your JobPrep AI account. Use the verification code below to set a new password:
          </p>

          <div style="display: inline-block; padding: 14px 28px; background: rgba(124, 58, 237, 0.15); border: 1px solid rgba(124, 58, 237, 0.5); border-radius: 10px; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #a78bfa; margin: 0 auto 20px auto;">
            ${otp}
          </div>

          <p style="font-size: 12px; color: rgba(148, 163, 184, 0.6); margin: 0;">
            ⏳ This code is valid for <strong>10 minutes</strong>.
          </p>
        </div>

        <p style="font-size: 12px; color: rgba(148, 163, 184, 0.5); text-align: center; margin-top: 24px; line-height: 1.5;">
          If you didn't request a password reset, you can safely ignore this email. Your account remains secure.
        </p>

        <div style="text-align: center; margin-top: 20px; font-size: 11px; color: rgba(148, 163, 184, 0.35); border-top: 1px solid rgba(255,255,255,0.06); padding-top: 16px;">
          Protected by JobPrep AI Security
        </div>
      </div>
    `;

    const mailResult = await this.sendMail({
      to: email,
      subject,
      text,
      html,
    });
    if (mailResult?.messageId === "mock-message-id") {
      throw new Error("Email service is not configured. Unable to send real verification OTP.");
    }
  }

  public static async sendTicketResponseEmail(options: {
    to: string;
    candidateName?: string;
    ticketId: string;
    subject: string;
    status: string;
    adminResponse: string;
  }): Promise<void> {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safeTicketId = this.escapeHtml(options.ticketId);
    const safeSubject = this.escapeHtml(options.subject);
    const safeStatus = this.escapeHtml(options.status);
    const safeResponse = this.escapeHtml(options.adminResponse).replace(/\n/g, "<br/>");
    const portalUrl = `${ENV.FRONTEND_URL}/user/dashboard`;

    const mailSubject = `JobPrep AI - Support Ticket Update (${options.ticketId})`;
    const text = `Hi ${options.candidateName || "Candidate"},\n\nOur support team has responded to your ticket ${options.ticketId} ("${options.subject}").\nStatus: ${options.status}\n\nAdmin Response:\n${options.adminResponse}\n\nView details in your JobPrep AI portal: ${portalUrl}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #a78bfa;">JobPrep AI</h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8;">Support Team Notification</p>
        </div>

        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 24px;">
          <p style="margin: 0 0 12px 0; font-size: 14px; color: #e2e8f0;">Hi <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 14px; color: #94a3b8; line-height: 1.5;">
            Our support team has posted an update on your support ticket:
          </p>

          <div style="padding: 12px 14px; border-radius: 8px; background: rgba(124, 58, 237, 0.12); border: 1px solid rgba(124, 58, 237, 0.35); margin-bottom: 16px; font-size: 13px;">
            <div><strong>Ticket ID:</strong> ${safeTicketId}</div>
            <div style="margin-top: 4px;"><strong>Subject:</strong> ${safeSubject}</div>
            <div style="margin-top: 4px;"><strong>Status:</strong> ${safeStatus}</div>
          </div>

          <div style="padding: 14px; border-radius: 8px; background: rgba(255, 255, 255, 0.04); border-left: 3px solid #38bdf8; font-size: 14px; color: #f8fafc; line-height: 1.6;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #38bdf8; font-weight: 700; margin-bottom: 6px;">Admin Response</div>
            ${safeResponse}
          </div>
        </div>

        <div style="text-align: center; margin-top: 22px;">
          <a href="${portalUrl}" style="display: inline-block; padding: 10px 22px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
            Open JobPrep AI
          </a>
        </div>
      </div>
    `;

    await this.sendMail({
      to: options.to,
      subject: mailSubject,
      text,
      html,
    });
  }

  public static async sendSubscriptionRenewalEmail(options: {
    to: string;
    candidateName?: string;
    planName: string;
    expiryDate: Date;
    daysRemaining: number;
  }): Promise<void> {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safePlan = this.escapeHtml(options.planName);
    const formattedDate = options.expiryDate.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const safeDate = this.escapeHtml(formattedDate);
    const daysText =
      options.daysRemaining <= 1 ? "in 1 day" : `in ${options.daysRemaining} days`;
    const portalUrl = `${ENV.FRONTEND_URL}/user/dashboard`;

    const mailSubject = `JobPrep AI - Your ${options.planName} Plan Expires ${daysText}`;
    const text = `Hi ${options.candidateName || "Candidate"},\n\nYour ${options.planName} membership plan on JobPrep AI is scheduled to expire ${daysText} (${formattedDate}).\n\nRenew your plan before expiration to keep uninterrupted access to AI Resume Analysis, ATS Checks, and Mock Interviews.\n\nManage your subscription: ${portalUrl}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #a78bfa;">JobPrep AI</h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8;">Subscription Renewal Alert</p>
        </div>

        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 24px;">
          <p style="margin: 0 0 12px 0; font-size: 14px; color: #e2e8f0;">Hi <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
            Your <strong>${safePlan}</strong> membership plan will expire <strong>${this.escapeHtml(daysText)}</strong> on <strong>${safeDate}</strong>.
          </p>
          <p style="margin: 0; font-size: 13px; color: #94a3b8; line-height: 1.5;">
            Renew your subscription to continue uninterrupted access to AI Resume Analysis, ATS Scoring, and AI Mock Interviews.
          </p>
        </div>

        <div style="text-align: center; margin-top: 22px;">
          <a href="${portalUrl}" style="display: inline-block; padding: 10px 22px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
            Renew Membership
          </a>
        </div>
      </div>
    `;

    await this.sendMail({
      to: options.to,
      subject: mailSubject,
      text,
      html,
    });
  }

  public static async sendNotificationEmail(options: {
    to: string;
    candidateName?: string;
    title: string;
    message: string;
    categoryLabel?: string;
    metadataText?: string;
  }): Promise<void> {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safeTitle = this.escapeHtml(options.title);
    const safeMessage = this.escapeHtml(options.message).replace(/\n/g, "<br/>");
    const safeCategory = this.escapeHtml(options.categoryLabel || "Notification");
    const safeMetadata = options.metadataText ? this.escapeHtml(options.metadataText) : "";
    const portalUrl = `${ENV.FRONTEND_URL}/user/dashboard`;

    const mailSubject = `JobPrep AI - ${options.title}`;
    const text = `Hi ${options.candidateName || "Candidate"},\n\n${options.title}\n${options.message}${options.metadataText ? `\n${options.metadataText}` : ""}\n\nVisit JobPrep AI: ${portalUrl}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #a78bfa;">JobPrep AI</h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8;">${safeCategory}</p>
        </div>

        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 24px;">
          <p style="margin: 0 0 12px 0; font-size: 14px; color: #e2e8f0;">Hi <strong>${safeName}</strong>,</p>
          <h2 style="margin: 0 0 10px 0; font-size: 17px; color: #ffffff;">${safeTitle}</h2>
          <p style="margin: 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">${safeMessage}</p>
          ${safeMetadata ? `<p style="margin: 14px 0 0 0; font-size: 12px; color: #38bdf8;">${safeMetadata}</p>` : ""}
        </div>

        <div style="text-align: center; margin-top: 22px;">
          <a href="${portalUrl}" style="display: inline-block; padding: 10px 22px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
            Open JobPrep AI
          </a>
        </div>
      </div>
    `;

    await this.sendMail({
      to: options.to,
      subject: mailSubject,
      text,
      html,
    });
  }

  public static async sendPaymentConfirmationEmail(options: {
    to: string;
    customerName?: string;
    invoiceNumber: string;
    planName: string;
    planDuration?: string;
    amount: number;
    currency?: string;
    paymentId: string;
    orderId: string;
    paymentDate: Date;
    transactionStatus: string;
    gstDetails?: {
      applicable: boolean;
      rate: number;
      taxableAmount: number;
      totalTaxAmount: number;
      companyGstin?: string;
    };
    pdfBuffer: Buffer;
    pdfFileName: string;
  }): Promise<{ success: boolean; messageId?: string }> {
    const safeName = this.escapeHtml(options.customerName || "Candidate");
    const safeInvoice = this.escapeHtml(options.invoiceNumber);
    const safePlan = this.escapeHtml(options.planName);
    const safeDuration = options.planDuration
      ? this.escapeHtml(options.planDuration)
      : "";
    const safePaymentId = this.escapeHtml(options.paymentId);
    const safeOrderId = this.escapeHtml(options.orderId);
    const safeStatus = this.escapeHtml(options.transactionStatus || "Success");
    const currency = (options.currency || "INR").toUpperCase();
    const formattedAmount = `${currency === "INR" ? "₹" : `${currency} `}${Number(
      options.amount || 0
    ).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    const formattedDate = new Date(options.paymentDate).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST";
    const dashboardUrl = `${ENV.FRONTEND_URL}/user/dashboard`;

    const gstHtmlRow =
      options.gstDetails?.applicable && options.gstDetails.totalTaxAmount > 0
        ? `
          <tr>
            <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">GST (${options.gstDetails.rate}%${
              options.gstDetails.companyGstin
                ? ` · GSTIN ${this.escapeHtml(options.gstDetails.companyGstin)}`
                : ""
            })</td>
            <td style="padding: 8px 0; color: #e2e8f0; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${
              currency === "INR" ? "₹" : `${currency} `
            }${Number(options.gstDetails.totalTaxAmount).toLocaleString("en-IN", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} (included)</td>
          </tr>
        `
        : "";

    const gstText =
      options.gstDetails?.applicable && options.gstDetails.totalTaxAmount > 0
        ? `\nGST (${options.gstDetails.rate}%): ${options.gstDetails.totalTaxAmount.toFixed(2)} (included)`
        : "";

    const mailSubject = `JobPrep AI - Payment Confirmation & Invoice (${options.invoiceNumber})`;
    const text = `Hi ${options.customerName || "Candidate"},\n\nThank you for upgrading to ${options.planName} on JobPrep AI! Your payment has been confirmed.\n\nInvoice Number: ${options.invoiceNumber}\nPlan: ${options.planName}${options.planDuration ? ` (${options.planDuration})` : ""}\nAmount Paid: ${formattedAmount}${gstText}\nPayment ID: ${options.paymentId}\nOrder ID: ${options.orderId}\nPayment Date: ${formattedDate}\nStatus: ${options.transactionStatus}\n\nYour PDF invoice is attached to this email. You can also view and download your invoices anytime from your dashboard: ${dashboardUrl}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 26px; font-weight: 800; color: #a78bfa;">JobPrep AI</h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8;">Payment Confirmation &amp; Tax Receipt</p>
        </div>

        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 24px;">
          <div style="display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.4); color: #34d399; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 14px;">
            Payment Confirmed
          </div>

          <p style="margin: 0 0 12px 0; font-size: 15px; color: #f8fafc;">Hi <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 20px 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
            Thank you for subscribing to <strong>${safePlan}</strong>${safeDuration ? ` (${safeDuration})` : ""} on JobPrep AI. Your subscription is now active, and your PDF invoice is attached to this email.
          </p>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Invoice Number</td>
              <td style="padding: 8px 0; color: #c4b5fd; font-size: 13px; font-weight: 700; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${safeInvoice}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Plan</td>
              <td style="padding: 8px 0; color: #ffffff; font-size: 13px; font-weight: 600; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${safePlan}${safeDuration ? ` (${safeDuration})` : ""}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Amount Paid</td>
              <td style="padding: 8px 0; color: #34d399; font-size: 14px; font-weight: 800; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${this.escapeHtml(formattedAmount)}</td>
            </tr>
            ${gstHtmlRow}
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Payment ID</td>
              <td style="padding: 8px 0; color: #e2e8f0; font-size: 12px; font-family: monospace; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${safePaymentId}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Order ID</td>
              <td style="padding: 8px 0; color: #e2e8f0; font-size: 12px; font-family: monospace; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${safeOrderId}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.06);">Payment Date</td>
              <td style="padding: 8px 0; color: #e2e8f0; font-size: 13px; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.06);">${this.escapeHtml(formattedDate)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-size: 13px;">Status</td>
              <td style="padding: 8px 0; color: #34d399; font-size: 13px; font-weight: 700; text-align: right;">${safeStatus}</td>
            </tr>
          </table>

          <p style="margin: 0; font-size: 12.5px; color: #94a3b8; line-height: 1.5;">
            You can also view and download all your invoices anytime from the Billing &amp; Invoices section in your JobPrep AI dashboard.
          </p>
        </div>

        <div style="text-align: center; margin-top: 22px;">
          <a href="${dashboardUrl}" style="display: inline-block; padding: 11px 24px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
            Go to Dashboard &amp; Invoices
          </a>
        </div>

        <div style="text-align: center; margin-top: 20px; font-size: 11px; color: rgba(148, 163, 184, 0.5); border-top: 1px solid rgba(255,255,255,0.06); padding-top: 16px;">
          JobPrep AI · AI-Powered Career Intelligence Platform
        </div>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: mailSubject,
      text,
      html,
      attachments: [
        {
          filename: options.pdfFileName,
          content: options.pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });
  }

  /**
   * Notifies the Admin when a user submits an account deletion request.
   */
  static async sendAdminDeletionRequestEmail(options: {
    to: string;
    requestId: string;
    userName: string;
    userEmail: string;
    reason?: string;
    requestedAt: Date;
  }) {
    const safeName = this.escapeHtml(options.userName || "Candidate");
    const safeEmail = this.escapeHtml(options.userEmail);
    const safeReqId = this.escapeHtml(options.requestId);
    const safeReason = this.escapeHtml(options.reason || "No reason provided");
    const formattedDate = options.requestedAt.toLocaleString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const adminUrl = `${ENV.FRONTEND_URL.replace(/\/$/, "")}/admin/users`;

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Account Deletion Request Pending Review</h1>
        <p style="margin: 0 0 18px; font-size: 13px; color: #94a3b8;">A user has requested account deletion on JobPrep AI. No data has been removed yet; admin confirmation or rejection is required.</p>
        <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 16px; margin-bottom: 18px;">
          <p style="margin: 0 0 8px; font-size: 13px;"><strong>Request ID:</strong> ${safeReqId}</p>
          <p style="margin: 0 0 8px; font-size: 13px;"><strong>User:</strong> ${safeName} (${safeEmail})</p>
          <p style="margin: 0 0 8px; font-size: 13px;"><strong>Requested At:</strong> ${this.escapeHtml(formattedDate)}</p>
          <p style="margin: 0; font-size: 13px;"><strong>Reason:</strong> ${safeReason}</p>
        </div>
        <a href="${adminUrl}" style="display: inline-block; padding: 10px 20px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
          Review Request in Admin Panel
        </a>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: `Action Required: Account Deletion Request (${options.requestId}) - ${options.userEmail}`,
      text: `Account deletion request ${options.requestId} submitted by ${options.userName} (${options.userEmail}) on ${formattedDate}. Reason: ${options.reason || "None"}. Review at ${adminUrl}`,
      html,
    });
  }

  /**
   * Sends confirmation email to the user's registered email when Admin confirms soft deletion (5-year retention).
   */
  static async sendAccountDeletionConfirmedEmail(options: {
    to: string;
    candidateName: string;
    requestId: string;
    deletedAt: Date;
    retentionUntil: Date;
    adminNote?: string;
  }) {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safeReqId = this.escapeHtml(options.requestId);
    const safeNote = options.adminNote ? this.escapeHtml(options.adminNote) : "";
    const deletedDateStr = options.deletedAt.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const retentionDateStr = options.retentionUntil.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Your Account Has Been Deleted</h1>
        <p style="margin: 0 0 16px; font-size: 14px; color: #cbd5e1;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px; font-size: 13.5px; color: #cbd5e1; line-height: 1.6;">
          Your JobPrep AI account has been deleted after administrator approval of your account deletion request (<strong>${safeReqId}</strong>) on <strong>${this.escapeHtml(deletedDateStr)}</strong>.
        </p>
        <div style="background: rgba(244,63,94,0.08); border: 1px solid rgba(244,63,94,0.25); border-radius: 12px; padding: 16px; margin-bottom: 18px;">
          <p style="margin: 0 0 8px; font-size: 13px; color: #fda4af;">
            Your account is now deleted and login access has been permanently disabled.
          </p>
          <p style="margin: 0; font-size: 12.5px; color: #cbd5e1;">
            In compliance with our data retention and protection policy, your account records will be securely retained in archived form for 5 years until <strong>${this.escapeHtml(retentionDateStr)}</strong>.
          </p>
          ${safeNote ? `<p style="margin: 10px 0 0; font-size: 12.5px; color: #94a3b8;"><strong>Admin Note:</strong> ${safeNote}</p>` : ""}
        </div>
        <p style="margin: 0; font-size: 12px; color: #94a3b8;">JobPrep AI · Compliance &amp; Privacy Team</p>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: `Your JobPrep AI Account Has Been Deleted (${options.requestId})`,
      text: `Hi ${options.candidateName || "Candidate"}, your JobPrep AI account has been deleted following admin approval of request (${options.requestId}) on ${deletedDateStr}. Login access is disabled, and your account data is securely retained until ${retentionDateStr} under our 5-year retention policy.`,
      html,
    });
  }

  /**
   * Notifies the user by email if Admin rejects their account deletion request and keeps the account active.
   */
  static async sendAccountDeletionRejectedEmail(options: {
    to: string;
    candidateName: string;
    requestId: string;
    adminNote?: string;
  }) {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safeReqId = this.escapeHtml(options.requestId);
    const safeNote = options.adminNote ? this.escapeHtml(options.adminNote) : "";
    const dashboardUrl = `${ENV.FRONTEND_URL.replace(/\/$/, "")}/dashboard`;

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Account Deletion Request Rejected</h1>
        <p style="margin: 0 0 16px; font-size: 14px; color: #cbd5e1;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px; font-size: 13.5px; color: #cbd5e1; line-height: 1.6;">
          Your account deletion request (<strong>${safeReqId}</strong>) was reviewed and rejected by an administrator. Your account remains <strong>Active</strong> and all your data is intact.
        </p>
        ${safeNote ? `<p style="margin: 0 0 16px; font-size: 13px; color: #94a3b8;"><strong>Admin Note:</strong> ${safeNote}</p>` : ""}
        <a href="${dashboardUrl}" style="display: inline-block; padding: 10px 20px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
          Open JobPrep AI Dashboard
        </a>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: `Update on Your Account Deletion Request (${options.requestId}) - JobPrep AI`,
      text: `Hi ${options.candidateName || "Candidate"}, your account deletion request (${options.requestId}) was rejected by the administrator. Your account remains active.${options.adminNote ? ` Note: ${options.adminNote}` : ""}`,
      html,
    });
  }

  /**
   * Sends an OTP to verify user identity before scheduling account deletion.
   */
  static async sendAccountDeletionOtpEmail(email: string, otp: string): Promise<void> {
    const safeOtp = this.escapeHtml(otp);
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #f87171;">JobPrep AI · Security Verification</h1>
        </div>
        <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(244,63,94,0.25); border-radius: 12px; padding: 24px; text-align: center;">
          <h2 style="font-size: 18px; font-weight: 700; color: #ffffff; margin: 0 0 12px 0;">Confirm Account Deletion</h2>
          <p style="font-size: 14px; color: rgba(148,163,184,0.85); line-height: 1.5; margin: 0 0 20px 0;">
            Enter the verification code below to confirm scheduling your JobPrep AI account for permanent deletion:
          </p>
          <div style="display: inline-block; padding: 14px 28px; background: rgba(244,63,94,0.14); border: 1px solid rgba(244,63,94,0.45); border-radius: 10px; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #fda4af; margin: 0 auto 20px auto;">
            ${safeOtp}
          </div>
          <p style="font-size: 12px; color: rgba(148,163,184,0.7); margin: 0;">This code expires in <strong>10 minutes</strong>.</p>
        </div>
      </div>
    `;
    const mailResult = await this.sendMail({
      to: email,
      subject: "JobPrep AI - Verification Code to Delete Your Account",
      text: `Your JobPrep AI account deletion verification code is: ${otp}. It expires in 10 minutes.`,
      html,
    });
    if (mailResult?.messageId === "mock-message-id") {
      throw new Error("Email service is not configured. Unable to send real verification OTP.");
    }
  }

  /**
   * Notifies user that account status is set to DELETION_PENDING with a 30-day recovery window.
   */
  static async sendAccountDeletionScheduledEmail(options: {
    to: string;
    candidateName: string;
    scheduledDeletionAt: Date;
    initiatedBy: "user" | "admin";
    reason?: string;
    requestId?: string;
  }) {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const safeReason = options.reason ? this.escapeHtml(options.reason) : "";
    const scheduledDateStr = options.scheduledDeletionAt.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const recoverUrl = `${ENV.FRONTEND_URL.replace(/\/$/, "")}/recover-account`;
    const intro =
      options.initiatedBy === "admin"
        ? "An administrator has scheduled your JobPrep AI account for permanent deletion."
        : "We have received your confirmation to permanently delete your JobPrep AI account.";

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Account Scheduled for Deletion (30-Day Grace Period)</h1>
        <p style="margin: 0 0 14px; font-size: 14px; color: #cbd5e1;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px; font-size: 13.5px; color: #cbd5e1; line-height: 1.6;">${intro}</p>
        <div style="background: rgba(244,63,94,0.08); border: 1px solid rgba(244,63,94,0.28); border-radius: 12px; padding: 16px; margin-bottom: 18px;">
          <p style="margin: 0 0 8px; font-size: 13px; color: #fda4af;">
            <strong>Status:</strong> Pending Permanent Deletion (all active sessions signed out &amp; login blocked)
          </p>
          <p style="margin: 0 0 8px; font-size: 13px; color: #e2e8f0;">
            <strong>Scheduled Permanent Deletion Date:</strong> ${this.escapeHtml(scheduledDateStr)}
          </p>
          ${safeReason ? `<p style="margin: 0; font-size: 12.5px; color: #cbd5e1;"><strong>Reason:</strong> ${safeReason}</p>` : ""}
        </div>
        <p style="margin: 0 0 16px; font-size: 13px; color: #cbd5e1; line-height: 1.6;">
          Changed your mind? You can recover your account and restore access to all your resumes and reports at any time before <strong>${this.escapeHtml(scheduledDateStr)}</strong>:
        </p>
        <a href="${recoverUrl}" style="display: inline-block; padding: 10px 20px; border-radius: 8px; background: #7c3aed; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
          Recover My Account
        </a>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: `JobPrep AI Account Scheduled for Deletion on ${scheduledDateStr}`,
      text: `Hi ${options.candidateName || "Candidate"}, ${intro} Your account is scheduled for permanent deletion on ${scheduledDateStr}. You can recover your account within 30 days at ${recoverUrl}.`,
      html,
    });
  }

  /**
   * Sends a 6-digit OTP to verify email ownership for 30-day account recovery.
   */
  static async sendAccountRecoveryOtpEmail(email: string, otp: string): Promise<void> {
    const safeOtp = this.escapeHtml(otp);
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #07071a; color: #f1f5f9; border-radius: 16px; border: 1px solid rgba(255,255,255,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #38bdf8;">JobPrep AI · Account Recovery</h1>
        </div>
        <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(56,189,248,0.3); border-radius: 12px; padding: 24px; text-align: center;">
          <h2 style="font-size: 18px; font-weight: 700; color: #ffffff; margin: 0 0 12px 0;">Recover Your Account</h2>
          <p style="font-size: 14px; color: rgba(148,163,184,0.85); line-height: 1.5; margin: 0 0 20px 0;">
            Use the verification code below to cancel your pending deletion and restore your JobPrep AI account:
          </p>
          <div style="display: inline-block; padding: 14px 28px; background: rgba(6,182,212,0.15); border: 1px solid rgba(6,182,212,0.45); border-radius: 10px; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #67e8f9; margin: 0 auto 20px auto;">
            ${safeOtp}
          </div>
          <p style="font-size: 12px; color: rgba(148,163,184,0.7); margin: 0;">This code expires in <strong>10 minutes</strong>.</p>
        </div>
      </div>
    `;
    const mailResult = await this.sendMail({
      to: email,
      subject: "JobPrep AI - Account Recovery Verification Code",
      text: `Your JobPrep AI account recovery code is: ${otp}. This code expires in 10 minutes.`,
      html,
    });
    if (mailResult?.messageId === "mock-message-id") {
      throw new Error("Email service is not configured. Unable to send real verification OTP.");
    }
  }

  /**
   * Sends confirmation email after successful account recovery within 30 days.
   */
  static async sendAccountRecoverySuccessEmail(options: {
    to: string;
    candidateName: string;
    recoveredAt: Date;
  }) {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const loginUrl = `${ENV.FRONTEND_URL.replace(/\/$/, "")}/login`;
    const recoveredStr = options.recoveredAt.toLocaleString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #34d399;">Your JobPrep AI Account Has Been Restored</h1>
        <p style="margin: 0 0 14px; font-size: 14px; color: #cbd5e1;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px; font-size: 13.5px; color: #cbd5e1; line-height: 1.6;">
          Your account recovery was verified on <strong>${this.escapeHtml(recoveredStr)}</strong>. Your scheduled deletion has been cancelled, your account is now <strong>Active</strong>, and all your existing resumes, analyses, and reports are fully accessible.
        </p>
        <a href="${loginUrl}" style="display: inline-block; padding: 10px 20px; border-radius: 8px; background: #10b981; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700;">
          Sign In to JobPrep AI
        </a>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: "JobPrep AI - Your Account Has Been Recovered",
      text: `Hi ${options.candidateName || "Candidate"}, your JobPrep AI account was restored on ${recoveredStr}. Scheduled deletion has been cancelled and you can sign in at ${loginUrl}.`,
      html,
    });
  }

  /**
   * Notifies the user right when permanent deletion/anonymization completes after 30 days.
   */
  static async sendPermanentDeletionCompletedEmail(options: {
    to: string;
    candidateName: string;
    deletedAt: Date;
  }) {
    const safeName = this.escapeHtml(options.candidateName || "Candidate");
    const deletedStr = options.deletedAt.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    const html = `
      <div style="font-family: 'Inter', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #0d0d1f; color: #e2e8f0; padding: 30px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08);">
        <h1 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Permanent Account Deletion Completed</h1>
        <p style="margin: 0 0 14px; font-size: 14px; color: #cbd5e1;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px; font-size: 13.5px; color: #cbd5e1; line-height: 1.6;">
          Following the end of the 30-day recovery period, your JobPrep AI account and personal profile/resume data were permanently deleted or anonymized on <strong>${this.escapeHtml(deletedStr)}</strong>. Financial invoices and compliance audit records required by law remain securely retained in anonymized form.
        </p>
      </div>
    `;

    return this.sendMail({
      to: options.to,
      subject: "JobPrep AI - Permanent Account Deletion Completed",
      text: `Hi ${options.candidateName || "Candidate"}, following the 30-day grace period, your JobPrep AI account and personal data were permanently deleted or anonymized on ${deletedStr}.`,
      html,
    });
  }
}
