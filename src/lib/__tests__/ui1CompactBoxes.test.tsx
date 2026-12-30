import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeBlock } from '../../components/blocks/CodeBlock';
import { LatexBlock } from '../../components/blocks/LatexBlock';
import { ExpenseChecklistBlock } from '../../components/blocks/ExpenseChecklistBlock';
import { VoiceMemoBlock } from '../../components/blocks/VoiceMemoBlock';
import { VideoEmbedBlock } from '../../components/blocks/VideoEmbedBlock';
import { TabsBlock } from '../../components/blocks/TabsBlock';
import { SketchpadBlock } from '../../components/blocks/SketchpadBlock';
import { NetworkTopologyBlock } from '../../components/blocks/NetworkTopologyBlock';
import { MindMapBlock } from '../../components/blocks/MindMapBlock';
import { ChartBlock } from '../../components/blocks/ChartBlock';
import { MermaidDiagramBlock } from '../../components/blocks/RichEmbedBlocks';

describe('UI-1 — Compact Note Boxes', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container.remove();
    vi.restoreAllMocks();
  });

  it('1. CodeBlock has no separate header row, floats PC controls on hover/focus, keeps phone Copy + "..." with 44px targets, and reserves right padding for line 1', () => {
    const sample = 'const firstVeryLongLine = "hello world";\nconst second = 2;\nconst third = 3;';
    act(() => {
      root!.render(
        <CodeBlock
          code={sample}
          language="typescript"
          onChangeCode={vi.fn()}
          onChangeLanguage={vi.fn()}
        />
      );
    });

    const box = container.querySelector('[data-code-box="true"]') as HTMLElement;
    expect(box).toBeTruthy();
    expect(box.className).toContain('jl-box-compact');
    expect(box.className).toContain('jl-box-surface');

    // Floating top-right overlay (no separate header row)
    const floatingBar = box.querySelector('[data-block-drag-handle="true"]') as HTMLElement;
    expect(floatingBar).toBeTruthy();
    expect(floatingBar.className).toContain('absolute');
    expect(floatingBar.className).toContain('top-0');
    expect(floatingBar.className).toContain('right-0');
    expect(floatingBar.className).toContain('jl-print-hide');

    // PC controls appear on hover or keyboard focus
    const desktopControls = box.querySelector('[data-testid="code-desktop-controls"]') as HTMLElement;
    expect(desktopControls).toBeTruthy();
    expect(desktopControls.className).toContain('opacity-0');
    expect(desktopControls.className).toContain('group-hover/code:opacity-100');
    expect(desktopControls.className).toContain('group-focus-within/code:opacity-100');
    expect(desktopControls.querySelectorAll('button').length).toBe(4); // lang, copy, wrap, line#

    // Phone controls show only Copy + "..." with >=44px touch targets
    const phoneControls = box.querySelector('[data-testid="code-phone-controls"]') as HTMLElement;
    expect(phoneControls).toBeTruthy();
    const phoneButtons = Array.from(phoneControls.querySelectorAll('button'));
    expect(phoneButtons.length).toBe(2);
    phoneButtons.forEach((btn) => {
      expect(btn.className).toContain('min-w-[44px]');
      expect(btn.className).toContain('min-h-[44px]');
    });

    // Both <pre> and <textarea> share jl-code-content (reserved corner space) and compact min-height
    const pre = box.querySelector('pre') as HTMLElement;
    const ta = box.querySelector('textarea') as HTMLTextAreaElement;
    expect(pre.className).toContain('jl-code-content');
    expect(pre.className).toContain('min-h-[1.75rem]');
    expect(ta.className).toContain('jl-code-content');
    expect(ta.className).toContain('min-h-[1.75rem]');
  });

  it('2. CodeBlock phone "..." menu opens and toggles Wrap & Line Numbers, and Copy works in read-only mode', () => {
    const sample = 'line 1\nline 2\nline 3';
    act(() => {
      root!.render(
        <CodeBlock
          code={sample}
          language="python"
          readOnly
          onChangeCode={vi.fn()}
          onChangeLanguage={vi.fn()}
        />
      );
    });

    const copyBtn = container.querySelector('[data-testid="code-phone-controls"] button[aria-label="Copy code snippet"]') as HTMLButtonElement;
    act(() => {
      copyBtn.click();
    });
    expect(writeTextMock).toHaveBeenCalledWith(sample);

    const moreBtn = container.querySelector('[data-testid="code-more-btn"]') as HTMLButtonElement;
    act(() => {
      moreBtn.click();
    });

    const menu = document.body.querySelector('[data-testid="code-more-menu"]') as HTMLElement;
    expect(menu).toBeTruthy();
    const buttons = Array.from(menu.querySelectorAll('button'));
    expect(buttons.length).toBe(4);
    buttons.forEach((b) => expect(b.className).toContain('min-h-[44px]'));

    // Language button is disabled in readOnly
    expect(buttons[0].disabled).toBe(true);

    // Toggle line numbers on
    act(() => {
      buttons[3].click();
    });
    expect(container.querySelector('.jl-code-line-nums')).toBeTruthy();
  });

  it('3. Math, Expense Checklist, Voice Memo, Video Embed, and Tabs blocks use shared compact UI-1 classes', () => {
    act(() => {
      root!.render(
        <>
          <LatexBlock value="a^2 + b^2 = c^2" onChangeValue={vi.fn()} />
          <ExpenseChecklistBlock
            currency="₹"
            rows={[{ id: 'r1', text: 'Tea - ₹20', checked: false }]}
            onChange={vi.fn()}
          />
          <VoiceMemoBlock
            label="Memo"
            onSaveAudio={vi.fn()}
          />
          <VideoEmbedBlock
            rawText=""
            onChangeRawText={vi.fn()}
          />
          <TabsBlock
            rawPayload={JSON.stringify({
              activeIndex: 0,
              tabs: [{ id: 't1', title: 'Tab 1', content: 'Hello' }],
            })}
            onChangePayload={vi.fn()}
          />
        </>
      );
    });

    // Math block
    const math = container.querySelector('.jl-latex-block') as HTMLElement;
    expect(math.className).toContain('jl-box-compact');
    expect(container.querySelector('.jl-math-surface-editable')).toBeTruthy();

    // Expense checklist block
    expect(container.querySelectorAll('.jl-box-compact').length).toBeGreaterThanOrEqual(5);
    expect(container.querySelector('.jl-box-header-compact')).toBeTruthy();
    expect(container.querySelector('.jl-box-cell-pad')).toBeTruthy();
    expect(container.querySelector('input[type="checkbox"]')?.className).toContain('jl-touch-hit');
  });

  it('4. Read-only Math block reclaims right padding', () => {
    act(() => {
      root!.render(<LatexBlock value="E = mc^2" readOnly onChangeValue={vi.fn()} />);
    });
    expect(container.querySelector('.jl-math-surface-readonly')).toBeTruthy();
    expect(container.querySelector('.jl-math-surface-editable')).toBeNull();
  });

  it('5. All inline drawing/diagram blocks use shared jl-box-compact spacing and hide inline chrome in print', () => {
    const blocks = [
      <SketchpadBlock key="s" strokes={[]} onChange={vi.fn()} />,
      <NetworkTopologyBlock key="n" rawPayload="" onChangePayload={vi.fn()} />,
      <MindMapBlock key="m" rawPayload="" onChangePayload={vi.fn()} />,
      <ChartBlock key="c" rawPayload="" onChangePayload={vi.fn()} />,
      <MermaidDiagramBlock key="r" rawPayload={'graph LR\n A-->B'} onChangePayload={vi.fn()} />,
    ];

    act(() => {
      root!.render(<>{blocks}</>);
    });

    expect(container.querySelectorAll('.jl-box-compact').length).toBe(blocks.length);
    expect(container.querySelectorAll('.jl-print-hide').length).toBeGreaterThanOrEqual(blocks.length);
    expect(container.querySelectorAll('[data-testid="block-zen-btn"]').length).toBe(blocks.length);
    expect(container.querySelectorAll('[data-testid="block-edit-fullscreen-btn"]').length).toBe(blocks.length);
  });

  it('6. Shared UI-1 CSS tokens, touch-hit helper, and @media print rules are defined in src/index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('--jl-box-gap-y:');
    expect(css).toContain('--jl-box-pad-x:');
    expect(css).toContain('--jl-box-pad-y:');
    expect(css).toContain('--jl-box-cell-pad-x:');
    expect(css).toContain('--jl-box-cell-pad-y:');
    expect(css).toContain('.jl-touch-hit::after');
    expect(css).toContain('width: 44px;');
    expect(css).toContain('height: 44px;');
    expect(css).toContain('.jl-code-content');
    expect(css).toContain('@media print');
    expect(css).toContain('.jl-print-hide');
  });
});
