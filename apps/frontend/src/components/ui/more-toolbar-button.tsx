'use client';

import * as React from 'react';

import {
  KeyboardIcon,
  MoreHorizontalIcon,
  SubscriptIcon,
  SuperscriptIcon,
} from 'lucide-react';
import { KEYS } from 'platejs';
import { useEditorRef } from 'platejs/react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function MoreToolbarButton(
  props: React.ComponentProps<typeof DropdownMenu>
) {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();
  const [open, setOpen] = React.useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false} {...props}>
      <DropdownMenuTrigger
        render={
          <ToolbarButton
            pressed={open}
            tooltip="More"
            onMouseDown={(e) => e.preventDefault()}
          >
            <MoreHorizontalIcon />
          </ToolbarButton>
        }
      />

      <DropdownMenuContent
        className="ignore-click-outside/toolbar flex max-h-[500px] min-w-[180px] flex-col overflow-y-auto"
        align="start"
      >
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() => {
              if (bridge) {
                bridge.actions.toggleMark(KEYS.kbd);
                return;
              }
              editor.tf.toggleMark(KEYS.kbd);
              editor.tf.collapse({ edge: 'end' });
              editor.tf.focus();
            }}
          >
            <KeyboardIcon />
            Keyboard input
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => {
              if (bridge) {
                bridge.actions.toggleMark(KEYS.sup);
                return;
              }
              editor.tf.toggleMark(KEYS.sup, {
                remove: KEYS.sub,
              });
              editor.tf.focus();
            }}
          >
            <SuperscriptIcon />
            Superscript
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              if (bridge) {
                bridge.actions.toggleMark(KEYS.sub);
                return;
              }
              editor.tf.toggleMark(KEYS.sub, {
                remove: KEYS.sup,
              });
              editor.tf.focus();
            }}
          >
            <SubscriptIcon />
            Subscript
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
