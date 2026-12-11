import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Hash,
  Search,
  SquareCode,
  WrapText,
} from 'lucide-react';

export interface CodeLanguageOption {
  id: string;
  label: string;
  aliases?: string[];
}

export const CODE_LANGUAGES: CodeLanguageOption[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'plaintext', label: 'Plain Text', aliases: ['text', 'txt', 'plain'] },
  { id: 'javascript', label: 'JavaScript', aliases: ['js', 'jsx', 'mjs'] },
  { id: 'typescript', label: 'TypeScript', aliases: ['ts', 'tsx'] },
  { id: 'python', label: 'Python', aliases: ['py'] },
  { id: 'html', label: 'HTML', aliases: ['htm'] },
  { id: 'css', label: 'CSS', aliases: ['scss', 'sass', 'less'] },
  { id: 'json', label: 'JSON', aliases: ['jsonc'] },
  { id: 'bash', label: 'Bash / Shell', aliases: ['sh', 'shell', 'zsh', 'terminal'] },
  { id: 'sql', label: 'SQL', aliases: ['postgres', 'mysql', 'sqlite'] },
  { id: 'java', label: 'Java' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++', aliases: ['cc', 'cxx', 'h', 'hpp'] },
  { id: 'csharp', label: 'C#', aliases: ['cs', 'dotnet'] },
  { id: 'go', label: 'Go', aliases: ['golang'] },
  { id: 'rust', label: 'Rust', aliases: ['rs'] },
  { id: 'php', label: 'PHP' },
  { id: 'ruby', label: 'Ruby', aliases: ['rb'] },
  { id: 'swift', label: 'Swift' },
  { id: 'kotlin', label: 'Kotlin', aliases: ['kt'] },
  { id: 'dart', label: 'Dart' },
  { id: 'yaml', label: 'YAML', aliases: ['yml'] },
  { id: 'markdown', label: 'Markdown', aliases: ['md'] },
  { id: 'xml', label: 'XML', aliases: ['svg'] },
  { id: 'diff', label: 'Diff', aliases: ['patch'] },
];

export function normalizeCodeLanguage(raw?: string): string {
  const token = (raw || '').trim().toLowerCase();
  if (!token) return 'auto';
  const direct = CODE_LANGUAGES.find(
    (l) => l.id === token || l.aliases?.includes(token)
  );
  return direct ? direct.id : 'auto';
}

