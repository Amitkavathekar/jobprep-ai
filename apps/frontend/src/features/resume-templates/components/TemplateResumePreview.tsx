"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  RemoveFormatting,
} from "lucide-react";
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";
import {
  mapParsedResumeToCVAurumDocument,
  applyCVAurumDocumentToParsedResume,
} from "@/features/resume-templates/adapter";
import { TemplateRenderer } from "@/features/resume-templates/engine/templates/TemplateRenderer";
import type {
  EditFn,
  MetaEditFn,
} from "@/features/resume-templates/engine/templates/_shared/Editable";
import type { ResumeDocument } from "@/features/resume-templates/engine/types/document";
import { PAGE_DIMENSIONS, MM_TO_PX } from "@/features/resume-templates/engine/types/metadata";
import { ensureFontsReady } from "@/features/resume-templates/engine/data/fonts";
import { documentFaces } from "@/features/resume-templates/engine/lib/documentFaces";
import { preparePrintTree } from "@/features/resume-templates/engine/lib/pdf/prepareTree";
import { extractPageBlocks } from "@/features/resume-templates/engine/lib/pdf/walk";
import { paginate } from "@/features/resume-templates/engine/lib/pdf/paginate";
import {
  computeFirstPageUsablePageHeightPx,
  computeUsablePageHeightPx,
  exceedsOnePage,
  findMainColumnPaddingPx,
  onePageMarginMm,
} from "@/features/resume-templates/engine/lib/pdf/metrics";
import { getTemplate } from "@/features/resume-templates/engine/templates/registry";

const A4_W = PAGE_DIMENSIONS.A4.w; // ~793.7px
const A4_H = PAGE_DIMENSIONS.A4.h; // ~1122.5px

interface SelectionPopoverState {
  visible: boolean;
  top: number;
  left: number;
  isRich: boolean;
}

interface FormatActiveState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

const EMPTY_FORMAT: FormatActiveState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
};

const CVA_TO_JP_KEY: Record<string, string> = {
  summary: "summary",
  work: "experience",
  skills: "skills",
  projects: "projects",
  education: "education",
  certificates: "certifications",
  awards: "achievements",
};

function resolveJobPrepSectionKey(cvaKey: string, resume: ParsedResumeRecord): string {
  if (CVA_TO_JP_KEY[cvaKey]) return CVA_TO_JP_KEY[cvaKey];
  if (cvaKey.startsWith("custom-extra-")) {
    return `extra:${cvaKey.slice("custom-extra-".length)}`;
  }
  if (cvaKey === "languages") {
    const additional = resume.parsed_data?.additional_sections || [];
    const idx = additional.findIndex((s) => /^languages?$/i.test((s.title || "").trim()));
    if (idx >= 0) return `extra:${idx}`;
  }
  return cvaKey;
}

export interface TemplateResumePreviewProps {
  resume: ParsedResumeRecord;
  templateId: string;
  sectionOrder?: string[];
  className?: string;
  onPageCountChange?: (pages: number) => void;
  editable?: boolean;
  onResumeChange?: (updated: ParsedResumeRecord) => void;
  onDocChange?: (doc: ResumeDocument) => void;
  onAddSection?: () => void;
  onMoveSection?: (sectionKey: string, direction: "up" | "down") => void;
  onRemoveSection?: (sectionKey: string, sectionTitle: string) => void;
}

