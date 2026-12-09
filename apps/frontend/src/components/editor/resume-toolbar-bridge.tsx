'use client';

import * as React from 'react';

export type PreviewEditorMode = 'editing' | 'viewing' | 'suggestion';

export interface ResumeToolbarState {
  canUndo: boolean;
  canRedo: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  highlight: boolean;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  listType: string | null;
  blockType: string;
  fontSize: string;
  lineHeight: number;
  mode: PreviewEditorMode;
}

export interface ResumeToolbarActions {
  undo: () => void;
  redo: () => void;
  aiCommand: () => void;
  exportFile: (format: 'pdf' | 'html' | 'md' | 'image') => void | Promise<void>;
  importFile: (type: 'html' | 'markdown' | 'docx', payload: string | ArrayBuffer) => void | Promise<void>;
  insertBlock: (type: string) => void;
  turnInto: (type: string) => void;
  setFontSize: (sizePx: string) => void;
  stepFontSize: (delta: number) => void;
  toggleMark: (mark: string) => void;
  setColor: (nodeType: string, color: string | null) => void;
  setAlign: (align: 'left' | 'center' | 'right' | 'justify') => void;
  toggleList: (listStyleType: string, ordered?: boolean) => void;
  toggleTodo: () => void;
  toggleCollapse: () => void;
  insertLink: (url: string, text?: string) => void;
  insertTable: (rows: number, cols: number) => void;
  insertEmoji: (emoji: string) => void;
  insertMedia: (nodeType: string, url: string, name?: string) => void;
  setLineHeight: (val: number) => void;
  indent: () => void;
  outdent: () => void;
  comment: () => void;
  setMode: (mode: PreviewEditorMode) => void;
}

export interface ResumeToolbarBridge {
  state: ResumeToolbarState;
  actions: ResumeToolbarActions;
}

const ResumeToolbarBridgeContext =
  React.createContext<ResumeToolbarBridge | null>(null);

export function ResumeToolbarBridgeProvider({
  value,
  children,
}: {
  value: ResumeToolbarBridge;
  children: React.ReactNode;
}) {
  return (
    <ResumeToolbarBridgeContext.Provider value={value}>
      {children}
    </ResumeToolbarBridgeContext.Provider>
  );
}

export function useResumeToolbarBridge(): ResumeToolbarBridge | null {
  return React.useContext(ResumeToolbarBridgeContext);
}