function detectCodeLanguage(code: string): string {
  const src = code.trim();
  if (!src) return 'plaintext';
  if (/^\s*[\[{][\s\S]*[\]}]\s*$/.test(src) && /"[^"]+"\s*:/.test(src)) {
    return 'json';
  }
  if (/^\s*<!doctype\s+html|<html\b|<div\b|<span\b|<section\b/i.test(src)) {
    return 'html';
  }
  if (
    /^\s*<\?xml\b|<svg\b/i.test(src) ||
    (/^\s*<[A-Za-z][\w:-]*(?:\s[^>]*)?>/.test(src) &&
      /<\/[A-Za-z][\w:-]*>\s*$/.test(src))
  ) {
    return 'xml';
  }
  if (/\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|DELETE\s+FROM)\b/i.test(src)) {
    return 'sql';
  }
  if (/^#!\/bin\/(ba)?sh|\b(sudo|apt-get|npm|yarn|pnpm|docker|kubectl|git|curl|grep|chmod|echo)\s+/.test(src)) {
    return 'bash';
  }
  if (/\b(def\s+\w+\s*\(|import\s+\w+\s+as\s+|from\s+\w+\s+import\b|elif\b|print\s*\()/.test(src)) {
    return 'python';
  }
  if (/\b(interface\s+\w+|type\s+\w+\s*=|:\s*(string|number|boolean|void|unknown)\b|<[A-Z]\w*>)/.test(src)) {
    return 'typescript';
  }
  if (/\b(const|let|var|function|async|await|export\s+default|console\.log|=>)\b/.test(src)) {
    return 'javascript';
  }
  if (/\b(fn\s+\w+|let\s+mut\b|impl\s+\w+|pub\s+fn\b|println!\s*\()/.test(src)) {
    return 'rust';
  }
  if (/\b(package\s+main|func\s+\w+|fmt\.Print|go\s+func)\b/.test(src)) {
    return 'go';
  }
  if (/#include\s*<|std::|printf\s*\(/.test(src)) {
    return 'cpp';
  }
  if (/\b(public\s+class|System\.out\.println|private\s+final)\b/.test(src)) {
    return 'java';
  }
  if (/[.#]?[\w-]+\s*\{[^}]*:[^;]+;/.test(src)) {
    return 'css';
  }
  if (/^[\w-]+:\s+\S+/m.test(src) && !/[{};]/.test(src)) {
    return 'yaml';
  }
  return 'plaintext';
}

type TokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'number'
  | 'func'
  | 'tag'
  | 'attr';

interface HighlightToken {
  kind: TokenKind;
  text: string;
}

const KEYWORD_SETS: Record<string, Set<string>> = {
  js: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
    'false', 'finally', 'for', 'from', 'function', 'if', 'implements', 'import',
    'in', 'instanceof', 'interface', 'let', 'new', 'null', 'of', 'private',
    'protected', 'public', 'readonly', 'return', 'static', 'super', 'switch',
    'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void',
    'while', 'yield', 'as', 'keyof',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue',
    'def', 'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from',
    'global', 'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not',
    'or', 'pass', 'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
    'self', 'print',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
    'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'JOIN', 'LEFT', 'RIGHT',
    'INNER', 'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN',
    'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'COUNT',
    'SUM', 'AVG', 'MIN', 'MAX', 'PRIMARY', 'KEY', 'FOREIGN', 'INDEX',
    'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set',
    'delete', 'create', 'table', 'alter', 'drop', 'join', 'left', 'right',
    'inner', 'outer', 'on', 'as', 'and', 'or', 'not', 'null', 'is', 'in',
    'order', 'by', 'group', 'having', 'limit', 'offset', 'distinct',
  ]),
  bash: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'case',
    'esac', 'function', 'return', 'export', 'local', 'sudo', 'echo', 'cd',
    'ls', 'grep', 'awk', 'sed', 'curl', 'git', 'npm', 'npx', 'pnpm', 'yarn',
    'docker', 'chmod', 'mkdir', 'rm', 'cp', 'mv', 'cat', 'true', 'false',
  ]),
  clike: new Set([
    'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
    'continue', 'default', 'do', 'double', 'else', 'enum', 'extern', 'false',
    'final', 'float', 'fn', 'for', 'func', 'go', 'if', 'impl', 'import', 'in',
    'int', 'interface', 'let', 'long', 'match', 'mut', 'namespace', 'new',
    'nil', 'null', 'override', 'package', 'private', 'protected', 'pub',
    'public', 'return', 'short', 'signed', 'sizeof', 'static', 'string',
    'struct', 'switch', 'template', 'this', 'throw', 'trait', 'true', 'try',
    'type', 'typedef', 'unsigned', 'use', 'using', 'val', 'var', 'virtual',
    'void', 'while',
  ]),
};

function getKeywordsForLang(lang: string): Set<string> | null {
  if (lang === 'javascript' || lang === 'typescript') return KEYWORD_SETS.js;
  if (lang === 'python' || lang === 'ruby') return KEYWORD_SETS.python;
  if (lang === 'sql') return KEYWORD_SETS.sql;
  if (lang === 'bash') return KEYWORD_SETS.bash;
  if (
    ['java', 'c', 'cpp', 'csharp', 'go', 'rust', 'php', 'swift', 'kotlin', 'dart'].includes(
      lang
    )
  ) {
    return KEYWORD_SETS.clike;
  }
  return null;
}

