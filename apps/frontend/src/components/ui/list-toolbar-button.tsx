'use client';

import * as React from 'react';

import { ListStyleType, someList, toggleList } from '@platejs/list';
import {
  useIndentTodoToolBarButton,
  useIndentTodoToolBarButtonState,
} from '@platejs/list/react';
import { List, ListOrdered, ListTodoIcon } from 'lucide-react';
import { useEditorRef, useEditorSelector } from 'platejs/react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';

import {
  ToolbarButton,
  ToolbarSplitButton,
  ToolbarSplitButtonPrimary,
  ToolbarSplitButtonSecondary,
} from './toolbar';

export function BulletedListToolbarButton() {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();
  const [open, setOpen] = React.useState(false);

  const editorPressed = useEditorSelector(
    (editor) =>
      someList(editor, [
        ListStyleType.Disc,
        ListStyleType.Circle,
        ListStyleType.Square,
      ]),
    []
  );
  const pressed = bridge
    ? bridge.state.listType === ListStyleType.Disc ||
      bridge.state.listType === ListStyleType.Circle ||
      bridge.state.listType === ListStyleType.Square
    : editorPressed;

  const applyBullet = (listStyleType: string) => {
    if (bridge) {
      bridge.actions.toggleList(listStyleType, false);
      return;
    }
    toggleList(editor, { listStyleType });
  };

  return (
    <ToolbarSplitButton
      pressed={open}
      tooltip="Bulleted list"
      onMouseDown={(e) => e.preventDefault()}
    >
      <ToolbarSplitButtonPrimary
        className="data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
        onClick={() => applyBullet(ListStyleType.Disc)}
        data-state={pressed ? 'on' : 'off'}
      >
        <List className="size-4" />
      </ToolbarSplitButtonPrimary>

      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger
          nativeButton={false}
          render={<ToolbarSplitButtonSecondary />}
        />

        <DropdownMenuContent align="start" alignOffset={-32}>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => applyBullet(ListStyleType.Disc)}>
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-full border border-current bg-current" />
                Default
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => applyBullet(ListStyleType.Circle)}>
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-full border border-current" />
                Circle
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => applyBullet(ListStyleType.Square)}>
              <div className="flex items-center gap-2">
                <div className="size-2 border border-current bg-current" />
                Square
              </div>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarSplitButton>
  );
}

export function NumberedListToolbarButton() {
  const bridge = useResumeToolbarBridge();
  const editor = useEditorRef();
  const [open, setOpen] = React.useState(false);

  const editorPressed = useEditorSelector(
    (editor) =>
      someList(editor, [
        ListStyleType.Decimal,
        ListStyleType.LowerAlpha,
        ListStyleType.UpperAlpha,
        ListStyleType.LowerRoman,
        ListStyleType.UpperRoman,
      ]),
    []
  );
  const pressed = bridge
    ? bridge.state.listType === ListStyleType.Decimal ||
      bridge.state.listType === ListStyleType.LowerAlpha ||
      bridge.state.listType === ListStyleType.UpperAlpha ||
      bridge.state.listType === ListStyleType.LowerRoman ||
      bridge.state.listType === ListStyleType.UpperRoman
    : editorPressed;

  const applyNumbered = (listStyleType: string) => {
    if (bridge) {
      bridge.actions.toggleList(listStyleType, true);
      return;
    }
    toggleList(editor, { listStyleType });
  };

  return (
    <ToolbarSplitButton
      pressed={open}
      tooltip="Numbered list"
      onMouseDown={(e) => e.preventDefault()}
    >
      <ToolbarSplitButtonPrimary
        className="data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
        onClick={() => applyNumbered(ListStyleType.Decimal)}
        data-state={pressed ? 'on' : 'off'}
      >
        <ListOrdered className="size-4" />
      </ToolbarSplitButtonPrimary>

      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger
          nativeButton={false}
          render={<ToolbarSplitButtonSecondary />}
        />

        <DropdownMenuContent align="start" alignOffset={-32}>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => applyNumbered(ListStyleType.Decimal)}>
              Decimal (1, 2, 3)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => applyNumbered(ListStyleType.LowerAlpha)}
            >
              Lower Alpha (a, b, c)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => applyNumbered(ListStyleType.UpperAlpha)}
            >
              Upper Alpha (A, B, C)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => applyNumbered(ListStyleType.LowerRoman)}
            >
              Lower Roman (i, ii, iii)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => applyNumbered(ListStyleType.UpperRoman)}
            >
              Upper Roman (I, II, III)
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarSplitButton>
  );
}

export function TodoListToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>
) {
  const bridge = useResumeToolbarBridge();
  const state = useIndentTodoToolBarButtonState({ nodeType: 'todo' });
  const { props: buttonProps } = useIndentTodoToolBarButton(state);

  return (
    <ToolbarButton
      {...props}
      {...(bridge
        ? {
            onClick: () => bridge.actions.toggleTodo(),
            onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) =>
              e.preventDefault(),
          }
        : buttonProps)}
      tooltip="Todo"
    >
      <ListTodoIcon />
    </ToolbarButton>
  );
}
