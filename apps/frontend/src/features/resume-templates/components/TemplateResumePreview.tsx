"use client";

import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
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
import { toast } from "sonner";
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";
import {
  mapParsedResumeToCVAurumDocument,
  applyCVAurumDocumentToParsedResume,
} from "@/features/resume-templates/adapter";
import { TemplateRenderer } from "@/features/resume-templates/engine/templates/TemplateRenderer";
import {
  ValidationDisabledContext,
  type EditFn,
  type MetaEditFn,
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

export interface ResumePreviewToolbarSnapshot {
  canUndo: boolean;
  canRedo: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  highlight: boolean;
  textAlign: "left" | "center" | "right" | "justify";
  listType: string | null;
  blockType: string;
  fontSize: string;
  lineHeight: number;
}

export interface TemplateResumePreviewHandle {
  undo: () => void;
  redo: () => void;
  execMark: (mark: string) => void;
  setColor: (nodeType: string, color: string | null) => void;
  setAlign: (align: "left" | "center" | "right" | "justify") => void;
  toggleList: (listStyleType: string, ordered?: boolean) => void;
  toggleTodo: () => void;
  toggleCollapse: () => void;
  insertBlock: (type: string) => void;
  turnInto: (type: string) => void;
  stepFontSize: (delta: number) => void;
  setFontSize: (sizePx: string) => void;
  setLineHeight: (val: number) => void;
  indent: () => void;
  outdent: () => void;
  insertLink: (url: string, text?: string) => void;
  insertTable: (rows: number, cols: number) => void;
  insertEmoji: (emoji: string) => void;
  insertMedia: (nodeType: string, url: string, name?: string) => void;
  insertHtml: (html: string) => void;
  commentSelection: () => void;
  getPreviewRootEl: () => HTMLElement | null;
  getToolbarSnapshot: () => ResumePreviewToolbarSnapshot;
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
  highlightTerms?: string[];
  latestAppliedTerm?: string | null;
  hideTemplateMeta?: boolean;
  disableValidation?: boolean;
  onToolbarStateChange?: (snapshot: ResumePreviewToolbarSnapshot) => void;
}

interface PageChrome {
  rootBg: string;
  paddingTopPx: number;
  aside?: { leftPx: number; widthPx: number; background: string };
  spine?: { leftPx: number; widthPx: number; background: string };
}

interface PageInfo {
  pageCount: number;
  cutsPx: number[];
  contentHeightPx: number;
  chrome: PageChrome;
}

function isSamePageInfo(a: PageInfo, b: PageInfo): boolean {
  if (a.pageCount !== b.pageCount) return false;
  if (Math.abs(a.contentHeightPx - b.contentHeightPx) > 0.5) return false;
  if (a.cutsPx.length !== b.cutsPx.length) return false;
  for (let i = 0; i < a.cutsPx.length; i++) {
    if (Math.abs(a.cutsPx[i] - b.cutsPx[i]) > 0.5) return false;
  }
  if (
    a.chrome.rootBg !== b.chrome.rootBg ||
    Math.abs(a.chrome.paddingTopPx - b.chrome.paddingTopPx) > 0.5 ||
    a.chrome.aside?.background !== b.chrome.aside?.background ||
    a.chrome.aside?.leftPx !== b.chrome.aside?.leftPx ||
    a.chrome.aside?.widthPx !== b.chrome.aside?.widthPx ||
    a.chrome.spine?.background !== b.chrome.spine?.background ||
    a.chrome.spine?.leftPx !== b.chrome.spine?.leftPx ||
    a.chrome.spine?.widthPx !== b.chrome.spine?.widthPx
  ) {
    return false;
  }
  return true;
}

function normalizeAppliedTerm(raw: string): string {
  return String(raw || "")
    .replace(/^[•\-*▪▫‣●◦>]\s*/, "")
    .replace(/[\u2010-\u2015\u2212]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function readBlockNormalizedText(el: HTMLElement): string {
  return (el.innerText || el.textContent || "")
    .replace(/[\u2010-\u2015\u2212]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export const TemplateResumePreview = memo(
  forwardRef<TemplateResumePreviewHandle, TemplateResumePreviewProps>(
    function TemplateResumePreview(
      {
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
        highlightTerms,
        latestAppliedTerm,
        hideTemplateMeta = false,
        disableValidation = false,
        onToolbarStateChange,
      },
      ref
    ) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pagesWrapRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(560);
  const [pageInfo, setPageInfo] = useState<PageInfo>({
    pageCount: 1,
    cutsPx: [],
    contentHeightPx: A4_H,
    chrome: { rootBg: "#ffffff", paddingTopPx: 48 },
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
  const onDocChangeRef = useRef(onDocChange);
  onDocChangeRef.current = onDocChange;
  const onResumeChangeRef = useRef(onResumeChange);
  onResumeChangeRef.current = onResumeChange;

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
    onDocChangeRef.current?.(merged);
  }, [mappedDoc, resume, templateId, sectionOrder]);

  const doc = editable ? liveDoc : mappedDoc;
  const docRef = useRef(doc);
  docRef.current = doc;
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  const undoStackRef = useRef<ResumeDocument[]>([]);
  const redoStackRef = useRef<ResumeDocument[]>([]);
  const lastRangeRef = useRef<Range | null>(null);
  const lastEditableElRef = useRef<HTMLElement | null>(null);
  const lastSnapshotKeyRef = useRef<string>("");
  const onToolbarStateChangeRef = useRef(onToolbarStateChange);
  onToolbarStateChangeRef.current = onToolbarStateChange;

  const computeToolbarSnapshot = useCallback((): ResumePreviewToolbarSnapshot => {
    const baseFontPt = docRef.current?.metadata?.typography?.fontSize ?? 11;
    const baseLineHeight = docRef.current?.metadata?.typography?.lineHeight ?? 1.4;
    let bold = false;
    let italic = false;
    let underline = false;
    let strike = false;
    let code = false;
    let highlight = false;
    let textAlign: "left" | "center" | "right" | "justify" = "left";
    let listType: string | null = null;
    let blockType = "p";
    let fontSize = String(Math.round(baseFontPt * 1.333));

    if (typeof window !== "undefined" && typeof document !== "undefined") {
      try {
        const sel = window.getSelection();
        const wrapEl = pagesWrapRef.current;
        const anchor = sel?.anchorNode ?? null;
        const insideSheet = Boolean(anchor && wrapEl?.contains(anchor));
        if (insideSheet) {
          bold = document.queryCommandState("bold");
          italic = document.queryCommandState("italic");
          underline = document.queryCommandState("underline");
          strike = document.queryCommandState("strikeThrough");
          if (document.queryCommandState("justifyCenter")) textAlign = "center";
          else if (document.queryCommandState("justifyRight")) textAlign = "right";
          else if (document.queryCommandState("justifyFull")) textAlign = "justify";
          else textAlign = "left";

          const anchorEl =
            anchor instanceof HTMLElement ? anchor : anchor?.parentElement ?? null;
          if (anchorEl) {
            code = Boolean(anchorEl.closest("code"));
            const bg = window.getComputedStyle(anchorEl).backgroundColor;
            highlight = Boolean(
              bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent"
            );
            const olEl = anchorEl.closest("ol");
            const ulEl = anchorEl.closest("ul");
            if (olEl) {
              listType = olEl.style.listStyleType || "decimal";
              blockType = "ol";
            } else if (ulEl) {
              listType = ulEl.style.listStyleType || "disc";
              blockType = "ul";
            } else {
              const blk = anchorEl.closest("h1,h2,h3,h4,h5,h6,blockquote,pre");
              if (blk) {
                const tag = blk.tagName.toLowerCase();
                blockType = tag === "pre" ? "code_block" : tag;
              }
            }
            const px = parseFloat(window.getComputedStyle(anchorEl).fontSize);
            if (Number.isFinite(px) && px > 0) {
              fontSize = String(Math.round(px));
            }
          }
        }
      } catch {
        // Ignore queryCommandState exceptions on detached selections
      }
    }

    return {
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
      bold,
      italic,
      underline,
      strike,
      code,
      highlight,
      textAlign,
      listType,
      blockType,
      fontSize,
      lineHeight: Number(baseLineHeight.toFixed(2)),
    };
  }, []);

  const emitToolbarState = useCallback(() => {
    const next = computeToolbarSnapshot();
    const key = JSON.stringify(next);
    if (key === lastSnapshotKeyRef.current) return;
    lastSnapshotKeyRef.current = key;
    onToolbarStateChangeRef.current?.(next);
  }, [computeToolbarSnapshot]);

  const commitEditedDoc = useCallback(
    (cloned: ResumeDocument, options?: { skipHistory?: boolean }) => {
      if (!options?.skipHistory) {
        undoStackRef.current = [
          ...undoStackRef.current.slice(-49),
          structuredClone(docRef.current),
        ];
        redoStackRef.current = [];
      }
      docRef.current = cloned;
      setLiveDoc(cloned);
      onDocChangeRef.current?.(cloned);
      if (onResumeChangeRef.current) {
        const nextRecord = applyCVAurumDocumentToParsedResume(resumeRef.current, cloned);
        lastEmittedRecordRef.current = nextRecord;
        onResumeChangeRef.current(nextRecord);
      }
      emitToolbarState();
    },
    [emitToolbarState]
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
    const wrapEl = pagesWrapRef.current;
    if (!sel || !wrapEl || sel.rangeCount === 0) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const anchor = sel.anchorNode;
    const insideSheet = Boolean(anchor && wrapEl.contains(anchor));
    const anchorEl =
      anchor instanceof HTMLElement ? anchor : anchor?.parentElement ?? null;
    const editableEl = anchorEl?.closest(".rm-editable") as HTMLElement | null;
    const insideEditable = Boolean(editableEl);

    if (insideSheet && insideEditable && sel.rangeCount > 0) {
      try {
        lastRangeRef.current = sel.getRangeAt(0).cloneRange();
        lastEditableElRef.current = editableEl;
      } catch {
        // Ignore non-clonable ranges
      }
    }

    if (!insideSheet || !insideEditable) {
      setPopover((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      setFormatState(EMPTY_FORMAT);
      emitToolbarState();
      return;
    }

    emitToolbarState();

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

    const outerRect = wrapEl.getBoundingClientRect();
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
    if (!target || !pagesWrapRef.current?.contains(target)) return null;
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

  const ensureEditableSelection = useCallback(
    (options?: {
      requireRich?: boolean;
      requireNonCollapsed?: boolean;
      hintMessage?: string;
    }): HTMLElement | null => {
      const requireRich = options?.requireRich ?? true;
      const requireNonCollapsed = options?.requireNonCollapsed ?? false;
      if (typeof window === "undefined" || typeof document === "undefined") {
        return null;
      }
      const wrapEl = pagesWrapRef.current;
      if (!wrapEl) return null;

      const sel = window.getSelection();
      const currentAnchor = sel?.anchorNode ?? null;
      const currentAnchorEl =
        currentAnchor instanceof HTMLElement
          ? currentAnchor
          : currentAnchor?.parentElement ?? null;
      const currentEditable = currentAnchorEl?.closest(
        ".rm-editable"
      ) as HTMLElement | null;

      if (
        currentEditable &&
        wrapEl.contains(currentEditable) &&
        sel &&
        sel.rangeCount > 0
      ) {
        if (requireRich && !currentEditable.classList.contains("rm-rich")) {
          if (options?.hintMessage) toast.info(options.hintMessage);
          return null;
        }
        if (requireNonCollapsed && sel.isCollapsed) {
          if (options?.hintMessage) toast.info(options.hintMessage);
          return null;
        }
        lastEditableElRef.current = currentEditable;
        try {
          lastRangeRef.current = sel.getRangeAt(0).cloneRange();
        } catch {
          // ignore
        }
        return currentEditable;
      }

      const target = lastEditableElRef.current;
      const savedRange = lastRangeRef.current;
      if (
        !target ||
        !target.isConnected ||
        !wrapEl.contains(target) ||
        !savedRange ||
        !target.contains(savedRange.startContainer)
      ) {
        if (options?.hintMessage) toast.info(options.hintMessage);
        return null;
      }

      if (requireRich && !target.classList.contains("rm-rich")) {
        if (options?.hintMessage) toast.info(options.hintMessage);
        return null;
      }

      if (requireNonCollapsed && savedRange.collapsed) {
        if (options?.hintMessage) toast.info(options.hintMessage);
        return null;
      }

      if (document.activeElement !== target) {
        target.focus({ preventScroll: true });
      }

      if (sel) {
        try {
          sel.removeAllRanges();
          sel.addRange(savedRange);
        } catch {
          return null;
        }
      }

      return target;
    },
    []
  );

  const commitActiveEditable = useCallback(
    (target: HTMLElement | null) => {
      if (!target) return;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        try {
          lastRangeRef.current = sel.getRangeAt(0).cloneRange();
        } catch {
          // ignore
        }
      }
      target.dispatchEvent(new CustomEvent("rm-format-commit"));
      refreshSelectionToolbar();
    },
    [refreshSelectionToolbar]
  );

  const execDomCommand = useCallback(
    (
      command: string,
      value?: string,
      options?: {
        styleWithCSS?: boolean;
        requireRich?: boolean;
        requireNonCollapsed?: boolean;
        hintMessage?: string;
      }
    ) => {
      const target = ensureEditableSelection({
        requireRich: options?.requireRich ?? true,
        requireNonCollapsed: options?.requireNonCollapsed ?? false,
        hintMessage: options?.hintMessage,
      });
      if (!target) return null;
      if (options?.styleWithCSS) {
        try {
          document.execCommand("styleWithCSS", false, "true");
        } catch {
          // ignore
        }
      }
      document.execCommand(command, false, value);
      commitActiveEditable(target);
      return target;
    },
    [commitActiveEditable, ensureEditableSelection]
  );

  useImperativeHandle(
    ref,
    () => ({
      undo: () => {
        if (undoStackRef.current.length === 0) return;
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && pagesWrapRef.current?.contains(activeEl)) {
          activeEl.blur();
        }
        const prev = undoStackRef.current[undoStackRef.current.length - 1];
        undoStackRef.current = undoStackRef.current.slice(0, -1);
        redoStackRef.current = [
          ...redoStackRef.current.slice(-49),
          structuredClone(docRef.current),
        ];
        commitEditedDoc(prev, { skipHistory: true });
      },
      redo: () => {
        if (redoStackRef.current.length === 0) return;
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && pagesWrapRef.current?.contains(activeEl)) {
          activeEl.blur();
        }
        const next = redoStackRef.current[redoStackRef.current.length - 1];
        redoStackRef.current = redoStackRef.current.slice(0, -1);
        undoStackRef.current = [
          ...undoStackRef.current.slice(-49),
          structuredClone(docRef.current),
        ];
        commitEditedDoc(next, { skipHistory: true });
      },
      execMark: (mark: string) => {
        const selectHint = "Select text inside the resume preview first.";
        if (mark === "bold") {
          execDomCommand("bold", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "italic") {
          execDomCommand("italic", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "underline") {
          execDomCommand("underline", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "strikethrough") {
          execDomCommand("strikeThrough", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "superscript") {
          execDomCommand("superscript", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "subscript") {
          execDomCommand("subscript", undefined, {
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
        } else if (mark === "highlight") {
          const snap = computeToolbarSnapshot();
          execDomCommand(
            "hiliteColor",
            snap.highlight ? "transparent" : "#fef08a",
            {
              styleWithCSS: true,
              requireNonCollapsed: true,
              hintMessage: selectHint,
            }
          );
        } else if (mark === "code" || mark === "kbd") {
          const target = ensureEditableSelection({
            requireRich: true,
            requireNonCollapsed: true,
            hintMessage: selectHint,
          });
          if (!target) return;
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return;
          const range = sel.getRangeAt(0);
          const tag = mark === "kbd" ? "kbd" : "code";
          const parentTag = (
            range.commonAncestorContainer instanceof HTMLElement
              ? range.commonAncestorContainer
              : range.commonAncestorContainer.parentElement
          )?.closest(tag);
          if (parentTag && target.contains(parentTag)) {
            const text = document.createTextNode(parentTag.textContent || "");
            parentTag.replaceWith(text);
          } else {
            const selectedText = sel.toString() || tag;
            const el = document.createElement(tag);
            el.className =
              tag === "kbd"
                ? "rounded border border-slate-300 bg-slate-100 px-1 py-0.5 font-mono text-[0.85em]"
                : "rounded bg-slate-100 px-1 font-mono text-[0.9em]";
            el.textContent = selectedText;
            range.deleteContents();
            range.insertNode(el);
            range.selectNodeContents(el);
            sel.removeAllRanges();
            sel.addRange(range);
          }
          commitActiveEditable(target);
        }
      },
      setColor: (nodeType: string, color: string | null) => {
        const isBg = nodeType === "backgroundColor";
        const selectHint = "Select text inside the resume preview first.";
        if (!color) {
          execDomCommand(
            isBg ? "hiliteColor" : "foreColor",
            isBg ? "transparent" : "inherit",
            {
              styleWithCSS: true,
              requireNonCollapsed: true,
              hintMessage: selectHint,
            }
          );
          return;
        }
        execDomCommand(isBg ? "hiliteColor" : "foreColor", color, {
          styleWithCSS: true,
          requireNonCollapsed: true,
          hintMessage: selectHint,
        });
      },
      setAlign: (align: "left" | "center" | "right" | "justify") => {
        const map = {
          left: "justifyLeft",
          center: "justifyCenter",
          right: "justifyRight",
          justify: "justifyFull",
        } as const;
        execDomCommand(map[align], undefined, { styleWithCSS: true });
      },
      toggleList: (listStyleType: string, ordered?: boolean) => {
        const target = execDomCommand(
          ordered ? "insertOrderedList" : "insertUnorderedList"
        );
        if (!target) return;
        const sel = window.getSelection();
        const anchorEl =
          sel?.anchorNode instanceof HTMLElement
            ? sel.anchorNode
            : sel?.anchorNode?.parentElement ?? null;
        const listEl = anchorEl?.closest(ordered ? "ol" : "ul") as HTMLElement | null;
        if (listEl && target.contains(listEl)) {
          listEl.style.listStyleType = listStyleType;
          commitActiveEditable(target);
        }
      },
      toggleTodo: () => {
        execDomCommand(
          "insertHTML",
          '<div><span>☐ </span><span>To-do item</span></div>'
        );
      },
      toggleCollapse: () => {
        execDomCommand(
          "insertHTML",
          '<details open><summary><strong>Toggle section</strong></summary><p>Details</p></details>'
        );
      },
      insertBlock: (type: string) => {
        if (type === "ul" || type === "disc") {
          execDomCommand("insertUnorderedList");
        } else if (type === "ol" || type === "decimal") {
          execDomCommand("insertOrderedList");
        } else if (type === "list_todo" || type === "todo") {
          execDomCommand("insertHTML", "<div>☐ Task item</div>");
        } else if (type === "h1" || type === "h2" || type === "h3") {
          execDomCommand("formatBlock", `<${type}>`);
        } else if (type === "blockquote") {
          execDomCommand("formatBlock", "<blockquote>");
        } else if (type === "code_block") {
          execDomCommand("formatBlock", "<pre>");
        } else if (type === "callout") {
          execDomCommand(
            "insertHTML",
            '<blockquote style="background-color: #f8fafc; padding-left: 8px"><strong>Note:</strong> Highlight key point</blockquote>'
          );
        } else if (type === "date") {
          const today = new Date().toLocaleDateString("en-US", {
            month: "short",
            year: "numeric",
          });
          execDomCommand("insertText", today, { requireRich: false });
        } else if (type === "equation" || type === "inline_equation") {
          execDomCommand("insertText", "f(x) = ", { requireRich: false });
        } else if (type === "table") {
          execDomCommand(
            "insertHTML",
            '<table style="width: 100%; border-collapse: collapse"><tbody><tr><td style="border: 1px solid #cbd5e1; padding: 4px">Item</td><td style="border: 1px solid #cbd5e1; padding: 4px">Details</td></tr></tbody></table>'
          );
        } else if (type === "action_three_columns") {
          execDomCommand(
            "insertHTML",
            '<table style="width: 100%; border-collapse: collapse"><tbody><tr><td style="border: 1px solid #e2e8f0; padding: 4px">Col 1</td><td style="border: 1px solid #e2e8f0; padding: 4px">Col 2</td><td style="border: 1px solid #e2e8f0; padding: 4px">Col 3</td></tr></tbody></table>'
          );
        } else {
          execDomCommand("insertHTML", "<p>New paragraph</p>");
        }
      },
      turnInto: (type: string) => {
        if (type === "ul") {
          execDomCommand("insertUnorderedList");
        } else if (type === "ol") {
          execDomCommand("insertOrderedList");
        } else if (type === "list_todo" || type === "todo") {
          execDomCommand("insertHTML", "<div>☐ Task item</div>");
        } else if (["h1", "h2", "h3", "h4", "h5", "h6", "p", "blockquote"].includes(type)) {
          execDomCommand("formatBlock", `<${type}>`);
        } else if (type === "code_block") {
          execDomCommand("formatBlock", "<pre>");
        } else if (type === "toggle") {
          execDomCommand(
            "insertHTML",
            "<details open><summary>Toggle</summary><p>Content</p></details>"
          );
        }
      },
      stepFontSize: (delta: number) => {
        const target = ensureEditableSelection({
          requireRich: true,
          requireNonCollapsed: true,
          hintMessage: "Select text inside a rich section to resize it.",
        });
        if (!target) return;
        adjustSelectionFontSize(delta);
      },
      setFontSize: (sizePx: string) => {
        const numeric = parseFloat(sizePx);
        if (!Number.isFinite(numeric) || numeric <= 0) return;
        const clamped = Math.min(48, Math.max(8, numeric));
        const target = ensureEditableSelection({
          requireRich: true,
          requireNonCollapsed: true,
          hintMessage: "Select text inside a rich section to resize it.",
        });
        if (!target) return;
        applySelectionFontSize(`${clamped}px`);
      },
      setLineHeight: (val: number) => {
        if (!Number.isFinite(val)) return;
        const target = ensureEditableSelection({
          requireRich: true,
          requireNonCollapsed: false,
          hintMessage: "Select text or place cursor in a section first.",
        });
        if (!target) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const anchorEl =
          sel.anchorNode instanceof HTMLElement
            ? sel.anchorNode
            : sel.anchorNode?.parentElement ?? null;
        const block = anchorEl?.closest("p, li, div, blockquote") as HTMLElement | null;
        if (block && block !== target && target.contains(block)) {
          block.style.lineHeight = String(val);
        } else if (!range.collapsed) {
          const span = document.createElement("span");
          span.style.lineHeight = String(val);
          const frag = range.extractContents();
          span.appendChild(frag);
          range.insertNode(span);
          range.selectNodeContents(span);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          target.style.lineHeight = String(val);
        }
        commitActiveEditable(target);
      },
      indent: () => {
        execDomCommand("indent");
      },
      outdent: () => {
        execDomCommand("outdent");
      },
      insertLink: (url: string, text?: string) => {
        const safeUrl = url.trim();
        if (!safeUrl) return;
        const target = ensureEditableSelection({
          requireRich: true,
          requireNonCollapsed: false,
          hintMessage: "Select text or place cursor inside a section first.",
        });
        if (!target) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) {
          document.execCommand("createLink", false, safeUrl);
        } else {
          const label = (text || safeUrl).replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const href = safeUrl.replace(/"/g, "&quot;");
          document.execCommand(
            "insertHTML",
            false,
            `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`
          );
        }
        commitActiveEditable(target);
      },
      insertTable: (rows: number, cols: number) => {
        const rCount = Math.max(1, Math.min(8, rows));
        const cCount = Math.max(1, Math.min(8, cols));
        const rowHtml = `<tr>${Array.from(
          { length: cCount },
          () =>
            '<td style="border: 1px solid #cbd5e1; padding: 4px">Cell</td>'
        ).join("")}</tr>`;
        const tableHtml = `<table style="width: 100%; border-collapse: collapse"><tbody>${Array.from(
          { length: rCount },
          () => rowHtml
        ).join("")}</tbody></table>`;
        execDomCommand("insertHTML", tableHtml);
      },
      insertEmoji: (emoji: string) => {
        execDomCommand("insertText", emoji, { requireRich: false });
      },
      insertMedia: (nodeType: string, url: string, name?: string) => {
        const safeUrl = url.trim().replace(/"/g, "&quot;");
        const safeName = (name || "Attachment")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        if (!safeUrl) return;
        if (nodeType === "img") {
          execDomCommand(
            "insertHTML",
            `<img src="${safeUrl}" alt="${safeName}" style="width: 120px" />`
          );
        } else {
          execDomCommand(
            "insertHTML",
            `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeName}</a>`
          );
        }
      },
      insertHtml: (html: string) => {
        execDomCommand("insertHTML", html);
      },
      commentSelection: () => {
        execDomCommand("hiliteColor", "#fef08a", {
          styleWithCSS: true,
          requireNonCollapsed: true,
          hintMessage: "Select text inside the resume preview first.",
        });
      },
      getPreviewRootEl: () =>
        (sheetRef.current?.firstElementChild as HTMLElement | null) ??
        pagesWrapRef.current,
      getToolbarSnapshot: computeToolbarSnapshot,
    }),
    [
      adjustSelectionFontSize,
      adjustTypography,
      applySelectionFontSize,
      commitActiveEditable,
      commitEditedDoc,
      computeToolbarSnapshot,
      ensureEditableSelection,
      execDomCommand,
    ]
  );

  useEffect(() => {
    emitToolbarState();
  }, [doc, emitToolbarState]);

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

  const scale = Math.min(1, Math.max(0.25, (containerWidth - 8) / A4_W));
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  // Measure true A4 multi-page breaks using CVAurum's exact paginator (in unscaled A4 px)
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

      // Clear any prior page-min override before measuring natural content height
      sheet.style.removeProperty("--rm-page-min");

      if (!editable) {
        preparePrintTree(sheet);
      }

      const sheetRect = sheet.getBoundingClientRect();
      const actualScale = sheetRect.width > 0 ? sheetRect.width / A4_W : scaleRef.current || 1;
      const padding = findMainColumnPaddingPx(sheet);

      const rootCs = getComputedStyle(sheet);
      const rootBg =
        rootCs.backgroundImage && rootCs.backgroundImage !== "none"
          ? rootCs.backgroundImage
          : rootCs.backgroundColor && rootCs.backgroundColor !== "rgba(0, 0, 0, 0)"
            ? rootCs.backgroundColor
            : "#ffffff";

      let asideChrome: PageChrome["aside"];
      const asideEl = sheet.querySelector<HTMLElement>(".rm-col-aside");
      if (asideEl) {
        const asideRect = asideEl.getBoundingClientRect();
        const asideCs = getComputedStyle(asideEl);
        const asideBg =
          asideCs.backgroundImage && asideCs.backgroundImage !== "none"
            ? asideCs.backgroundImage
            : asideCs.backgroundColor;
        if (asideRect.width > 0 && asideBg && asideBg !== "rgba(0, 0, 0, 0)") {
          asideChrome = {
            leftPx: (asideRect.left - sheetRect.left) / actualScale,
            widthPx: asideRect.width / actualScale,
            background: asideBg,
          };
        }
      }

      let spineChrome: PageChrome["spine"];
      const beforeCs = getComputedStyle(sheet, "::before");
      const spineW = parseFloat(beforeCs.width);
      if (
        beforeCs.content &&
        beforeCs.content !== "none" &&
        Number.isFinite(spineW) &&
        spineW > 0
      ) {
        const spineBg =
          beforeCs.backgroundImage && beforeCs.backgroundImage !== "none"
            ? beforeCs.backgroundImage
            : beforeCs.backgroundColor;
        if (spineBg && spineBg !== "rgba(0, 0, 0, 0)") {
          spineChrome = {
            leftPx: parseFloat(beforeCs.left) || 0,
            widthPx: spineW,
            background: spineBg,
          };
        }
      }

      const chrome: PageChrome = {
        rootBg,
        paddingTopPx: padding.topPx,
        aside: asideChrome,
        spine: spineChrome,
      };

      const contentH = sheet.scrollHeight;
      const overflow = exceedsOnePage(contentH, A4_H, onePageMarginMm(doc.metadata));
      if (!overflow) {
        if (!cancelled) {
          const nextInfo: PageInfo = {
            pageCount: 1,
            cutsPx: [],
            contentHeightPx: Math.max(A4_H, contentH),
            chrome,
          };
          setPageInfo((prev) => (isSamePageInfo(prev, nextInfo) ? prev : nextInfo));
          onPageCountChange?.(1);
        }
        return;
      }

      try {
        const usable = computeUsablePageHeightPx(A4_H, padding);
        const firstUsable = computeFirstPageUsablePageHeightPx(A4_H, padding);
        const scaledBlocks = extractPageBlocks(sheet, usable * actualScale);
        const blocks = scaledBlocks.map((b) => ({
          ...b,
          topPx: b.topPx / actualScale,
          bottomPx: b.bottomPx / actualScale,
        }));
        const unscaledRectH = sheetRect.height / actualScale;
        const res = paginate({
          blocks,
          contentHeightPx: Math.max(unscaledRectH, contentH),
          usablePageHeightPx: usable,
          firstPageUsablePageHeightPx: firstUsable,
          maxPageHeightPx: A4_H,
        });
        const lastCut = res.cutsPx.length ? res.cutsPx[res.cutsPx.length - 1] : 0;
        const totalH = Math.max(A4_H * res.pageCount, lastCut + A4_H, contentH);
        if (res.cutsPx.length > 0) {
          sheet.style.setProperty("--rm-page-min", `${lastCut + A4_H}px`);
        }
        if (!cancelled) {
          const nextInfo: PageInfo = {
            pageCount: res.pageCount,
            cutsPx: res.cutsPx,
            contentHeightPx: totalH,
            chrome,
          };
          setPageInfo((prev) => (isSamePageInfo(prev, nextInfo) ? prev : nextInfo));
          onPageCountChange?.(res.pageCount);
        }
      } catch {
        const fallbackCount = Math.max(1, Math.ceil(contentH / (A4_H - 13 * MM_TO_PX)));
        const cuts = Array.from(
          { length: fallbackCount - 1 },
          (_, i) => (i + 1) * (A4_H - 26 * MM_TO_PX)
        );
        const lastCut = cuts.length ? cuts[cuts.length - 1] : 0;
        if (cuts.length > 0) {
          sheet.style.setProperty("--rm-page-min", `${lastCut + A4_H}px`);
        }
        if (!cancelled) {
          const nextInfo: PageInfo = {
            pageCount: fallbackCount,
            cutsPx: cuts,
            contentHeightPx: Math.max(A4_H * fallbackCount, contentH),
            chrome,
          };
          setPageInfo((prev) => (isSamePageInfo(prev, nextInfo) ? prev : nextInfo));
          onPageCountChange?.(fallbackCount);
        }
      }
    }

    const timer = window.setTimeout(measurePages, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [doc, editable, scale, onPageCountChange]);

  const lastScrolledAppliedRef = useRef<string | null>(null);

  // Highlight applied suggestion text inside visible preview pages without mutating DOM content
  useEffect(() => {
    const wrapEl = pagesWrapRef.current;
    if (!wrapEl) return;

    const clearHighlights = () => {
      wrapEl.querySelectorAll("[data-rm-applied]").forEach((el) => {
        el.removeAttribute("data-rm-applied");
      });
      if (typeof CSS !== "undefined" && "highlights" in CSS) {
        CSS.highlights.delete("rm-applied-suggestion");
      }
    };

    const normalizedTerms = Array.from(
      new Set((highlightTerms || []).map(normalizeAppliedTerm).filter((t) => t.length >= 2))
    ).sort((a, b) => b.length - a.length);

    if (normalizedTerms.length === 0) {
      clearHighlights();
      lastScrolledAppliedRef.current = null;
      return;
    }

    const latestNorm = latestAppliedTerm ? normalizeAppliedTerm(latestAppliedTerm) : "";
    let cancelled = false;
    let rafId = 0;

    const timerId = window.setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        if (cancelled || !pagesWrapRef.current) return;
        clearHighlights();

        const viewports = Array.from(
          pagesWrapRef.current.querySelectorAll<HTMLElement>("[data-rm-page-viewport]")
        );
        const scopes = viewports.length > 0 ? viewports : [pagesWrapRef.current];
        const highlightRanges: Range[] = [];
        let scrollTarget: HTMLElement | null = null;

        for (const scope of scopes) {
          const scopeRect = scope.getBoundingClientRect();
          const candidates = scope.querySelectorAll<HTMLElement>(
            ".rm-editable, li, .rm-chip, p"
          );

          candidates.forEach((el) => {
            if (el.closest(".no-print")) return;
            const r = el.getBoundingClientRect();
            if (r.height <= 0 || r.bottom < scopeRect.top + 2 || r.top > scopeRect.bottom - 2) {
              return;
            }

            const rawText = readBlockNormalizedText(el);
            if (!rawText) return;
            const lowerText = rawText.toLowerCase();

            let matchedAny = false;
            let matchedLatest = false;

            for (const term of normalizedTerms) {
              const lowerTerm = term.toLowerCase();
              const segments = term
                .split(/(?<=[.!?])\s+|\n+/)
                .map((seg) => seg.trim())
                .filter((seg) => seg.length >= 16);

              const isExactOrContained =
                lowerText.includes(lowerTerm) ||
                (rawText.length >= 20 &&
                  el.matches(".rm-editable, li") &&
                  lowerTerm.includes(lowerText)) ||
                (segments.length > 1 &&
                  el.matches(".rm-editable, li") &&
                  segments.some((seg) => lowerText.includes(seg.toLowerCase())));

              if (!isExactOrContained) continue;
              matchedAny = true;
              if (latestNorm && lowerTerm === latestNorm.toLowerCase()) {
                matchedLatest = true;
              }

              // Try to build exact text-node Range(s) for CSS Custom Highlight API
              if (typeof CSS !== "undefined" && "highlights" in CSS) {
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                let foundNodeMatch = false;
                let node: Node | null;
                while ((node = walker.nextNode())) {
                  const nodeVal = (node.nodeValue || "").replace(/[\u2010-\u2015\u2212]+/g, "-");
                  const nodeLower = nodeVal.toLowerCase();
                  const idx = nodeLower.indexOf(lowerTerm);
                  if (idx !== -1) {
                    const range = document.createRange();
                    range.setStart(node, idx);
                    range.setEnd(node, Math.min(nodeVal.length, idx + term.length));
                    highlightRanges.push(range);
                    foundNodeMatch = true;
                  } else if (segments.length > 0) {
                    for (const seg of segments) {
                      const sIdx = nodeLower.indexOf(seg.toLowerCase());
                      if (sIdx !== -1) {
                        const range = document.createRange();
                        range.setStart(node, sIdx);
                        range.setEnd(node, Math.min(nodeVal.length, sIdx + seg.length));
                        highlightRanges.push(range);
                        foundNodeMatch = true;
                      }
                    }
                  }
                }
                if (!foundNodeMatch && (lowerText.includes(lowerTerm) || segments.some((s) => lowerText.includes(s.toLowerCase())))) {
                  const range = document.createRange();
                  range.selectNodeContents(el);
                  highlightRanges.push(range);
                }
              }
            }

            if (matchedAny) {
              el.setAttribute("data-rm-applied", "true");
              if (matchedLatest && !scrollTarget) {
                scrollTarget = el;
              }
            }
          });
        }

        if (
          typeof CSS !== "undefined" &&
          "highlights" in CSS &&
          typeof Highlight !== "undefined" &&
          highlightRanges.length > 0
        ) {
          CSS.highlights.set("rm-applied-suggestion", new Highlight(...highlightRanges));
        }

        if (scrollTarget && latestNorm && lastScrolledAppliedRef.current !== latestNorm) {
          lastScrolledAppliedRef.current = latestNorm;
          (scrollTarget as HTMLElement).scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
    };
  }, [doc, highlightTerms, latestAppliedTerm, pageInfo, scale]);

  const totalHeightPx = Math.max(A4_H, pageInfo.contentHeightPx);
  const tpl = getTemplate(templateId);
  const currentLineHeight = doc.metadata.typography.lineHeight;
  const isMultiPage = pageInfo.pageCount > 1 && pageInfo.cutsPx.length > 0;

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
      {!editable && !hideTemplateMeta && (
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

      {/* Scaled A4 Sheet(s) + Floating Selection Bar */}
      <div
        ref={pagesWrapRef}
        className="relative flex w-full flex-col items-center gap-5"
        style={{ direction: "ltr" }}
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

        {!isMultiPage ? (
          <div
            className="relative rounded-lg border border-white/15 bg-white shadow-[0_12px_40px_rgba(0,0,0,0.55)]"
            style={{
              width: Math.round(A4_W * scale),
              height: Math.round(totalHeightPx * scale),
            }}
          >
            <div className="h-full w-full overflow-hidden rounded-lg">
              <div
                data-rm-page-viewport={0}
                style={{
                  width: A4_W,
                  minHeight: totalHeightPx,
                  transform: `scale(${scale})`,
                  transformOrigin: "top left",
                }}
              >
                <div ref={sheetRef} style={{ width: A4_W, minHeight: A4_H }}>
                  <ValidationDisabledContext.Provider value={disableValidation}>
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
                  </ValidationDisabledContext.Provider>
                </div>
              </div>
            </div>
          </div>
        ) : (
          Array.from({ length: pageInfo.pageCount }, (_, pageIdx) => {
            const bandStart = pageIdx === 0 ? 0 : pageInfo.cutsPx[pageIdx - 1];
            const bandEnd =
              pageIdx < pageInfo.cutsPx.length
                ? pageInfo.cutsPx[pageIdx]
                : pageInfo.contentHeightPx;
            const clipTop = pageIdx === 0 ? 0 : pageInfo.chrome.paddingTopPx;
            const clipHeight = Math.max(0, Math.min(A4_H - clipTop, bandEnd - bandStart));
            const lastCut = pageInfo.cutsPx[pageInfo.cutsPx.length - 1];

            return (
              <div key={pageIdx} className="flex flex-col items-center gap-1.5">
                <div
                  className="flex w-full items-center justify-between px-1 font-mono text-[10px] font-semibold tracking-wider text-slate-400/80 uppercase"
                  style={{ width: Math.round(A4_W * scale) }}
                >
                  <span>
                    Page {pageIdx + 1} of {pageInfo.pageCount}
                  </span>
                  <span className="text-slate-500">A4</span>
                </div>
                <div
                  data-rm-page-idx={pageIdx}
                  className="relative overflow-hidden rounded-lg border border-white/15 shadow-[0_12px_40px_rgba(0,0,0,0.55)]"
                  style={{
                    width: Math.round(A4_W * scale),
                    height: Math.round(A4_H * scale),
                    background: pageInfo.chrome.rootBg,
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      width: A4_W,
                      height: A4_H,
                      transform: `scale(${scale})`,
                      transformOrigin: "top left",
                      background: pageInfo.chrome.rootBg,
                    }}
                  >
                    {pageInfo.chrome.aside && (
                      <div
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          top: 0,
                          bottom: 0,
                          left: pageInfo.chrome.aside.leftPx,
                          width: pageInfo.chrome.aside.widthPx,
                          background: pageInfo.chrome.aside.background,
                          pointerEvents: "none",
                        }}
                      />
                    )}
                    {pageInfo.chrome.spine && (
                      <div
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          top: 0,
                          bottom: 0,
                          left: pageInfo.chrome.spine.leftPx,
                          width: pageInfo.chrome.spine.widthPx,
                          background: pageInfo.chrome.spine.background,
                          pointerEvents: "none",
                        }}
                      />
                    )}
                    <div
                      data-rm-page-viewport={pageIdx}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: clipTop,
                        height: clipHeight,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        ref={pageIdx === 0 ? sheetRef : undefined}
                        style={
                          {
                            width: A4_W,
                            minHeight: A4_H,
                            marginTop: -bandStart,
                            "--rm-page-min": `${lastCut + A4_H}px`,
                          } as React.CSSProperties
                        }
                      >
                        <ValidationDisabledContext.Provider value={disableValidation}>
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
                        </ValidationDisabledContext.Provider>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
    );
  })
);