export const TemplateResumePreview = memo(function TemplateResumePreview({
  resume,
  templateId,
  sectionOrder,
  className = "",
  onPageCountChange,
  editable = false,
  onResumeChange,
  onDocChange,
  onAddSection,
  onMoveSection,
  onRemoveSection,
}: TemplateResumePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetOuterRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(560);
  const [pageInfo, setPageInfo] = useState<{
    pageCount: number;
    cutsPx: number[];
    contentHeightPx: number;
  }>({
    pageCount: 1,
    cutsPx: [],
    contentHeightPx: A4_H,
  });

  const [popover, setPopover] = useState<SelectionPopoverState>({
    visible: false,
    top: 0,
    left: 0,
    isRich: false,
  });
  const [formatState, setFormatState] = useState<FormatActiveState>(EMPTY_FORMAT);

  const mappedDoc = useMemo(
    () => mapParsedResumeToCVAurumDocument(resume, templateId, sectionOrder),
    [resume, templateId, sectionOrder]
  );

  // Preserve live CVAurum edits (newly added skill chips, rich HTML inline formatting,
  // and user-chosen fontSize / lineHeight overrides) across external re-hydrations.
  const [liveDoc, setLiveDoc] = useState<ResumeDocument>(mappedDoc);
  const lastEmittedRecordRef = useRef<ParsedResumeRecord | null>(null);
  const prevTemplateIdRef = useRef<string>(templateId);
  const prevSectionOrderKeyRef = useRef<string>(JSON.stringify(sectionOrder || []));
  const typoOverrideRef = useRef<{ fontSize?: number; lineHeight?: number }>({});

  useEffect(() => {
    const orderKey = JSON.stringify(sectionOrder || []);
    const templateChanged = prevTemplateIdRef.current !== templateId;
    const orderChanged = prevSectionOrderKeyRef.current !== orderKey;

    if (templateChanged) {
      typoOverrideRef.current = {};
    }

    if (!templateChanged && !orderChanged && resume === lastEmittedRecordRef.current) {
      return;
    }

    prevTemplateIdRef.current = templateId;
    prevSectionOrderKeyRef.current = orderKey;

    const merged = structuredClone(mappedDoc);
    if (typoOverrideRef.current.fontSize != null) {
      merged.metadata.typography.fontSize = typoOverrideRef.current.fontSize;
    }
    if (typoOverrideRef.current.lineHeight != null) {
      merged.metadata.typography.lineHeight = typoOverrideRef.current.lineHeight;
    }
    setLiveDoc(merged);
    onDocChange?.(merged);
  }, [mappedDoc, resume, templateId, sectionOrder, onDocChange]);

  const doc = editable ? liveDoc : mappedDoc;
  const docRef = useRef(doc);
  docRef.current = doc;
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  const commitEditedDoc = useCallback(
    (cloned: ResumeDocument) => {
      docRef.current = cloned;
      setLiveDoc(cloned);
      onDocChange?.(cloned);
      if (onResumeChange) {
        const nextRecord = applyCVAurumDocumentToParsedResume(resumeRef.current, cloned);
        lastEmittedRecordRef.current = nextRecord;
        onResumeChange(nextRecord);
      }
    },
    [onDocChange, onResumeChange]
  );

  const handleEditContent = useCallback<EditFn>(
    (recipe) => {
      const cloned = structuredClone(docRef.current);
      recipe(cloned.content);
      commitEditedDoc(cloned);
    },
    [commitEditedDoc]
  );

  const handleEditMeta = useCallback<MetaEditFn>(
    (recipe) => {
      const cloned = structuredClone(docRef.current);
      recipe(cloned.metadata);
      typoOverrideRef.current = {
        fontSize: cloned.metadata.typography.fontSize,
        lineHeight: cloned.metadata.typography.lineHeight,
      };
      commitEditedDoc(cloned);
    },
    [commitEditedDoc]
  );

  const handleCanvasMoveSection = useCallback(
    (cvaKey: string, delta: -1 | 1, inAside?: boolean) => {
      const cloned = structuredClone(docRef.current);
      const list = inAside ? cloned.metadata.layout.aside : cloned.metadata.layout.main;
      const idx = list.indexOf(cvaKey);
      if (idx !== -1) {
        const targetIdx = idx + delta;
        if (targetIdx >= 0 && targetIdx < list.length) {
          const [moved] = list.splice(idx, 1);
          list.splice(targetIdx, 0, moved);
          commitEditedDoc(cloned);
        }
      }
      if (onMoveSection) {
        const jpKey = resolveJobPrepSectionKey(cvaKey, resumeRef.current);
        onMoveSection(jpKey, delta === -1 ? "up" : "down");
      }
    },
    [commitEditedDoc, onMoveSection]
  );

  const handleCanvasRemoveSection = useCallback(
    (cvaKey: string, title: string) => {
      if (onRemoveSection) {
        const jpKey = resolveJobPrepSectionKey(cvaKey, resumeRef.current);
        onRemoveSection(jpKey, title);
        return;
      }
      const cloned = structuredClone(docRef.current);
      cloned.metadata.layout.main = cloned.metadata.layout.main.filter((k) => k !== cvaKey);
      cloned.metadata.layout.aside = cloned.metadata.layout.aside.filter((k) => k !== cvaKey);
      commitEditedDoc(cloned);
    },
    [commitEditedDoc, onRemoveSection]
  );

  const adjustTypography = (patch: { fontSize?: number; lineHeight?: number }) => {
    handleEditMeta((m) => {
      if (typeof patch.fontSize === "number") {
        m.typography.fontSize = Math.min(16, Math.max(7, Number(patch.fontSize.toFixed(1))));
      }
      if (typeof patch.lineHeight === "number") {
        m.typography.lineHeight = Math.min(2.2, Math.max(1.0, Number(patch.lineHeight.toFixed(2))));
      }
    });
  };

  // Track text selections inside the template sheet to show floating formatting tools
  const refreshSelectionToolbar = useCallback(() => {
    if (!editable || typeof window === "undefined") {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const sel = window.getSelection();
    const sheetEl = sheetRef.current;
    const outerEl = sheetOuterRef.current;
    if (!sel || !sheetEl || !outerEl || sel.rangeCount === 0) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const anchor = sel.anchorNode;
    const insideSheet = Boolean(anchor && sheetEl.contains(anchor));
    const anchorEl =
      anchor instanceof HTMLElement ? anchor : anchor?.parentElement ?? null;
    const editableEl = anchorEl?.closest(".rm-editable") as HTMLElement | null;
    const insideEditable = Boolean(editableEl);

    if (!insideSheet || !insideEditable) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      setFormatState(EMPTY_FORMAT);
      return;
    }

    try {
      setFormatState({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        strike: document.queryCommandState("strikeThrough"),
      });
    } catch {
      setFormatState(EMPTY_FORMAT);
    }

    if (sel.isCollapsed || sel.toString().trim().length === 0) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const outerRect = outerEl.getBoundingClientRect();
    const rawLeft = rect.left - outerRect.left + rect.width / 2;
    const clampedLeft = Math.max(125, Math.min(outerRect.width - 125, rawLeft));
    const rawTop = rect.top - outerRect.top - 44;
    const finalTop = rawTop < 6 ? rect.bottom - outerRect.top + 8 : rawTop;

    setPopover({
      visible: true,
      top: finalTop,
      left: clampedLeft,
      isRich: Boolean(editableEl?.classList.contains("rm-rich")),
    });
  }, [editable]);

  useEffect(() => {
    if (!editable) return;
    const onSelectionChange = () => refreshSelectionToolbar();
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [editable, refreshSelectionToolbar]);

  const getActiveEditableTarget = (): HTMLElement | null => {
    const sel = window.getSelection();
    const anchorEl =
      sel?.anchorNode instanceof HTMLElement
        ? sel.anchorNode
        : sel?.anchorNode?.parentElement ?? null;
    const target =
      (anchorEl?.closest(".rm-editable") as HTMLElement | null) ||
      (document.activeElement?.closest(".rm-editable") as HTMLElement | null);
    if (!target || !sheetRef.current?.contains(target)) return null;
    return target;
  };

  const applyFormatCommand = (
    command: "bold" | "italic" | "underline" | "strikeThrough" | "removeFormat"
  ) => {
    if (typeof document === "undefined") return;
    const editableTarget = getActiveEditableTarget();
    if (!editableTarget || !editableTarget.classList.contains("rm-rich")) return;

    if (document.activeElement !== editableTarget) {
      editableTarget.focus();
    }

    document.execCommand(command, false);
    editableTarget.dispatchEvent(new CustomEvent("rm-format-commit"));
    refreshSelectionToolbar();
  };

  const applySelectionFontSize = (sizeCss: string) => {
    if (typeof document === "undefined" || !sizeCss) return;
    const editableTarget = getActiveEditableTarget();
    const sel = window.getSelection();
    if (!editableTarget || !editableTarget.classList.contains("rm-rich") || !sel || sel.isCollapsed) {
      return;
    }

    if (document.activeElement !== editableTarget) {
      editableTarget.focus();
    }

    document.execCommand("fontSize", false, "7");
    const fontTags = editableTarget.querySelectorAll('font[size="7"]');
    let lastSpan: HTMLSpanElement | null = null;
    fontTags.forEach((fontEl) => {
      const span = document.createElement("span");
      span.style.fontSize = sizeCss;
      while (fontEl.firstChild) {
        span.appendChild(fontEl.firstChild);
      }
      fontEl.replaceWith(span);
      lastSpan = span;
    });

    if (lastSpan) {
      const range = document.createRange();
      range.selectNodeContents(lastSpan);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    editableTarget.dispatchEvent(new CustomEvent("rm-format-commit"));
    refreshSelectionToolbar();
  };

  const adjustSelectionFontSize = (deltaPx: number) => {
    if (typeof window === "undefined") return;
    const editableTarget = getActiveEditableTarget();
    const sel = window.getSelection();
    if (!editableTarget || !sel || sel.isCollapsed) return;

    // Non-rich fields (names, titles, headings) render as plain text in print/preview exports;
    // scale their typography cleanly via metadata instead of injecting raw <span> HTML.
    if (!editableTarget.classList.contains("rm-rich")) {
      const stepPt = deltaPx > 0 ? 0.5 : -0.5;
      adjustTypography({ fontSize: docRef.current.metadata.typography.fontSize + stepPt });
      return;
    }

    const node =
      sel.anchorNode instanceof HTMLElement
        ? sel.anchorNode
        : sel.anchorNode?.parentElement;
    const currentPx = node ? parseFloat(window.getComputedStyle(node).fontSize) || 12 : 12;
    const nextPx = Math.min(28, Math.max(8, Math.round((currentPx + deltaPx) * 2) / 2));
    applySelectionFontSize(`${nextPx}px`);
  };

  // Measure available width so the A4 sheet scales crisply to fit any screen/panel
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 40) {
        setContainerWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure true A4 multi-page breaks using CVAurum's exact paginator
  useEffect(() => {
    let cancelled = false;

    async function measurePages() {
      await ensureFontsReady(documentFaces(doc));
      if (cancelled) return;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      if (cancelled) return;

      const sheet = sheetRef.current?.firstElementChild as HTMLElement | null;
      if (!sheet) return;

      if (!editable) {
        preparePrintTree(sheet);
      }

      const contentH = sheet.scrollHeight;
      const overflow = exceedsOnePage(contentH, A4_H, onePageMarginMm(doc.metadata));
      if (!overflow) {
        if (!cancelled) {
          setPageInfo({
            pageCount: 1,
            cutsPx: [],
            contentHeightPx: Math.max(A4_H, contentH),
          });
          onPageCountChange?.(1);
        }
        return;
      }

      try {
        const padding = findMainColumnPaddingPx(sheet);
        const usable = computeUsablePageHeightPx(A4_H, padding);
        const firstUsable = computeFirstPageUsablePageHeightPx(A4_H, padding);
        const blocks = extractPageBlocks(sheet, usable);
        const res = paginate({
          blocks,
          contentHeightPx: sheet.getBoundingClientRect().height,
          usablePageHeightPx: usable,
          firstPageUsablePageHeightPx: firstUsable,
          maxPageHeightPx: A4_H,
        });
        const lastCut = res.cutsPx.length ? res.cutsPx[res.cutsPx.length - 1] : 0;
        const totalH = Math.max(A4_H * res.pageCount, lastCut + A4_H, contentH);
        if (!cancelled) {
          setPageInfo({
            pageCount: res.pageCount,
            cutsPx: res.cutsPx,
            contentHeightPx: totalH,
          });
          onPageCountChange?.(res.pageCount);
        }
      } catch {
        const fallbackCount = Math.max(1, Math.ceil(contentH / (A4_H - 13 * MM_TO_PX)));
        const cuts = Array.from(
          { length: fallbackCount - 1 },
          (_, i) => (i + 1) * (A4_H - 26 * MM_TO_PX)
        );
        if (!cancelled) {
          setPageInfo({
            pageCount: fallbackCount,
            cutsPx: cuts,
            contentHeightPx: Math.max(A4_H * fallbackCount, contentH),
          });
          onPageCountChange?.(fallbackCount);
        }
      }
    }

    const timer = window.setTimeout(measurePages, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [doc, editable, onPageCountChange]);

  const scale = Math.min(1, Math.max(0.25, (containerWidth - 8) / A4_W));
  const totalHeightPx = Math.max(A4_H, pageInfo.contentHeightPx);
  const tpl = getTemplate(templateId);
  const currentLineHeight = doc.metadata.typography.lineHeight;

  const renderFormatButtons = () => {
    const items: Array<{
      cmd: "bold" | "italic" | "underline" | "strikeThrough" | "removeFormat";
      title: string;
      active: boolean;
      icon: typeof Bold;
    }> = [
      { cmd: "bold", title: "Bold (Ctrl+B)", active: formatState.bold, icon: Bold },
      { cmd: "italic", title: "Italic (Ctrl+I)", active: formatState.italic, icon: Italic },
      { cmd: "underline", title: "Underline (Ctrl+U)", active: formatState.underline, icon: Underline },
      { cmd: "strikeThrough", title: "Strikethrough", active: formatState.strike, icon: Strikethrough },
      { cmd: "removeFormat", title: "Clear Formatting", active: false, icon: RemoveFormatting },
    ];
    return items.map((item) => {
      const Icon = item.icon;
      return (
        <button
          key={item.cmd}
          type="button"
          title={item.title}
          aria-label={item.title}
          onMouseDown={(e) => {
            e.preventDefault();
            applyFormatCommand(item.cmd);
          }}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
            item.active
              ? "bg-violet-600 text-white shadow-sm"
              : "text-slate-200 hover:bg-white/15 hover:text-white"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      );
    });
  };

  return (
    <div ref={containerRef} className={`flex w-full flex-col items-center ${className}`}>
      {!editable && (
        <div className="mb-2.5 flex w-full items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Template: <strong className="text-violet-300">{tpl.name}</strong>
            <span className="ml-2 text-slate-500">
              ({tpl.defaults.layout.columns === 2 ? "Two-column" : "Single-column"})
            </span>
          </span>
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
            A4 · {pageInfo.pageCount} {pageInfo.pageCount === 1 ? "Page" : "Pages"}
          </span>
        </div>
      )}

      {/* Scaled A4 Sheet + Floating Selection Bar */}
      <div
        ref={sheetOuterRef}
        className="relative rounded-lg border border-white/15 bg-white shadow-[0_12px_40px_rgba(0,0,0,0.55)]"
        style={{
          width: Math.round(A4_W * scale),
          height: Math.round(totalHeightPx * scale),
          direction: "ltr",
        }}
      >
        {editable && popover.visible && (
          <div
            className="absolute z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-violet-400/50 bg-[#0d0c24]/95 px-2 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.65)] backdrop-blur-md"
            style={{
              top: popover.top,
              left: popover.left,
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {popover.isRich && (
              <>
                <div className="flex items-center gap-0.5">
                  {renderFormatButtons()}
                </div>
                <div className="h-4 w-px bg-white/15" />
              </>
            )}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Decrease selected text size"
                aria-label="Decrease selected text size"
                onMouseDown={(e) => {
                  e.preventDefault();
                  adjustSelectionFontSize(-1.5);
                }}
                className="inline-flex h-7 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold text-slate-200 transition hover:bg-white/15 hover:text-white"
              >
                A-
              </button>
              <button
                type="button"
                title="Increase selected text size"
                aria-label="Increase selected text size"
                onMouseDown={(e) => {
                  e.preventDefault();
                  adjustSelectionFontSize(1.5);
                }}
                className="inline-flex h-7 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold text-slate-200 transition hover:bg-white/15 hover:text-white"
              >
                A+
              </button>
            </div>
            <div className="h-4 w-px bg-white/15" />
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Decrease text line height"
                aria-label="Decrease text line height"
                onMouseDown={(e) => {
                  e.preventDefault();
                  adjustTypography({ lineHeight: currentLineHeight - 0.1 });
                }}
                className="inline-flex h-7 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold text-cyan-200 transition hover:bg-white/15 hover:text-white"
              >
                H-
              </button>
              <button
                type="button"
                title="Increase text line height"
                aria-label="Increase text line height"
                onMouseDown={(e) => {
                  e.preventDefault();
                  adjustTypography({ lineHeight: currentLineHeight + 0.1 });
                }}
                className="inline-flex h-7 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold text-cyan-200 transition hover:bg-white/15 hover:text-white"
              >
                H+
              </button>
            </div>
          </div>
        )}

        <div className="h-full w-full overflow-hidden rounded-lg">
          <div
            style={{
              width: A4_W,
              minHeight: totalHeightPx,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            <div ref={sheetRef} style={{ width: A4_W, minHeight: A4_H }}>
              <TemplateRenderer
                doc={doc}
                mode={editable ? "preview" : "print"}
                edit={editable && onResumeChange ? handleEditContent : undefined}
                editMeta={editable && onResumeChange ? handleEditMeta : undefined}
                fitScale={1}
                onAddSection={editable ? onAddSection : undefined}
                onMoveSection={editable ? handleCanvasMoveSection : undefined}
                onRemoveSection={editable ? handleCanvasRemoveSection : undefined}
              />
            </div>

            {/* Multi-page break dividers */}
            {pageInfo.cutsPx.map((cutY, idx) => (
              <div
                key={idx}
                className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                style={{ top: cutY }}
              >
                <div className="h-[2px] flex-1 border-t-2 border-dashed border-violet-500/70" />
                <span className="rounded-full border border-violet-500/40 bg-[#0d0d28]/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200 shadow">
                  Page {idx + 2} starts
                </span>
                <div className="h-[2px] flex-1 border-t-2 border-dashed border-violet-500/70" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
