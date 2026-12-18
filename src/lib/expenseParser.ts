// Ported directly from JivanLekh-Next packages/editor/src/extensions/task-list/expense.ts

const CURRENCY_PATTERN =
  '(?:C\\$|A\\$|AED\\s*|₹|\\$|€|£|¥|Rs\\.?|INR|USD|EUR|GBP|JPY|CAD|AUD)';

export function detectCurrencySymbol(rawText: string, fallback = '₹'): string {
  const m = rawText.match(new RegExp(CURRENCY_PATTERN, 'i'));
  if (!m) return fallback;
  const token = m[0].trim();
  if (/^rs\.?$|^inr$/i.test(token)) return '₹';
  if (/^usd$/i.test(token)) return '$';
  if (/^eur$/i.test(token)) return '€';
  if (/^gbp$/i.test(token)) return '£';
  if (/^jpy$/i.test(token)) return '¥';
  return token;
}

export function evaluateMathString(raw: string): number | null {
  let expression = raw.trim().replace(/^sum\s*\((.*)\)$/i, '$1');
  expression = expression
    .replace(new RegExp(CURRENCY_PATTERN, 'gi'), '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!expression || !/^[\d.+\-*/()]+$/.test(expression)) return null;
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/])/g);
  if (!tokens || tokens.join('') !== expression) return null;

  let index = 0;

  const parsePrimary = (): number => {
    const token = tokens[index];
    if (token === '+' || token === '-') {
      index++;
      const value = parsePrimary();
      return token === '-' ? -value : value;
    }
    if (token === '(') {
      index++;
      const value = parseAddSubtract();
      if (tokens[index] !== ')') return Number.NaN;
      index++;
      return value;
    }
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) {
      return Number.NaN;
    }
    index++;
    return Number(token);
  };

  const parseMultiplyDivide = (): number => {
    let value = parsePrimary();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const operator = tokens[index++];
      const right = parsePrimary();
      if (!Number.isFinite(value) || !Number.isFinite(right)) return Number.NaN;
      if (operator === '/' && right === 0) return Number.NaN;
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  };

  const parseAddSubtract = (): number => {
    let value = parseMultiplyDivide();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const operator = tokens[index++];
      const right = parseMultiplyDivide();
      if (!Number.isFinite(value) || !Number.isFinite(right)) return Number.NaN;
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };

  const value = parseAddSubtract();
  if (index !== tokens.length || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseExpenseAmount(rawText: string): number | null {
  const text = rawText.trim();
  if (!text) return null;

  const numericCandidate = text
    .replace(new RegExp(CURRENCY_PATTERN, 'gi'), '')
    .replace(/,/g, '')
    .trim();
  if (/^sum\s*\(/i.test(text) || /^[\d\s.+\-*/()]+$/.test(numericCandidate)) {
    return evaluateMathString(text);
  }

  // Explicit currency, e.g. ₹120, 120 INR or AED 45.
  const currencyMatch = text.match(
    new RegExp(
      '(?:^|\\s)' +
        CURRENCY_PATTERN +
        '\\s*([\\d.,+\\-*/()]+)|([\\d.,+\\-*/()]+)\\s*' +
        CURRENCY_PATTERN +
        '(?:\\s|$)',
      'i'
    )
  );
  if (currencyMatch) {
    const amount = evaluateMathString(
      currencyMatch[1] || currencyMatch[2] || ''
    );
    if (amount !== null) return amount;
  }

  // Amount at beginning: "50 for groceries", "50*2 groceries"
  const startMatch = text.match(
    /^([\d.+\-*/()]+)\s*(?:[-:–—=]|\bfor\b|\bon\b|\bat\b|\bto\b|\s)\s*(.+)$/i
  );
  if (startMatch && !/^[.+\-*/]/.test(startMatch[1])) {
    const amount = evaluateMathString(startMatch[1]);
    if (amount !== null) return amount;
  }

  // Amount at end: "Metro fare - 50", "pizza 90"
  const endMatch = text.match(
    /^(.+?)\s*(?:[-:–—=]|\bfor\b|\bon\b|\bat\b|\bof\b|\s)\s*([\d.+\-*/()]+)$/i
  );
  if (endMatch) {
    const amount = evaluateMathString(endMatch[2]);
    if (amount !== null) return amount;
  }

  return null;
}

export function formatExpenseAmount(
  amount: number,
  currencySymbol = '₹',
  showCurrency = true
): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const formatted = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-IN')
    : rounded.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return showCurrency ? `${currencySymbol}${formatted}` : formatted;
}

export interface ExpenseChecklistRow {
  id: string;
  text: string;
  checked: boolean;
}

export interface ExpenseSummary {
  pending: number;
  settled: number;
  total: number;
  checkedCount: number;
  totalCount: number;
  currency: string;
}

export function summarizeExpenseRows(
  rows: ExpenseChecklistRow[],
  fallbackCurrency = '₹'
): ExpenseSummary {
  let pending = 0;
  let settled = 0;
  let total = 0;
  let checkedCount = 0;
  let currency = fallbackCurrency;
  let detected = false;

  for (const row of rows) {
    if (row.checked) checkedCount += 1;
    if (!detected) {
      const m = row.text.match(new RegExp(CURRENCY_PATTERN, 'i'));
      if (m) {
        currency = detectCurrencySymbol(row.text, fallbackCurrency);
        detected = true;
      }
    }
    const amt = parseExpenseAmount(row.text);
    if (amt !== null) {
      total += amt;
      if (row.checked) settled += amt;
      else pending += amt;
    }
  }

  return {
    pending: Math.round(pending * 100) / 100,
    settled: Math.round(settled * 100) / 100,
    total: Math.round(total * 100) / 100,
    checkedCount,
    totalCount: rows.length,
    currency,
  };
}

export interface NoteProgressSummary {
  checklist?: { checked: number; total: number };
  expense?: {
    checked: number;
    total: number;
    settledAmount: number;
    totalAmount: number;
    currency: string;
  };
}

export const LARGE_NOTE_PROGRESS_THRESHOLD = 200 * 1024;
const MAX_PROGRESS_CACHE_ENTRIES = 1000;

export function extractNoteProgress(markdown: string): NoteProgressSummary {
  if (!markdown) return {};

  // Fast marker pre-check: both checklists and expense rows require [ ] / [x] / [X].
  const hasChecklistMarker =
    markdown.indexOf('[ ]') !== -1 ||
    markdown.indexOf('[x]') !== -1 ||
    markdown.indexOf('[X]') !== -1;
  if (!hasChecklistMarker) {
    return {};
  }

  const hasExpenseFence =
    markdown.indexOf(':::') !== -1 && /:::expense\b/i.test(markdown);

  const lines = markdown.split(/\r?\n/);
  let checkTotal = 0;
  let checkDone = 0;

  let expCount = 0;
  let expDone = 0;
  let expTotalAmt = 0;
  let expSettledAmt = 0;
  let expCurrency = '₹';
  let inExpenseBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (hasExpenseFence) {
      if (line.charCodeAt(0) === 58 /* ':' */) {
        if (/^:::expense\b/i.test(line)) {
          inExpenseBlock = true;
          const curMatch = /^:::expense\s+([^\s]+)/i.exec(line);
          if (curMatch) expCurrency = detectCurrencySymbol(curMatch[1], '₹');
          continue;
        }
        if (inExpenseBlock && line === ':::') {
          inExpenseBlock = false;
          continue;
        }
      }
    }

    if (line.charCodeAt(0) !== 45 /* '-' */) continue;
    const todoMatch = /^-\s+\[( |x|X)\]\s*(.*)$/.exec(line);
    if (!todoMatch) continue;
    const checked = todoMatch[1].toLowerCase() === 'x';

    if (inExpenseBlock) {
      const text = (todoMatch[2] || '').replace(/<[^>]+>/g, '');
      expCount += 1;
      if (checked) expDone += 1;
      const amt = parseExpenseAmount(text);
      if (amt !== null) {
        expTotalAmt += amt;
        if (checked) expSettledAmt += amt;
      }
    } else {
      checkTotal += 1;
      if (checked) checkDone += 1;
    }
  }

  const out: NoteProgressSummary = {};
  if (checkTotal > 0) {
    out.checklist = { checked: checkDone, total: checkTotal };
  }
  if (expCount > 0) {
    out.expense = {
      checked: expDone,
      total: expCount,
      settledAmount: Math.round(expSettledAmt * 100) / 100,
      totalAmount: Math.round(expTotalAmt * 100) / 100,
      currency: expCurrency,
    };
  }
  return out;
}

