'use client';

import * as React from 'react';

import { Redo2Icon, Undo2Icon } from 'lucide-react';
import { useEditorRef, useEditorSelector } from 'platejs/react';

import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function RedoToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const editor = useEditorRef();
  const bridge = useResumeToolbarBridge();
  const editorDisabled = useEditorSelector(
    (editor) => editor.history.redos.length === 0,
    []
  );
  const disabled = bridge ? !bridge.state.canRedo : editorDisabled;

  return (
    <ToolbarButton
      {...props}
      disabled={disabled}
      onClick={() => (bridge ? bridge.actions.redo() : editor.redo())}
      onMouseDown={(e) => e.preventDefault()}
      tooltip="Redo"
    >
      <Redo2Icon />
    </ToolbarButton>
  );
}

export function UndoToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const editor = useEditorRef();
  const bridge = useResumeToolbarBridge();
  const editorDisabled = useEditorSelector(
    (editor) => editor.history.undos.length === 0,
    []
  );
  const disabled = bridge ? !bridge.state.canUndo : editorDisabled;

  return (
    <ToolbarButton
      {...props}
      disabled={disabled}
      onClick={() => (bridge ? bridge.actions.undo() : editor.undo())}
      onMouseDown={(e) => e.preventDefault()}
      tooltip="Undo"
    >
      <Undo2Icon />
    </ToolbarButton>
  );
}
