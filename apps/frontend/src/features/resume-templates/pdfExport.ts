import type { ResumeDocument } from "@/features/resume-templates/engine/types/document";
import { triggerBlobDownload } from "@/utils/resumeExport";

export interface TemplatePdfExportResult {
  fileName: string;
  pages: number;
  bytes: number;
}

/**
 * Exports a multi-page A4 vector PDF with selectable text matching the
 * selected CVAurum template's exact layout and design.
 */
export async function exportTemplatePdf(
  doc: ResumeDocument,
  baseFileName?: string
): Promise<TemplatePdfExportResult> {
  const { renderResumePdf, lastRenderedPageCount } = await import(
    "@/features/resume-templates/engine/lib/pdf/render"
  );

  const bytes = await renderResumePdf(doc);
  const safeBase = (baseFileName || doc.title || "Resume")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const fileName = `${safeBase || "Resume"}.pdf`;

  const blob = new Blob([bytes as unknown as BlobPart], {
    type: "application/pdf",
  });
  triggerBlobDownload(blob, fileName);

  return {
    fileName,
    pages: lastRenderedPageCount(),
    bytes: bytes.byteLength,
  };
}
