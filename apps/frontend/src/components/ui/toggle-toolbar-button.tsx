'use client';

import * as React from 'react';

import {
  useToggleToolbarButton,
  useToggleToolbarButtonState,
} from '@platejs/toggle/react';
import { ListCollapseIcon } from 'lucide-react';

import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function ToggleToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const bridge = useResumeToolbarBridge();
  const state = useToggleToolbarButtonState();
  const { props: buttonProps } = useToggleToolbarButton(state);

  return (
    <ToolbarButton
      {...props}
      {...(bridge
        ? {
            onClick: () => bridge.actions.toggleCollapse(),
            onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) =>
              e.preventDefault(),
          }
        : buttonProps)}
      tooltip="Toggle"
    >
      <ListCollapseIcon />
    </ToolbarButton>
  );
}
