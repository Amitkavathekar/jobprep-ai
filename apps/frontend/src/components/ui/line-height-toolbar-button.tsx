'use client';

import * as React from 'react';

import { LineHeightPlugin } from '@platejs/basic-styles/react';
import { WrapText } from 'lucide-react';
import { useEditorRef, useSelectionFragmentProp } from 'platejs/react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function LineHeightToolbarButton(
  props: React.ComponentProps<typeof DropdownMenu>
) {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();
  const { defaultNodeValue, validNodeValues: values = [] } =
    editor.getInjectProps(LineHeightPlugin);

  const editorValue = useSelectionFragmentProp({
    defaultValue: defaultNodeValue,
    getProp: (node) => node.lineHeight,
  });
  const value = bridge ? bridge.state.lineHeight : editorValue;

  const [open, setOpen] = React.useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false} {...props}>
      <DropdownMenuTrigger
        render={
          <ToolbarButton
            pressed={open}
            tooltip="Line height"
            isDropdown
            onMouseDown={(e) => e.preventDefault()}
          >
            <WrapText />
          </ToolbarButton>
        }
      />

      <DropdownMenuContent className="min-w-0" align="start">
        <DropdownMenuRadioGroup
          value={String(value)}
          onValueChange={(newValue) => {
            if (bridge) {
              bridge.actions.setLineHeight(Number(newValue));
              setOpen(false);
              return;
            }
            editor
              .getTransforms(LineHeightPlugin)
              .lineHeight.setNodes(Number(newValue));
            editor.tf.focus();
            setOpen(false);
          }}
        >
          {values.map((val) => (
            <DropdownMenuRadioItem
              key={val}
              className="min-w-[140px] pl-2"
              value={String(val)}
            >
              {val}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
