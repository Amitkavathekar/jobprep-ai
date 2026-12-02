"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Eye, FileText, Loader2, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingSpinner, Modal, StatusBadge } from "@/components/common";
import {
  fetchInvoicePdfBlobApi,
  getMyInvoicesApi,
  type InvoiceItem,
} from "@/services/paymentService";

function formatMoney(amount: number, currency: string = "INR") {
  const code = (currency || "INR").toUpperCase();
  const formatted = Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return code === "INR" ? `₹${formatted}` : `${code} ${formatted}`;
}

function formatInvoiceDate(dateStr?: string) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export function BillingInvoices() {
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const loadInvoices = useCallback(async () => {
    try {
      setError(null);
      const data = await getMyInvoicesApi();
      setInvoices(data);
    } catch (err) {
      console.error("Failed to fetch billing invoices:", err);
      setError("Unable to load your invoices right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getMyInvoicesApi()
      .then((data) => {
        if (active) {
          setInvoices(data);
          setError(null);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch billing invoices:", err);
        if (active) {
          setError("Unable to load your invoices right now.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    const handleSubUpdated = () => {
      loadInvoices();
    };
    window.addEventListener("subscription-updated", handleSubUpdated);
    return () => {
      active = false;
      window.removeEventListener("subscription-updated", handleSubUpdated);
      revokePreviewUrl();
    };
  }, [loadInvoices, revokePreviewUrl]);

  const handleViewInvoice = async (invoice: InvoiceItem) => {
    const key = invoice.invoiceNumber || invoice._id;
    try {
      setLoadingPdfId(key);
      revokePreviewUrl();
      setActiveInvoice(invoice);
      const blob = await fetchInvoicePdfBlobApi(key, false);
      const objectUrl = URL.createObjectURL(blob);
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } catch (err) {
      console.error("Failed to preview invoice PDF:", err);
      const msg = "Unable to load the PDF preview. Please try downloading instead.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoadingPdfId(null);
    }
  };

  const handleDownloadInvoice = async (invoice: InvoiceItem) => {
    const key = invoice.invoiceNumber || invoice._id;
    try {
      setDownloadingId(key);
      const blob = await fetchInvoicePdfBlobApi(key, true);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = invoice.pdfFileName || `JobPrepAI_Invoice_${key}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Invoice PDF downloaded.");
    } catch (err) {
      console.error("Failed to download invoice PDF:", err);
      const msg = "Unable to download invoice PDF. Please try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCloseModal = () => {
    setActiveInvoice(null);
    revokePreviewUrl();
  };

  return (
    <>
      <section
        aria-labelledby="dashboard-invoices-heading"
        className="flex flex-col rounded-2xl border border-white/10 bg-linear-to-br from-violet-300/10 via-slate-900/60 to-cyan-300/5 p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2
              className="text-xl font-bold tracking-tight text-white"
              id="dashboard-invoices-heading"
            >
              Billing &amp; Invoices
            </h2>
            <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-2.5 py-0.5 text-xs font-semibold text-violet-300">
              {invoices.length} {invoices.length === 1 ? "invoice" : "invoices"}
            </span>
          </div>
          {error && (
            <p className="text-xs font-medium text-rose-300" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <LoadingSpinner text="Loading your billing invoices..." minHeight={140} />
          ) : invoices.length === 0 ? (
            <div className="py-6">
              <EmptyState
                icon={<ReceiptText aria-hidden="true" className="size-6 text-violet-300" />}
                title="No invoices yet"
                description="When you upgrade to a paid JobPrep AI plan, your payment receipts and PDF invoices will appear here automatically."
              />
            </div>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-white/10 text-[13px] font-semibold text-slate-200/80">
                  <th className="px-3 py-3">Invoice</th>
                  <th className="px-3 py-3">Plan</th>
                  <th className="px-3 py-3">Payment ID</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => {
                  const invKey = invoice.invoiceNumber || invoice._id;
                  const isPreviewLoading = loadingPdfId === invKey;
                  const isDownloading = downloadingId === invKey;

                  return (
                    <tr
                      key={invoice._id || invKey}
                      className="border-b border-white/5 transition-colors hover:bg-white/[0.03]"
                    >
                      <td className="px-3 py-3.5 text-[13px] font-semibold text-violet-300">
                        <div className="flex items-center gap-2">
                          <FileText
                            aria-hidden="true"
                            className="size-4 shrink-0 text-slate-300/80"
                          />
                          <span className="font-mono">{invoice.invoiceNumber}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-xs text-slate-200">
                        <div className="font-semibold text-white">{invoice.planName}</div>
                        {invoice.planDuration && (
                          <div className="text-[11px] text-slate-400">
                            {invoice.planDuration}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-slate-400">
                        {invoice.razorpayPaymentId}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs text-slate-400">
                        {formatInvoiceDate(invoice.paymentDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-[13px] font-bold text-white">
                        {formatMoney(invoice.amount, invoice.currency)}
                        {invoice.gstDetails?.applicable && (
                          <span className="ml-1.5 rounded border border-cyan-400/20 bg-cyan-400/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                            Incl. {invoice.gstDetails.rate}% GST
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={invoice.transactionStatus} dot />
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleViewInvoice(invoice)}
                            disabled={isPreviewLoading}
                            className="border-violet-400/30 bg-violet-500/10 text-xs text-violet-200 hover:bg-violet-500/20"
                          >
                            {isPreviewLoading ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                            View
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadInvoice(invoice)}
                            disabled={isDownloading}
                            className="border-white/15 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/10"
                          >
                            {isDownloading ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Download className="size-3.5" />
                            )}
                            Download PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <Modal
        isOpen={Boolean(activeInvoice)}
        onClose={handleCloseModal}
        maxWidth={840}
        icon={<ReceiptText className="size-5 text-violet-400" />}
        title={activeInvoice ? `Invoice ${activeInvoice.invoiceNumber}` : "Invoice Preview"}
        subtitle={
          activeInvoice
            ? `${activeInvoice.planName} · Paid on ${formatInvoiceDate(activeInvoice.paymentDate)}`
            : undefined
        }
        footer={
          activeInvoice ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                Payment ID:{" "}
                <span className="font-mono text-slate-200">
                  {activeInvoice.razorpayPaymentId}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCloseModal}
                  className="border-white/15 text-slate-300 hover:bg-white/10"
                >
                  Close
                </Button>
                <Button
                  type="button"
                  onClick={() => handleDownloadInvoice(activeInvoice)}
                  disabled={
                    downloadingId === (activeInvoice.invoiceNumber || activeInvoice._id)
                  }
                  className="border-0 bg-linear-to-r from-violet-600 to-cyan-500 text-white hover:brightness-110"
                >
                  <Download className="size-4" />
                  Download PDF
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {activeInvoice && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs sm:grid-cols-3">
              <div>
                <div className="text-slate-400">Billed To</div>
                <div className="mt-0.5 font-semibold text-white">
                  {activeInvoice.customerName}
                </div>
                <div className="text-slate-400">{activeInvoice.customerEmail}</div>
              </div>
              <div>
                <div className="text-slate-400">Order &amp; Payment ID</div>
                <div className="mt-0.5 font-mono text-slate-200">
                  {activeInvoice.razorpayOrderId}
                </div>
                <div className="font-mono text-slate-400">
                  {activeInvoice.razorpayPaymentId}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Total Paid</div>
                <div className="mt-0.5 text-base font-bold text-emerald-400">
                  {formatMoney(activeInvoice.amount, activeInvoice.currency)}
                </div>
                {activeInvoice.gstDetails?.applicable && (
                  <div className="text-cyan-300">
                    Includes {activeInvoice.gstDetails.rate}% GST (
                    {formatMoney(
                      activeInvoice.gstDetails.totalTaxAmount,
                      activeInvoice.currency
                    )}
                    )
                  </div>
                )}
              </div>
            </div>

            <div className="h-[520px] w-full overflow-hidden rounded-xl border border-white/10 bg-slate-950">
              {previewUrl ? (
                <iframe
                  title={`Invoice ${activeInvoice.invoiceNumber}`}
                  src={previewUrl}
                  className="h-full w-full border-0"
                />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <LoadingSpinner text="Rendering PDF invoice..." minHeight={200} />
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