const noteProgressByKeyCache = new Map<string, NoteProgressSummary>();
const pendingIdleCallbacks = new Map<string, Set<() => void>>();

function cacheProgressResult(key: string, summary: NoteProgressSummary): void {
  if (noteProgressByKeyCache.size >= MAX_PROGRESS_CACHE_ENTRIES) {
    const oldestKey = noteProgressByKeyCache.keys().next().value;
    if (oldestKey !== undefined) {
      noteProgressByKeyCache.delete(oldestKey);
    }
  }
  noteProgressByKeyCache.set(key, summary);
}

function scheduleIdleWork(fn: () => void): void {
  const g = globalThis as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof g.requestIdleCallback === 'function') {
    g.requestIdleCallback(fn, { timeout: 1000 });
  } else {
    setTimeout(fn, 16);
  }
}

/**
 * Returns note progress for list rendering, cached by (id, updatedAt).
 * Notes larger than 200 KB are computed lazily on idle so list renders never stall.
 */
export function getNoteProgressForList(
  note: { id: string; updatedAt: string; content: string },
  onReady?: () => void
): NoteProgressSummary {
  const key = `${note.id}\0${note.updatedAt}`;
  const cached = noteProgressByKeyCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const content = note.content || '';
  if (!content) {
    const empty: NoteProgressSummary = {};
    cacheProgressResult(key, empty);
    return empty;
  }

  if (content.length > LARGE_NOTE_PROGRESS_THRESHOLD) {
    let waiters = pendingIdleCallbacks.get(key);
    const alreadyScheduled = Boolean(waiters);
    if (!waiters) {
      waiters = new Set();
      pendingIdleCallbacks.set(key, waiters);
    }
    if (onReady) {
      waiters.add(onReady);
    }
    if (!alreadyScheduled) {
      scheduleIdleWork(() => {
        const computed = extractNoteProgress(content);
        cacheProgressResult(key, computed);
        const callbacks = pendingIdleCallbacks.get(key);
        pendingIdleCallbacks.delete(key);
        if (callbacks && (computed.checklist || computed.expense)) {
          callbacks.forEach((cb) => {
            try {
              cb();
            } catch {
              // Ignore listener errors
            }
          });
        }
      });
    }
    return {};
  }

  const computed = extractNoteProgress(content);
  cacheProgressResult(key, computed);
  return computed;
}

export function clearNoteProgressCache(): void {
  noteProgressByKeyCache.clear();
  pendingIdleCallbacks.clear();
}

export function clearNoteProgressIdleCacheForTests(): void {
  clearNoteProgressCache();
}
