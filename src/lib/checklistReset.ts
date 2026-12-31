/**
 * Safe markdown checklist counter and reset helper (LOOK-1).
 *
 * Unticks checked task items (`- [x]`, `* [x]`, `1. [x]`, `- [X]`) while
 * leaving fenced code blocks untouched. Works for both standard checklists
 * and `:::expense` checklists stored as markdown tasks.
 */

const FENCE_RE = /^(\s*)(`{3,}|~{3,})/;
const TASK_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([xX ])(\](?:\s|$))/;

export function countChecklistItems(markdown: string): {
  total: number;
  checked: number;
} {
  if (!markdown) return { total: 0, checked: 0 };
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let total = 0;
  let checked = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[2];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const m = TASK_RE.exec(line);
    if (!m) continue;
    total += 1;
    if (m[2] === 'x' || m[2] === 'X') {
      checked += 1;
    }
  }
  return { total, checked };
}

export function resetAllChecklists(markdown: string): {
  nextContent: string;
  resetCount: number;
} {
  if (!markdown) return { nextContent: markdown, resetCount: 0 };
  const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let resetCount = 0;

  const nextLines = lines.map((line) => {
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[2];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      return line;
    }
    if (inFence) return line;

    return line.replace(TASK_RE, (full, prefix: string, mark: string, suffix: string) => {
      if (mark === 'x' || mark === 'X') {
        resetCount += 1;
        return `${prefix} ${suffix}`;
      }
      return full;
    });
  });

  if (resetCount === 0) {
    return { nextContent: markdown, resetCount: 0 };
  }
  return { nextContent: nextLines.join(newline), resetCount };
}
