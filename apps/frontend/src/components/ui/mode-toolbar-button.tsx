'use client';

import * as React from 'react';

import { SuggestionPlugin } from '@platejs/suggestion/react';
import { EyeIcon, PencilLineIcon, PenIcon } from 'lucide-react';
import {
  useEditorReadOnly,
  useEditorRef,
  usePluginOption,
} from 'platejs/react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  type PreviewEditorMode,
  useResumeToolbarBridge,
} from '@/components/editor/resume-toolbar-bridge';

import { ToolbarButton } from './toolbar';

export function ModeToolbarButton(
  props: React.ComponentProps<typeof DropdownMenu>
) {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();
  const readOnly = useEditorReadOnly();
  const [open, setOpen] = React.useState(false);

  const isSuggesting = usePluginOption(SuggestionPlugin, 'isSuggesting');

  let value: PreviewEditorMode = 'editing';

  if (bridge) {
    value = bridge.state.mode;
  } else {
    if (readOnly) value = 'viewing';
    if (isSuggesting) value = 'suggestion';
  }

  const item: Record<string, { icon: React.ReactNode; label: string }> = {
    editing: {
      icon: <PenIcon />,
      label: 'Editing',
    },
    suggestion: {
      icon: <PencilLineIcon />,
      label: 'Suggestion',
    },
    viewing: {
      icon: <EyeIcon />,
      label: 'Viewing',
    },
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false} {...props}>
      <DropdownMenuTrigger
        render={
          <ToolbarButton pressed={open} tooltip="Editing mode" isDropdown>
            {item[value].icon}
            <span className="hidden lg:inline">{item[value].label}</span>
          </ToolbarButton>
        }
      />

      <DropdownMenuContent align="start" className="min-w-[180px]">
        <DropdownMenuRadioGroup
          onValueChange={(newValue) => {
            if (bridge) {
              bridge.actions.setMode(newValue as PreviewEditorMode);
              setOpen(false);
              return;
            }
            if (newValue === 'viewing') {
              editor.store.setReadOnly(true);
              setOpen(false);
              return;
            }
            editor.store.setReadOnly(false);

            if (newValue === 'suggestion') {
              editor.setOption(SuggestionPlugin, 'isSuggesting', true);
              setOpen(false);
              return;
            }
            editor.setOption(SuggestionPlugin, 'isSuggesting', false);

            if (newValue === 'editing') {
              editor.tf.focus();
            }
            setOpen(false);
          }}
          value={value}
        >
          <DropdownMenuRadioItem
            className="pl-2 *:[svg]:text-muted-foreground"
            value="editing"
          >
            {item.editing.icon}
            {item.editing.label}
          </DropdownMenuRadioItem>

          <DropdownMenuRadioItem
            className="pl-2 *:[svg]:text-muted-foreground"
            value="viewing"
          >
            {item.viewing.icon}
            {item.viewing.label}
          </DropdownMenuRadioItem>

          <DropdownMenuRadioItem
            className="pl-2 *:[svg]:text-muted-foreground"
            value="suggestion"
          >
            {item.suggestion.icon}
            {item.suggestion.label}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