function tokenizeCode(code: string, lang: string): HighlightToken[] {
  if (!code || lang === 'plaintext') {
    return [{ kind: 'plain', text: code }];
  }

  if (lang === 'markdown') {
    const out: HighlightToken[] = [];
    const lines = code.split('\n');
    let insideSubFence = false;
    lines.forEach((ln, idx) => {
      const suffix = idx < lines.length - 1 ? '\n' : '';
      const trimmed = ln.trim();
      if (/^(`{3,}|~{3,})/.test(trimmed)) {
        insideSubFence = !insideSubFence;
        out.push({ kind: 'attr', text: ln + suffix });
      } else if (insideSubFence) {
        out.push({ kind: 'string', text: ln + suffix });
      } else if (/^#{1,6}\s/.test(trimmed)) {
        out.push({ kind: 'keyword', text: ln + suffix });
      } else if (/^>\s?/.test(trimmed)) {
        out.push({ kind: 'comment', text: ln + suffix });
      } else if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
        out.push({ kind: 'comment', text: ln + suffix });
      } else {
        // Highlight inline `code` and **bold** within normal markdown lines
        const rx = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = rx.exec(ln)) !== null) {
          if (m.index > last) {
            out.push({ kind: 'plain', text: ln.slice(last, m.index) });
          }
          const val = m[0];
          out.push({
            kind: val.startsWith('`') ? 'string' : 'func',
            text: val,
          });
          last = rx.lastIndex;
        }
        if (last < ln.length) {
          out.push({ kind: 'plain', text: ln.slice(last) + suffix });
        } else if (suffix) {
          out.push({ kind: 'plain', text: suffix });
        }
      }
    });
    return out;
  }

  if (lang === 'diff') {
    const out: HighlightToken[] = [];
    const lines = code.split('\n');
    lines.forEach((ln, idx) => {
      const suffix = idx < lines.length - 1 ? '\n' : '';
      if (ln.startsWith('+') && !ln.startsWith('+++')) {
        out.push({ kind: 'string', text: ln + suffix });
      } else if (ln.startsWith('-') && !ln.startsWith('---')) {
        out.push({ kind: 'tag', text: ln + suffix });
      } else if (ln.startsWith('@@')) {
        out.push({ kind: 'keyword', text: ln + suffix });
      } else {
        out.push({ kind: 'plain', text: ln + suffix });
      }
    });
    return out;
  }

  if (lang === 'html' || lang === 'xml') {
    const tokens: HighlightToken[] = [];
    const rx = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][\w:-]*|\/?>|"[^"]*"|'[^']*'|\b[\w-]+(?==))/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(code)) !== null) {
      if (m.index > last) {
        tokens.push({ kind: 'plain', text: code.slice(last, m.index) });
      }
      const val = m[0];
      if (val.startsWith('<!--')) tokens.push({ kind: 'comment', text: val });
      else if (val.startsWith('<') || val === '>' || val === '/>')
        tokens.push({ kind: 'tag', text: val });
      else if (val.startsWith('"') || val.startsWith("'"))
        tokens.push({ kind: 'string', text: val });
      else tokens.push({ kind: 'attr', text: val });
      last = rx.lastIndex;
    }
    if (last < code.length) {
      tokens.push({ kind: 'plain', text: code.slice(last) });
    }
    return tokens;
  }

  if (lang === 'json') {
    const tokens: HighlightToken[] = [];
    const rx =
      /("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(code)) !== null) {
      if (m.index > last) {
        tokens.push({ kind: 'plain', text: code.slice(last, m.index) });
      }
      const val = m[0];
      const nextChar = code.slice(rx.lastIndex).match(/^\s*:/);
      if (val.startsWith('"') && nextChar) {
        tokens.push({ kind: 'attr', text: val });
      } else if (val.startsWith('"')) {
        tokens.push({ kind: 'string', text: val });
      } else if (val === 'true' || val === 'false' || val === 'null') {
        tokens.push({ kind: 'keyword', text: val });
      } else {
        tokens.push({ kind: 'number', text: val });
      }
      last = rx.lastIndex;
    }
    if (last < code.length) {
      tokens.push({ kind: 'plain', text: code.slice(last) });
    }
    return tokens;
  }

  const keywords = getKeywordsForLang(lang);
  const tokens: HighlightToken[] = [];
  const rx =
    /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|--[^\n]*|`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b0x[\da-fA-F]+\b|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*(?=\s*\()|\b[A-Za-z_$][\w$]*\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = rx.exec(code)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: 'plain', text: code.slice(last, m.index) });
    }
    const val = m[0];
    if (
      val.startsWith('//') ||
      val.startsWith('/*') ||
      (val.startsWith('#') &&
        ['python', 'bash', 'ruby', 'yaml', 'markdown'].includes(lang)) ||
      (val.startsWith('--') && lang === 'sql')
    ) {
      tokens.push({ kind: 'comment', text: val });
    } else if (
      val.startsWith('"') ||
      val.startsWith("'") ||
      val.startsWith('`')
    ) {
      tokens.push({ kind: 'string', text: val });
    } else if (/^(0x[\da-fA-F]+|\d)/.test(val)) {
      tokens.push({ kind: 'number', text: val });
    } else if (keywords?.has(val)) {
      tokens.push({ kind: 'keyword', text: val });
    } else if (code[rx.lastIndex] === '(') {
      tokens.push({ kind: 'func', text: val });
    } else {
      tokens.push({ kind: 'plain', text: val });
    }
    last = rx.lastIndex;
  }

  if (last < code.length) {
    tokens.push({ kind: 'plain', text: code.slice(last) });
  }
  return tokens;
}

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-800 dark:text-slate-200',
  comment: 'text-slate-400 dark:text-slate-500',
  string: 'text-emerald-700 dark:text-emerald-400',
  keyword: 'text-indigo-600 dark:text-indigo-400',
  number: 'text-amber-700 dark:text-amber-400',
  func: 'text-sky-700 dark:text-sky-400',
  tag: 'text-rose-600 dark:text-rose-400',
  attr: 'text-violet-700 dark:text-violet-400',
};

