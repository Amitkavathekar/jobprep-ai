'use client';

import * as React from 'react';

import { KEYS } from 'platejs';
import { Plate, usePlateEditor } from 'platejs/react';
import { toast } from 'sonner';

import { EditorKit } from '@/components/editor/editor-kit';
import {
  type PreviewEditorMode,
  type ResumeToolbarBridge,
  ResumeToolbarBridgeProvider,
} from '@/components/editor/resume-toolbar-bridge';
import { FixedToolbar } from '@/components/ui/fixed-toolbar';
import { FixedToolbarButtons } from '@/components/ui/fixed-toolbar-buttons';
import type {
  ResumePreviewToolbarSnapshot,
  TemplateResumePreviewHandle,
} from '@/features/resume-templates/components/TemplateResumePreview';

export interface ResumeSectionLike {
  title: string;
  isHeader?: boolean;
  content: string;
}

const LIGHT_THEME_VARS: React.CSSProperties = {
  '--background': 'oklch(1 0 0)',
  '--foreground': 'oklch(0.145 0 0)',
  '--card': 'oklch(1 0 0)',
  '--card-foreground': 'oklch(0.145 0 0)',
  '--popover': 'oklch(1 0 0)',
  '--popover-foreground': 'oklch(0.145 0 0)',
  '--primary': 'oklch(0.205 0 0)',
  '--primary-foreground': 'oklch(0.985 0 0)',
  '--secondary': 'oklch(0.97 0 0)',
  '--secondary-foreground': 'oklch(0.205 0 0)',
  '--muted': 'oklch(0.97 0 0)',
  '--muted-foreground': 'oklch(0.556 0 0)',
  '--accent': 'oklch(0.97 0 0)',
  '--accent-foreground': 'oklch(0.205 0 0)',
  '--border': 'oklch(0.922 0 0)',
  '--input': 'oklch(0.922 0 0)',
  '--ring': 'oklch(0.708 0 0)',
  '--brand': 'oklch(0.623 0.214 259.815)',
  '--highlight': 'oklch(0.852 0.199 91.936)',
} as React.CSSProperties;

function triggerTextDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface ResumePlateToolbarHeaderProps {
  previewRef: React.RefObject<TemplateResumePreviewHandle | null>;
  snapshot: ResumePreviewToolbarSnapshot | null;
  mode: PreviewEditorMode;
  sections: ResumeSectionLike[];
  onModeChange: (mode: PreviewEditorMode) => void;
  onExportPdf?: () => void | Promise<void>;
  onAiCommand?: () => void;
}

