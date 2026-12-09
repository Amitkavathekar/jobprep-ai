'use client';

import * as React from 'react';

import { useIndentButton, useOutdentButton } from '@platejs/indent/react';
import { IndentIcon, OutdentIcon } from 'lucide-react';

import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function IndentToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const bridge = useResumeToolbarBridge();
  const { props: buttonProps } = useIndentButton();

  return (
    <ToolbarButton
      {...props}
      {...(bridge
        ? {
            onClick: () => bridge.actions.indent(),
            onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) =>
              e.preventDefault(),
          }
        : buttonProps)}
      tooltip="Indent"
    >
      <IndentIcon />
    </ToolbarButton>
  );
}

export function OutdentToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const bridge = useResumeToolbarBridge();
  const { props: buttonProps } = useOutdentButton();

  return (
    <ToolbarButton
      {...props}
      {...(bridge
        ? {
            onClick: () => bridge.actions.outdent(),
            onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) =>
              e.preventDefault(),
          }
        : buttonProps)}
      tooltip="Outdent"
    >
      <OutdentIcon />
    </ToolbarButton>
  );
}
