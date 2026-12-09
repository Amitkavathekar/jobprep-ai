'use client';

import * as React from 'react';

import type { TElement } from 'platejs';

import { toUnitLess } from '@platejs/basic-styles';
import { FontSizePlugin } from '@platejs/basic-styles/react';
import { Minus, Plus } from 'lucide-react';
import { KEYS } from 'platejs';
import { useEditorPlugin, useEditorSelector } from 'platejs/react';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/plate-popover';
import { useResumeToolbarBridge } from '@/components/editor/resume-toolbar-bridge';
import { cn } from '@/lib/utils';

import { ToolbarButton } from './toolbar';

const DEFAULT_FONT_SIZE = '16';

const FONT_SIZE_MAP = {
  h1: '36',
  h2: '24',
  h3: '20',
} as const;

const FONT_SIZES = [
  '8',
  '9',
  '10',
  '12',
  '14',
  '16',
  '18',
  '24',
  '30',
  '36',
  '48',
  '60',
  '72',
  '96',
] as const;

export function FontSizeToolbarButton() {
  const bridge = useResumeToolbarBridge();
  const [inputValue, setInputValue] = React.useState(DEFAULT_FONT_SIZE);
  const [isFocused, setIsFocused] = React.useState(false);
  const { editor, tf } = useEditorPlugin(FontSizePlugin);

  const editorCursorFontSize = useEditorSelector((editor) => {
    const fontSize = editor.api.marks()?.[KEYS.fontSize];

    if (fontSize) {
      return toUnitLess(fontSize as string);
    }

    const [block] = editor.api.block<TElement>() || [];

    if (!block?.type) return DEFAULT_FONT_SIZE;

    return block.type in FONT_SIZE_MAP
      ? FONT_SIZE_MAP[block.type as keyof typeof FONT_SIZE_MAP]
      : DEFAULT_FONT_SIZE;
  }, []);

  const cursorFontSize = bridge ? bridge.state.fontSize : editorCursorFontSize;

  const handleInputChange = () => {
    const newSize = toUnitLess(inputValue);

    if (
      Number.parseInt(newSize, 10) < 1 ||
      Number.parseInt(newSize, 10) > 100
    ) {
      if (!bridge) editor.tf.focus();
      return;
    }
    if (newSize !== toUnitLess(cursorFontSize)) {
      if (bridge) {
        bridge.actions.setFontSize(newSize);
        return;
      }
      tf.fontSize.addMark(`${newSize}px`);
    }

    if (!bridge) editor.tf.focus();
  };

  const handleFontSizeChange = (delta: number) => {
    if (bridge) {
      bridge.actions.stepFontSize(delta);
      return;
    }
    const newSize = Number(displayValue) + delta;
    if (newSize < 1 || newSize > 100) return;
    tf.fontSize.addMark(`${newSize}px`);
    editor.tf.focus();
  };

  const displayValue = isFocused ? inputValue : cursorFontSize;

  return (
    <div className="flex h-6 items-center gap-0.5 rounded-md bg-muted/60 p-0">
      <ToolbarButton
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleFontSizeChange(-1)}
        tooltip="Decrease font size"
      >
        <Minus />
      </ToolbarButton>

      <Popover open={isFocused} modal={false}>
        <PopoverTrigger asChild>
          <input
            className={cn(
              'h-full w-9 shrink-0 bg-transparent px-1 text-center text-xs hover:bg-muted focus:outline-none'
            )}
            value={displayValue}
            onBlur={() => {
              setIsFocused(false);
              handleInputChange();
            }}
            onChange={(e) => setInputValue(e.target.value)}
            onFocus={() => {
              setIsFocused(true);
              setInputValue(toUnitLess(cursorFontSize));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleInputChange();
              }
            }}
            data-plate-focus="true"
            type="text"
          />
        </PopoverTrigger>
        <PopoverContent
          className="w-12 px-px py-1"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {FONT_SIZES.map((size) => (
            <button
              key={size}
              className={cn(
                'flex h-8 w-full items-center justify-center text-sm hover:bg-accent data-[highlighted=true]:bg-accent'
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                if (bridge) {
                  bridge.actions.setFontSize(size);
                } else {
                  tf.fontSize.addMark(`${size}px`);
                }
                setIsFocused(false);
              }}
              data-highlighted={size === displayValue}
              type="button"
            >
              {size}
            </button>
          ))}
        </PopoverContent>
      </Popover>

      <ToolbarButton
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleFontSizeChange(1)}
        tooltip="Increase font size"
      >
        <Plus />
      </ToolbarButton>
    </div>
  );
}
