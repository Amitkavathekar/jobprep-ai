'use client';

import * as React from 'react';

import { KEYS } from 'platejs';
import { useMarkToolbarButton, useMarkToolbarButtonState } from 'platejs/react';

import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function MarkToolbarButton({
  clear,
  nodeType,
  ...props
}: React.ComponentProps<typeof ToolbarButton> & {
  nodeType: string;
  clear?: string[] | string;
}) {
  const bridge = useResumeToolbarBridge();
  const state = useMarkToolbarButtonState({ clear, nodeType });
  const { props: buttonProps } = useMarkToolbarButton(state);

  if (bridge) {
    const active =
      (nodeType === KEYS.bold && bridge.state.bold) ||
      (nodeType === KEYS.italic && bridge.state.italic) ||
      (nodeType === KEYS.underline && bridge.state.underline) ||
      (nodeType === KEYS.strikethrough && bridge.state.strike) ||
      (nodeType === KEYS.code && bridge.state.code) ||
      (nodeType === KEYS.highlight && bridge.state.highlight);

    return (
      <ToolbarButton
        {...props}
        pressed={active}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => bridge.actions.toggleMark(nodeType)}
      />
    );
  }

  return <ToolbarButton {...props} {...buttonProps} />;
}