export function ResumePlateToolbarHeader({
  previewRef,
  snapshot,
  mode,
  sections,
  onModeChange,
  onExportPdf,
  onAiCommand,
}: ResumePlateToolbarHeaderProps) {
  const editor = usePlateEditor({
    plugins: EditorKit,
    value: [{ type: KEYS.p, children: [{ text: '' }] }],
  });

  const sectionsRef = React.useRef(sections);
  sectionsRef.current = sections;
  const onExportPdfRef = React.useRef(onExportPdf);
  onExportPdfRef.current = onExportPdf;
  const onAiCommandRef = React.useRef(onAiCommand);
  onAiCommandRef.current = onAiCommand;
  const onModeChangeRef = React.useRef(onModeChange);
  onModeChangeRef.current = onModeChange;

  const bridgeValue = React.useMemo<ResumeToolbarBridge>(
    () => ({
      state: {
        canUndo: snapshot?.canUndo ?? false,
        canRedo: snapshot?.canRedo ?? false,
        bold: snapshot?.bold ?? false,
        italic: snapshot?.italic ?? false,
        underline: snapshot?.underline ?? false,
        strike: snapshot?.strike ?? false,
        code: snapshot?.code ?? false,
        highlight: snapshot?.highlight ?? false,
        textAlign: snapshot?.textAlign ?? 'left',
        listType: snapshot?.listType ?? null,
        blockType: snapshot?.blockType ?? KEYS.p,
        fontSize: snapshot?.fontSize ?? '16',
        lineHeight: snapshot?.lineHeight ?? 1.5,
        mode,
      },
      actions: {
        undo: () => previewRef.current?.undo(),
        redo: () => previewRef.current?.redo(),
        aiCommand: () => onAiCommandRef.current?.(),
        exportFile: async (format) => {
          if (format === 'pdf') {
            if (onExportPdfRef.current) {
              await onExportPdfRef.current();
            }
            return;
          }
          if (format === 'md') {
            const md = sectionsRef.current
              .map((sec) =>
                sec.isHeader
                  ? `# ${sec.title}\n\n${sec.content}`
                  : `## ${sec.title}\n\n${sec.content}`
              )
              .join('\n\n');
            triggerTextDownload(md, 'resume.md', 'text/markdown;charset=utf-8');
            toast.success('Resume exported as Markdown.');
            return;
          }
          const rootEl = previewRef.current?.getPreviewRootEl();
          if (!rootEl) return;
          if (format === 'html') {
            const htmlDoc = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>Resume</title></head><body>${rootEl.outerHTML}</body></html>`;
            triggerTextDownload(
              htmlDoc,
              'resume.html',
              'text/html;charset=utf-8'
            );
            toast.success('Resume exported as HTML.');
            return;
          }
          if (format === 'image') {
            const { default: html2canvas } = await import('html2canvas-pro');
            const canvas = await html2canvas(rootEl, {
              backgroundColor: '#ffffff',
              useCORS: true,
            });
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = 'resume.png';
            document.body.appendChild(link);
            link.click();
            link.remove();
            toast.success('Resume exported as PNG.');
          }
        },
        importFile: async (type, payload) => {
          if (type === 'html' && typeof payload === 'string') {
            previewRef.current?.insertHtml(payload);
            toast.success('Imported HTML into active resume section.');
            return;
          }
          if (type === 'markdown' && typeof payload === 'string') {
            const escaped = payload
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/\r?\n/g, '<br />');
            previewRef.current?.insertHtml(escaped);
            toast.success('Imported Markdown into active resume section.');
            return;
          }
          if (type === 'docx' && payload instanceof ArrayBuffer) {
            const { importDocx } = await import('@platejs/docx-io');
            const result = await importDocx(editor, payload);
            const plain = (result.nodes || [])
              .map((n: any) =>
                Array.isArray(n?.children)
                  ? n.children.map((c: any) => c?.text || '').join('')
                  : ''
              )
              .filter(Boolean)
              .join('<br />');
            if (plain) {
              previewRef.current?.insertHtml(plain);
              toast.success('Imported Word content into active resume section.');
            }
          }
        },
        insertBlock: (type) => previewRef.current?.insertBlock(type),
        turnInto: (type) => previewRef.current?.turnInto(type),
        setFontSize: (sizePx) => previewRef.current?.setFontSize(sizePx),
        stepFontSize: (delta) => previewRef.current?.stepFontSize(delta),
        toggleMark: (mark) => previewRef.current?.execMark(mark),
        setColor: (nodeType, color) =>
          previewRef.current?.setColor(nodeType, color),
        setAlign: (align) => previewRef.current?.setAlign(align),
        toggleList: (listStyleType, ordered) =>
          previewRef.current?.toggleList(listStyleType, ordered),
        toggleTodo: () => previewRef.current?.toggleTodo(),
        toggleCollapse: () => previewRef.current?.toggleCollapse(),
        insertLink: (url, text) => previewRef.current?.insertLink(url, text),
        insertTable: (rows, cols) =>
          previewRef.current?.insertTable(rows, cols),
        insertEmoji: (emoji) => previewRef.current?.insertEmoji(emoji),
        insertMedia: (nodeType, url, name) =>
          previewRef.current?.insertMedia(nodeType, url, name),
        setLineHeight: (val) => previewRef.current?.setLineHeight(val),
        indent: () => previewRef.current?.indent(),
        outdent: () => previewRef.current?.outdent(),
        comment: () => {
          previewRef.current?.commentSelection();
          toast.info('Highlighted selected text in resume preview.');
        },
        setMode: (nextMode) => onModeChangeRef.current(nextMode),
      },
    }),
    [editor, mode, previewRef, snapshot]
  );

  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);

  const handleToolbarWheel = React.useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
        el.scrollLeft += e.deltaY;
      }
    },
    []
  );

  return (
    <div
      style={LIGHT_THEME_VARS}
      className="w-full shrink-0 border-b border-white/[0.08] bg-white/[0.03] px-3 py-1 sm:px-4"
    >
      <div
        ref={scrollContainerRef}
        onWheel={handleToolbarWheel}
        className="custom-scrollbar w-full overflow-x-auto overflow-y-hidden rounded-lg border border-neutral-200 bg-white text-neutral-900 shadow-sm"
      >
        <ResumeToolbarBridgeProvider value={bridgeValue}>
          <Plate editor={editor}>
            <FixedToolbar className="static w-max min-w-full justify-start overflow-visible rounded-lg border-b-0 bg-white px-1 py-0.5">
              <FixedToolbarButtons />
            </FixedToolbar>
          </Plate>
        </ResumeToolbarBridgeProvider>
      </div>
    </div>
  );
}