interface CodeBlockProps {
  code: string;
  language?: string;
  readOnly?: boolean;
  fontSize?: number;
  lineHeight?: number;
  textareaRef?: (el: HTMLTextAreaElement | null) => void;
  onFocus?: () => void;
  onChangeCode: (nextCode: string) => void;
  onChangeLanguage: (nextLang: string) => void;
  onExitBelow?: () => void;
  onDragHeaderPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export function CodeBlock({
  code,
  language = 'auto',
  readOnly = false,
  fontSize = 15,
  lineHeight = 1.6,
  textareaRef,
  onFocus,
  onChangeCode,
  onChangeLanguage,
  onExitBelow,
  onDragHeaderPointerDown,
}: CodeBlockProps) {
  const normalizedLang = normalizeCodeLanguage(language);
  const [wrapLines, setWrapLines] = useState(true);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [copied, setCopied] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightPreRef = useRef<HTMLPreElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  const detectedLang = useMemo(
    () => (normalizedLang === 'auto' ? detectCodeLanguage(code) : normalizedLang),
    [normalizedLang, code]
  );

  const displayLangLabel = useMemo(() => {
    const cur = CODE_LANGUAGES.find((l) => l.id === normalizedLang);
    if (normalizedLang === 'auto') {
      const det = CODE_LANGUAGES.find((l) => l.id === detectedLang);
      return detectedLang !== 'plaintext' && det
        ? `Auto (${det.label})`
        : 'Auto';
    }
    return cur?.label ?? normalizedLang;
  }, [normalizedLang, detectedLang]);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return CODE_LANGUAGES;
    return CODE_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.aliases?.some((a) => a.includes(q))
    );
  }, [langSearch]);

  const tokens = useMemo(
    () => tokenizeCode(code, detectedLang),
    [code, detectedLang]
  );

  const lines = useMemo(() => code.split('\n'), [code]);

  // Close language popover & context menu on outside click or Escape
  useEffect(() => {
    if (!langMenuOpen && !contextMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (langMenuOpen && langMenuRef.current && !langMenuRef.current.contains(target)) {
        setLangMenuOpen(false);
        setLangSearch('');
      }
      if (contextMenu) {
        setContextMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [langMenuOpen, contextMenu]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Prevent outer BlockEditor multi-block selection handlers from hijacking code editing keys
    if (!(e.altKey && e.shiftKey && e.key.toLowerCase() === 'l')) {
      e.stopPropagation();
    }
    if (readOnly) return;
    const ta = e.currentTarget;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;

    // UpNote shortcut: Cmd/Ctrl + Enter exits the code block to a paragraph below
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onExitBelow?.();
      return;
    }

    // Tab / Shift+Tab 2-space indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const lineStart = code.lastIndexOf('\n', start - 1) + 1;
        if (code.slice(lineStart, lineStart + 2) === '  ') {
          const next = code.slice(0, lineStart) + code.slice(lineStart + 2);
          onChangeCode(next);
          window.requestAnimationFrame(() => {
            ta.setSelectionRange(
              Math.max(lineStart, start - 2),
              Math.max(lineStart, end - 2)
            );
          });
        }
      } else {
        const next = `${code.slice(0, start)}  ${code.slice(end)}`;
        onChangeCode(next);
        window.requestAnimationFrame(() => {
          ta.setSelectionRange(start + 2, start + 2);
        });
      }
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter' && !e.shiftKey) {
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const indentMatch = /^([ \t]+)/.exec(currentLine);
      if (indentMatch) {
        e.preventDefault();
        const indent = indentMatch[1];
        const next = `${code.slice(0, start)}\n${indent}${code.slice(end)}`;
        onChangeCode(next);
        window.requestAnimationFrame(() => {
          const pos = start + 1 + indent.length;
          ta.setSelectionRange(pos, pos);
        });
      }
    }
  };

  const codeFontSize = Math.max(12, fontSize - 2);

  // Identical typography metrics on <pre>, <code>, and <textarea> so caret & selection never drift
  const codeTypographyStyle: React.CSSProperties = {
    fontFamily:
      '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: `${codeFontSize}px`,
    lineHeight,
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacing: 0,
    wordSpacing: 0,
    fontVariantLigatures: 'none',
    tabSize: 2,
    whiteSpace: wrapLines ? 'pre-wrap' : 'pre',
    overflowWrap: wrapLines ? 'break-word' : 'normal',
    wordBreak: 'normal',
  };

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => {
        if (readOnly) return;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        e.preventDefault();
        setContextMenu({
          x: Math.min(e.clientX - rect.left, Math.max(8, rect.width - 190)),
          y: Math.min(e.clientY - rect.top, Math.max(8, rect.height - 150)),
        });
      }}
      className="group/code relative my-2 rounded-xl border border-slate-200/75 dark:border-slate-800/90 bg-[#f7f6f3] dark:bg-[#171a21] focus-within:border-sky-300/80 dark:focus-within:border-sky-500/40 focus-within:ring-1 focus-within:ring-sky-400/35 transition-colors"
    >
      {/* Notion-style Floating Top-Right Control Pill (Language | Copy | Wrap | Line#) */}
      <div
        data-block-drag-handle={!readOnly ? 'true' : undefined}
        onPointerDown={(e) => {
          if (readOnly || !onDragHeaderPointerDown) return;
          const targetEl = e.target instanceof Element ? e.target : null;
          if (targetEl?.closest('button, input, select, [role="menu"]')) return;
          onDragHeaderPointerDown(e);
        }}
        className={`flex items-center justify-end px-2.5 pt-2 pb-0 select-none ${
          !readOnly ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div
          className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 shadow-2xs transition-opacity ${
            langMenuOpen || copied
              ? 'opacity-100'
              : 'opacity-75 sm:opacity-60 group-hover/code:opacity-100 group-focus-within/code:opacity-100'
          }`}
        >
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                setLangMenuOpen((v) => !v);
                setLangSearch('');
              }}
              title="Select programming language"
              className="h-6 px-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors disabled:opacity-75"
            >
              <span>{displayLangLabel}</span>
              {!readOnly && <ChevronDown className="w-3 h-3 opacity-65" />}
            </button>

            {langMenuOpen && !readOnly && (
              <div className="absolute right-0 top-full mt-1.5 w-64 sm:w-72 max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden">
                <div className="p-1.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="relative">
                    <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                      placeholder="Select language…"
                      className="w-full h-6.5 pl-6.5 pr-2 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto p-1 grid grid-cols-2 gap-0.5">
                  {filteredLanguages.map((lang) => {
                    const active = normalizedLang === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => {
                          onChangeLanguage(lang.id);
                          setLangMenuOpen(false);
                          setLangSearch('');
                        }}
                        className={`w-full px-2 py-1.5 rounded-md text-left text-[11.5px] flex items-center justify-between gap-1 min-w-0 transition-colors ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{lang.label}</span>
                        {active && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                  {filteredLanguages.length === 0 && (
                    <p className="col-span-2 px-3 py-2 text-[11px] text-slate-400">
                      No matching language
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="w-px h-3.5 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            aria-label="Copy code snippet"
            className="h-6 px-1.5 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 inline-flex items-center gap-1 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            title={wrapLines ? 'Disable code wrap' : 'Wrap long lines'}
            aria-label="Toggle code wrapping"
            className={`h-6 w-6 rounded-md inline-flex items-center justify-center transition-colors ${
              wrapLines
                ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <WrapText className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowLineNumbers((v) => !v)}
            title={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
            aria-label="Toggle line numbers"
            className={`h-6 w-6 rounded-md inline-flex items-center justify-center transition-colors ${
              showLineNumbers
                ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Syntax-Highlighted Code Canvas */}
      <div
        className="relative flex min-w-0 overflow-hidden rounded-b-xl"
        onClick={(e) => {
          if (readOnly) return;
          const target = e.target as HTMLElement | null;
          if (target?.tagName.toLowerCase() !== 'textarea') {
            localTextareaRef.current?.focus();
          }
        }}
      >
        {showLineNumbers && (
          <div
            aria-hidden="true"
            style={{
              fontFamily: codeTypographyStyle.fontFamily,
              fontSize: `${codeFontSize}px`,
              lineHeight,
            }}
            className="pt-2 pb-3.5 pl-3 pr-2.5 select-none text-right text-slate-400/75 dark:text-slate-600 border-r border-slate-200/60 dark:border-slate-800/80 shrink-0 tabular-nums"
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
        )}

        <div
          className={`relative flex-1 min-w-0 ${
            wrapLines ? 'overflow-hidden' : 'overflow-x-auto'
          }`}
        >
          <div
            className={`grid grid-cols-1 ${
              wrapLines ? 'w-full' : 'min-w-full w-max'
            }`}
          >
            {/* Highlighted Display Layer */}
            <pre
              ref={highlightPreRef}
              aria-hidden="true"
              style={codeTypographyStyle}
              className="col-start-1 row-start-1 min-w-0 m-0 px-4 pt-2 pb-3.5 min-h-[56px] pointer-events-none select-none overflow-hidden"
            >
              <code style={codeTypographyStyle}>
                {code.length === 0 ? (
                  <span className="text-slate-400/80 dark:text-slate-500">
                    // Write code… (Ctrl+Enter to exit)
                  </span>
                ) : (
                  <>
                    {tokens.map((tok, i) => (
                      <span key={i} className={TOKEN_CLASSES[tok.kind]}>
                        {tok.text}
                      </span>
                    ))}
                    {code.endsWith('\n') ? '\u200B' : null}
                  </>
                )}
              </code>
            </pre>

            {/* Transparent Synchronized Editable Textarea (shared grid cell -> full height & exact caret lock) */}
            <textarea
              ref={(el) => {
                localTextareaRef.current = el;
                textareaRef?.(el);
              }}
              readOnly={readOnly}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              wrap={wrapLines ? 'soft' : 'off'}
              value={code}
              onFocus={onFocus}
              onKeyDown={handleKeyDown}
              onPaste={(e) => e.stopPropagation()}
              onCopy={(e) => e.stopPropagation()}
              onCut={(e) => e.stopPropagation()}
              onChange={(e) => onChangeCode(e.target.value)}
              style={codeTypographyStyle}
              className={`col-start-1 row-start-1 z-10 block min-w-0 w-full h-full min-h-[56px] m-0 px-4 pt-2 pb-3.5 bg-transparent border-0 outline-none focus-visible:outline-none resize-none text-transparent caret-slate-900 dark:caret-slate-100 selection:bg-sky-500/25 overflow-hidden ${
                readOnly ? 'cursor-default' : 'cursor-text'
              }`}
            />
          </div>
        </div>
      </div>

      {/* UpNote-style Right-Click Context Menu */}
      {contextMenu && !readOnly && (
        <div
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute z-50 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              setLangMenuOpen(true);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span className="inline-flex items-center gap-2">
              <SquareCode className="w-3.5 h-3.5 text-slate-500" />
              Select Language
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleCopy();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            Copy Code
          </button>
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              setWrapLines((v) => !v);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span className="inline-flex items-center gap-2">
              <WrapText className="w-3.5 h-3.5 text-slate-500" />
              Wrap Code
            </span>
            {wrapLines && <Check className="w-3.5 h-3.5 text-sky-600" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLineNumbers((v) => !v);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span className="inline-flex items-center gap-2">
              <Hash className="w-3.5 h-3.5 text-slate-500" />
              Line Numbers
            </span>
            {showLineNumbers && <Check className="w-3.5 h-3.5 text-sky-600" />}
          </button>
        </div>
      )}
    </div>
  );
}
