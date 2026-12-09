'use client';

import * as React from 'react';

import { MessageSquareTextIcon } from 'lucide-react';
import { useEditorRef } from 'platejs/react';

import { commentPlugin } from '@/components/editor/plugins/comment-kit';
import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function CommentToolbarButton() {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();

  return (
    <ToolbarButton
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (bridge) {
          bridge.actions.comment();
          return;
        }
        editor.getTransforms(commentPlugin).comment.setDraft();
      }}
      data-plate-prevent-overlay
      tooltip="Comment"
    >
      <MessageSquareTextIcon />
    </ToolbarButton>
  );
}
