"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileCheck2,
  LayoutGrid,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";
import {
  TEMPLATES,
  galleryOrder,
  getTemplate,
} from "@/features/resume-templates/engine/templates/registry";
import type { TemplateConfig } from "@/features/resume-templates/engine/types/template";
import { TemplateResumePreview } from "./TemplateResumePreview";

const ORDERED_TEMPLATES = galleryOrder(TEMPLATES);

export interface TemplateGalleryPanelProps {
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void | Promise<void>;
  onPreviewTemplate?: (templateId: string) => void;
  onClose?: () => void;
  resume: ParsedResumeRecord;
  sectionOrder?: string[];
  onDownloadPdf?: (templateId: string) => void | Promise<void>;
  isDownloadingPdf?: boolean;
  savingTemplateId?: string | null;
  inline?: boolean;
  fullWorkspace?: boolean;
}

export function TemplateGalleryPanel({
  selectedTemplateId,
  onSelectTemplate,
  onPreviewTemplate,
  onClose,
  resume,
  sectionOrder,
  onDownloadPdf,
  isDownloadingPdf = false,
  savingTemplateId = null,
  inline = false,
  fullWorkspace = false,
}: TemplateGalleryPanelProps) {
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null);

  const previewIndex = useMemo(
    () =>
      previewTemplateId
        ? ORDERED_TEMPLATES.findIndex((t) => t.id === previewTemplateId)
        : -1,
    [previewTemplateId]
  );

  const activePreviewTemplate: TemplateConfig | null = useMemo(() => {
    if (!previewTemplateId) return null;
    return getTemplate(previewTemplateId);
  }, [previewTemplateId]);

  const handleUseTemplate = async (templateId: string) => {
    await onSelectTemplate(templateId);
    setPreviewTemplateId(null);
    onClose?.();
  };

  const handlePreviewClick = (templateId: string) => {
    if (inline && onPreviewTemplate) {
      onPreviewTemplate(templateId);
    } else {
      setPreviewTemplateId(templateId);
    }
  };

  const stepPreview = (delta: number) => {
    if (ORDERED_TEMPLATES.length === 0) return;
    const idx = previewIndex >= 0 ? previewIndex : 0;
    const nextIdx =
      (idx + delta + ORDERED_TEMPLATES.length) % ORDERED_TEMPLATES.length;
    setPreviewTemplateId(ORDERED_TEMPLATES[nextIdx].id);
  };

  return (
    <div
      className={
        inline
          ? "flex h-full min-h-0 flex-col overflow-hidden"
          : fullWorkspace
          ? "flex h-full w-full min-h-0 flex-col overflow-hidden rounded-2xl border border-violet-500/35 bg-[#0b0b20]/95 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
          : "flex w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-violet-500/40 bg-[#0b0b20] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(124,58,237,0.25)]"
      }
      style={
        inline || fullWorkspace
          ? {
              display: "flex",
              flexDirection: "column",
              width: "100%",
              height: "100%",
              minHeight: 0,
              overflow: "hidden",
              backgroundColor: fullWorkspace ? "#0b0b20" : undefined,
            }
          : {
              width: "100%",
              maxWidth: "1180px",
              height: "88vh",
              maxHeight: "860px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              backgroundColor: "#0b0b20",
            }
      }
    >
      {/* Header (modal mode only; inline mode uses Resume Preview's own header) */}
      {!inline && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#10102a] px-4 py-3.5 sm:px-6"
          style={{ flexShrink: 0, backgroundColor: "#10102a" }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/35 bg-violet-500/20 text-violet-300">
                <LayoutGrid className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  Resume Template Gallery{" "}
                  <span className="ml-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-violet-300">
                    {TEMPLATES.length} Templates
                  </span>
                </h2>
                
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fullWorkspace && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-100 transition hover:bg-violet-500/30 hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back to Editor
              </button>
            )}
            {selectedTemplateId && selectedTemplateId !== "modern" && (
              <button
                type="button"
                onClick={() => handleUseTemplate("modern")}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                Reset to Basic Template
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Template Gallery"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Resume Preview Mode (modal mode) vs Gallery Grid */}
      {!inline && activePreviewTemplate ? (
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
          style={{ flex: "1 1 0%", minHeight: 0, overflow: "hidden" }}
        >
          {/* Left Sidebar: Template Details + Quick Switcher */}
          <div
            className="template-gallery-scrollbar flex w-full shrink-0 flex-col justify-between gap-4 overflow-y-auto border-b border-white/10 bg-[#0c0c24] p-4 lg:w-80 lg:border-b-0 lg:border-r lg:p-5"
            style={{ minHeight: 0, overflowY: "auto", backgroundColor: "#0c0c24" }}
          >
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setPreviewTemplateId(null)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back to all {ORDERED_TEMPLATES.length} templates
              </button>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xl font-extrabold text-white">
                    {activePreviewTemplate.name}
                  </h3>
                  {activePreviewTemplate.atsSafe && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <FileCheck2 className="h-3 w-3" />
                      ATS Ready
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {activePreviewTemplate.description}
                </p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-400">Layout</span>
                  <span className="font-semibold text-white">
                    {activePreviewTemplate.defaults.layout.columns === 2
                      ? "Two-column"
                      : "Single-column"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Body Font</span>
                  <span className="font-semibold text-white">
                    {activePreviewTemplate.defaults.typography.fontFamily}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Page Format</span>
                  <span className="font-semibold text-cyan-300">A4 Multi-page</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepPreview(-1)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => stepPreview(1)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <button
                type="button"
                disabled={savingTemplateId === activePreviewTemplate.id}
                onClick={() => handleUseTemplate(activePreviewTemplate.id)}
                className="btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-sm font-bold"
              >
                {savingTemplateId === activePreviewTemplate.id ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving Template...
                  </>
                ) : selectedTemplateId === activePreviewTemplate.id ? (
                  <>
                    <Check className="h-4 w-4" />
                    Selected (Keep Using)
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Use This Template
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: Live A4 Resume Preview with User's Own Data */}
          <div
            className="template-gallery-scrollbar min-h-0 flex-1 overflow-y-scroll bg-[#070716] p-4 sm:p-6"
            style={{ flex: "1 1 0%", minHeight: 0, overflowY: "scroll", overflowX: "hidden" }}
          >
            <div className="mx-auto max-w-3xl">
              <TemplateResumePreview
                resume={resume}
                templateId={activePreviewTemplate.id}
                sectionOrder={sectionOrder}
              />
            </div>
          </div>
        </div>
      ) : (
        /* Template Grid */
        <div
          className={`template-gallery-scrollbar min-h-0 flex-1 overflow-y-scroll ${
            inline ? "p-3.5 sm:p-4" : "p-4 sm:p-6"
          }`}
          style={{ flex: "1 1 0%", minHeight: 0, overflowY: "scroll", overflowX: "hidden" }}
        >
          <div
            className={
              inline
                ? "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
                : "grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
            }
          >
            {ORDERED_TEMPLATES.map((tpl) => {
                  const isSelected = selectedTemplateId === tpl.id;
                  const isSaving = savingTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`group flex flex-col overflow-hidden rounded-xl border transition ${
                        isSelected
                          ? "border-violet-400 bg-[#18163a] ring-1 ring-violet-400/70"
                          : "border-white/10 bg-[#12122c] hover:border-violet-400/60 hover:bg-[#171738]"
                      }`}
                    >
                      {/* Thumbnail */}
                      <div className="relative aspect-[210/297] w-full overflow-hidden bg-white">
                        <img
                          src={`/img/templates/thumb/${tpl.id}.webp`}
                          alt={`${tpl.name} resume template`}
                          loading="lazy"
                          className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.03]"
                        />

                        {isSelected && (
                          <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                            <Check className="h-3 w-3" />
                            Active
                          </div>
                        )}

                        {/* Hover overlay actions */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/65 p-3 opacity-0 backdrop-blur-[2px] transition duration-200 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => handlePreviewClick(tpl.id)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/25"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Preview My Resume
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleUseTemplate(tpl.id)}
                            className="btn-primary flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold"
                          >
                            {isSaving ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            {isSelected ? "Selected" : "Select Template"}
                          </button>
                        </div>
                      </div>

                      {/* Card Footer — name only */}
                      <div className="px-2.5 py-2">
                        <h3 className="truncate text-center text-xs font-bold text-white sm:text-sm">
                          {tpl.name}
                        </h3>
                      </div>
                    </div>
                  );
                })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface TemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void | Promise<void>;
  resume: ParsedResumeRecord;
  sectionOrder?: string[];
  onDownloadPdf?: (templateId: string) => void | Promise<void>;
  isDownloadingPdf?: boolean;
  savingTemplateId?: string | null;
}

export function TemplateGalleryModal({
  open,
  onClose,
  selectedTemplateId,
  onSelectTemplate,
  resume,
  sectionOrder,
  onDownloadPdf,
  isDownloadingPdf = false,
  savingTemplateId = null,
}: TemplateGalleryModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#040410]/85 p-3 backdrop-blur-md sm:p-5"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        backgroundColor: "rgba(4, 4, 16, 0.88)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Resume Template Gallery"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <TemplateGalleryPanel
        selectedTemplateId={selectedTemplateId}
        onSelectTemplate={onSelectTemplate}
        onClose={onClose}
        resume={resume}
        sectionOrder={sectionOrder}
        onDownloadPdf={onDownloadPdf}
        isDownloadingPdf={isDownloadingPdf}
        savingTemplateId={savingTemplateId}
      />
    </div>,
    document.body
  );
}
