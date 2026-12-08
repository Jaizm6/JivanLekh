import {
  type MindMapNode,
  type MindMapSheet,
  makeMindMapId,
} from './types';

export interface MindMapTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  createSheet: () => MindMapSheet;
}

function node(
  text: string,
  opts: Partial<Omit<MindMapNode, 'id' | 'text' | 'children'>> & {
    children?: MindMapNode[];
  } = {}
): MindMapNode {
  return {
    id: makeMindMapId('mm'),
    text,
    ...opts,
    children: opts.children ?? [],
  };
}

export const MIND_MAP_TEMPLATES: MindMapTemplate[] = [
  {
    id: 'classic',
    name: 'Central Idea',
    description: 'Clean radial brainstorming starter',
    category: 'General',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'Central Idea',
      themePreset: 'default',
      edgeStyle: 'curved',
      autoNumbering: false,
      showMiniMap: true,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Central Idea',
        color: '#059669',
        layout: 'balanced',
        children: [
          node('Core Concept', {
            color: '#2563eb',
            side: 'right',
            children: [node('Key detail', { color: '#2563eb' })],
          }),
          node('Next Steps', {
            color: '#d97706',
            side: 'right',
            isTask: true,
          }),
          node('Questions & Risks', {
            color: '#9333ea',
            side: 'left',
            icon: 'question',
            children: [node('Open question', { color: '#9333ea', icon: 'question' })],
          }),
        ],
      },
    }),
  },
  {
    id: 'study-chapter',
    name: 'Study Chapter Map',
    description: 'Concepts, formulas, examples & revision quiz',
    category: 'Study',
    createSheet: () => {
      const conceptsId = makeMindMapId('mm');
      const formulasId = makeMindMapId('mm');
      return {
        id: makeMindMapId('sh'),
        name: 'Chapter Notes',
        themePreset: 'rainbow',
        edgeStyle: 'tapered',
        autoNumbering: true,
        showMiniMap: true,
        relationships: [
          {
            id: makeMindMapId('rel'),
            fromId: conceptsId,
            toId: formulasId,
            label: 'Derived into',
            color: '#f59e0b',
            style: 'dashed',
          },
        ],
        boundaries: [
          {
            id: makeMindMapId('bnd'),
            nodeId: formulasId,
            label: 'Must Memorize',
            color: '#9333ea',
            variant: 'rounded',
          },
        ],
        summaries: [],
        floatingTopics: [],
        root: {
          id: 'root',
          text: 'Chapter Title',
          color: '#059669',
          layout: 'balanced',
          markers: ['🎯'],
          children: [
            {
              id: conceptsId,
              text: 'Core Concepts',
              color: '#2563eb',
              side: 'right',
              children: [
                node('Definition & Why it Matters', { color: '#2563eb', labels: ['Theory'] }),
                node('Key Principle 1', { color: '#2563eb' }),
              ],
            },
            {
              id: formulasId,
              text: 'Key Equations',
              color: '#9333ea',
              side: 'right',
              children: [
                node('Quadratic Formula', {
                  color: '#9333ea',
                  mathFormula: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
                }),
              ],
            },
            node('Solved Examples', {
              color: '#0d9488',
              side: 'left',
              children: [
                node('Example Problem #1', { color: '#0d9488', isTask: true, done: true }),
                node('Practice Problem #2', { color: '#0d9488', isTask: true, done: false }),
              ],
            }),
            node('Exam Checklist', {
              color: '#e11d48',
              side: 'left',
              priority: 1,
              children: [
                node('Solve 5 PYQs', { color: '#e11d48', isTask: true }),
                node('Review flashcards', { color: '#e11d48', isTask: true }),
              ],
            }),
          ],
        },
      };
    },
  },
  {
    id: 'project-timeline',
    name: 'Project Timeline',
    description: 'Chronological milestones & launch phases',
    category: 'Planning',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'Timeline',
      themePreset: 'default',
      edgeStyle: 'curved',
      autoNumbering: false,
      showMiniMap: true,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Product / Project Rollout',
        color: '#059669',
        layout: 'timeline',
        children: [
          node('Phase 1 · Discovery', {
            color: '#2563eb',
            dueDate: 'Week 1',
            children: [
              node('Gather requirements', { color: '#2563eb', isTask: true, done: true }),
              node('Finalize architecture', { color: '#2563eb', isTask: true, done: true }),
            ],
          }),
          node('Phase 2 · Build & Test', {
            color: '#d97706',
            dueDate: 'Week 2-3',
            priority: 1,
            children: [
              node('Core implementation', { color: '#d97706', isTask: true }),
              node('QA & security checks', { color: '#d97706', isTask: true }),
            ],
          }),
          node('Phase 3 · Staging', {
            color: '#9333ea',
            dueDate: 'Week 4',
            children: [
              node('User acceptance test', { color: '#9333ea', isTask: true }),
            ],
          }),
          node('Phase 4 · Go Live', {
            color: '#059669',
            dueDate: 'Week 5',
            markers: ['🚀'],
            children: [
              node('Deploy & monitor', { color: '#059669', isTask: true }),
            ],
          }),
        ],
      },
    }),
  },
  {
    id: 'fishbone-rca',
    name: 'Fishbone Root Cause',
    description: 'Ishikawa 6M cause-and-effect troubleshooting',
    category: 'Analysis',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'Root Cause',
      themePreset: 'dark-neon',
      edgeStyle: 'straight',
      autoNumbering: false,
      showMiniMap: true,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Latency Spike / Outage',
        color: '#e11d48',
        layout: 'fishbone',
        markers: ['⚠️'],
        children: [
          node('Network & ISP', {
            color: '#2563eb',
            children: [
              node('Packet loss on WAN1', { color: '#2563eb' }),
              node('DNS timeout', { color: '#2563eb' }),
            ],
          }),
          node('Firewall & Security', {
            color: '#d97706',
            children: [
              node('IDS inspection CPU 95%', { color: '#d97706' }),
              node('Blocked NAT rule', { color: '#d97706' }),
            ],
          }),
          node('Switches & Wi-Fi', {
            color: '#059669',
            children: [
              node('Broadcast storm VLAN 20', { color: '#059669' }),
              node('AP channel overlap', { color: '#059669' }),
            ],
          }),
          node('Servers & Config', {
            color: '#9333ea',
            children: [
              node('DB connection pool exhausted', { color: '#9333ea' }),
              node('Recent firmware push', { color: '#9333ea' }),
            ],
          }),
        ],
      },
    }),
  },
  {
    id: 'pros-cons-matrix',
    name: 'Pros & Cons / Decision Matrix',
    description: 'Structured comparison table for choices',
    category: 'Decision',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'Comparison',
      themePreset: 'pastel',
      edgeStyle: 'curved',
      autoNumbering: false,
      showMiniMap: false,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Decision Evaluation',
        color: '#0284c7',
        layout: 'matrix',
        children: [
          node('Option A (Recommended)', {
            color: '#059669',
            markers: ['⭐'],
            children: [
              node('Pros: Fast rollout, low cost', { color: '#059669', labels: ['Pro'] }),
              node('Cons: Manual initial setup', { color: '#d97706', labels: ['Con'] }),
              node('Cost: ₹12,000/yr', { color: '#2563eb', labels: ['Budget'] }),
            ],
          }),
          node('Option B (Enterprise)', {
            color: '#9333ea',
            children: [
              node('Pros: Full HA redundancy', { color: '#059669', labels: ['Pro'] }),
              node('Cons: High license renewal', { color: '#e11d48', labels: ['Con'] }),
              node('Cost: ₹85,000/yr', { color: '#2563eb', labels: ['Budget'] }),
            ],
          }),
        ],
      },
    }),
  },
  {
    id: 'brace-breakdown',
    name: 'Brace Map (System Parts)',
    description: 'Whole-to-parts curly brace decomposition',
    category: 'Architecture',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'System Parts',
      themePreset: 'paper',
      edgeStyle: 'curved',
      autoNumbering: true,
      showMiniMap: true,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Enterprise App Stack',
        color: '#1e293b',
        layout: 'brace',
        children: [
          node('Frontend Client', {
            color: '#2563eb',
            children: [
              node('React + TypeScript', { color: '#2563eb' }),
              node('Capacitor Android', { color: '#2563eb' }),
            ],
          }),
          node('Security & Sync', {
            color: '#059669',
            children: [
              node('Google OAuth Scope', { color: '#059669' }),
              node('AES-256-GCM Encryption', { color: '#059669' }),
            ],
          }),
          node('Storage Drives', {
            color: '#d97706',
            children: [
              node('Google Drive appDataFolder', { color: '#d97706' }),
              node('OneDrive & Local JSON', { color: '#d97706' }),
            ],
          }),
        ],
      },
    }),
  },
  {
    id: 'weekly-timetable',
    name: 'Weekly Timetable',
    description: 'Organized study & work blocks by day',
    category: 'Schedule',
    createSheet: () => ({
      id: makeMindMapId('sh'),
      name: 'Weekly Plan',
      themePreset: 'rainbow',
      edgeStyle: 'elbow',
      autoNumbering: false,
      showMiniMap: true,
      relationships: [],
      boundaries: [],
      summaries: [],
      floatingTopics: [],
      root: {
        id: 'root',
        text: 'Weekly Routine',
        color: '#059669',
        layout: 'down',
        markers: ['📅'],
        children: [
          node('Mon – Tue', {
            color: '#2563eb',
            children: [
              node('Deep Work / Labs', { color: '#2563eb', isTask: true }),
              node('Firewall Audit', { color: '#2563eb', isTask: true }),
            ],
          }),
          node('Wed – Thu', {
            color: '#d97706',
            children: [
              node('Review & Documentation', { color: '#d97706', isTask: true }),
              node('Team Sync', { color: '#d97706', isTask: true }),
            ],
          }),
          node('Fri – Sun', {
            color: '#9333ea',
            children: [
              node('Mock Drills & Revision', { color: '#9333ea', isTask: true }),
              node('Rest & Recharge', { color: '#9333ea', isTask: true }),
            ],
          }),
        ],
      },
    }),
  },
];

/**
 * Convert a MindMapSheet into clean structured Markdown blocks so the user can convert
 * a Mind Map directly into normal JivanLekh Note blocks!
 */
export function convertMindMapSheetToMarkdown(sheet: MindMapSheet): string {
  const lines: string[] = [];
  const walk = (n: MindMapNode, depth: number) => {
    const cleanText = (n.text || 'Untitled').replace(/\s+/g, ' ').trim();
    const linkSuffix = n.linkUrl ? ` ([Link](${n.linkUrl}))` : '';
    const tagSuffix = n.labels?.length ? ` \`${n.labels.join('` `')}\`` : '';
    const priorityPrefix = n.priority ? `[P${n.priority}] ` : '';

    if (depth === 0) {
      lines.push(`# ${cleanText}${linkSuffix}`);
    } else if (depth === 1) {
      lines.push('');
      lines.push(`## ${priorityPrefix}${cleanText}${tagSuffix}${linkSuffix}`);
    } else if (depth === 2 && !n.isTask) {
      lines.push(`### ${priorityPrefix}${cleanText}${tagSuffix}${linkSuffix}`);
    } else {
      const indent = '  '.repeat(Math.max(0, depth - (n.isTask ? 2 : 3)));
      if (n.isTask) {
        lines.push(`${indent}- [${n.done ? 'x' : ' '}] ${priorityPrefix}${cleanText}${tagSuffix}${linkSuffix}`);
      } else {
        lines.push(`${indent}- ${priorityPrefix}${cleanText}${tagSuffix}${linkSuffix}`);
      }
    }

    if (n.note?.trim()) {
      lines.push(`> ${n.note.trim()}`);
    }
    if (n.mathFormula?.trim()) {
      lines.push(`$$\n${n.mathFormula.trim()}\n$$`);
    }
    if (n.callout?.text?.trim()) {
      lines.push(`> [!TIP] ${n.callout.text.trim()}`);
    }
    for (const ch of n.children) {
      walk(ch, depth + 1);
    }
  };

  walk(sheet.root, 0);

  if (sheet.floatingTopics.length > 0) {
    lines.push('');
    lines.push('## Floating Notes');
    sheet.floatingTopics.forEach((ft) => {
      lines.push(`- ${ft.text || 'Floating note'}`);
    });
  }

  return lines.join('\n').trim();
}

/**
 * Convert plain Markdown headings & lists (from current Note) into a structured MindMapNode tree.
 */
export function convertMarkdownToMindMapTree(
  markdown: string,
  fallbackTitle = 'Note Mind Map'
): MindMapNode {
  const palette = ['#2563eb', '#d97706', '#9333ea', '#059669', '#e11d48', '#0d9488'];
  const root: MindMapNode = {
    id: 'root',
    text: fallbackTitle.trim() || 'Note Mind Map',
    color: '#059669',
    layout: 'balanced',
    children: [],
  };

  const lines = (markdown || '')
    .replace(/:::(?:mindmap|canvas|sketch|chart|mermaid|network|voice|video|tabs|include)\b[\s\S]*?:::/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .split('\n');

  let currentH1: MindMapNode | null = null;
  let currentH2: MindMapNode | null = null;
  let currentH3: MindMapNode | null = null;
  let branchIdx = 0;

  const stripMd = (s: string) =>
    s
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/[*_`~]/g, '')
      .trim();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1) {
      const title = stripMd(h1[1]);
      if (!root.text || root.text === 'Note Mind Map' || root.text === fallbackTitle) {
        root.text = title;
      } else {
        const bColor = palette[branchIdx % palette.length];
        const b = node(title, {
          color: bColor,
          side: branchIdx % 2 === 0 ? 'right' : 'left',
        });
        branchIdx++;
        root.children.push(b);
        currentH1 = b;
        currentH2 = null;
        currentH3 = null;
      }
      continue;
    }

    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      const bColor = palette[branchIdx % palette.length];
      const b = node(stripMd(h2[1]), {
        color: bColor,
        side: branchIdx % 2 === 0 ? 'right' : 'left',
      });
      branchIdx++;
      (currentH1 ?? root).children.push(b);
      currentH2 = b;
      currentH3 = null;
      continue;
    }

    const h3 = /^###{1,3}\s+(.+)$/.exec(line);
    if (h3) {
      const parent = currentH2 ?? currentH1 ?? root;
      const c = node(stripMd(h3[1]), {
        color: parent.color || palette[branchIdx % palette.length],
        side: parent.side,
      });
      parent.children.push(c);
      currentH3 = c;
      continue;
    }

    const todo = /^-\s+\[( |x|X)\]\s*(.+)$/.exec(line);
    if (todo) {
      const parent = currentH3 ?? currentH2 ?? currentH1 ?? root;
      const color =
        parent.id === 'root' ? palette[branchIdx % palette.length] : parent.color;
      if (parent.id === 'root') branchIdx++;
      parent.children.push(
        node(stripMd(todo[2]), {
          color,
          isTask: true,
          done: todo[1].toLowerCase() === 'x',
          side: parent.id === 'root' ? (branchIdx % 2 === 0 ? 'right' : 'left') : parent.side,
        })
      );
      continue;
    }

    const bullet = /^(?:-|\*|\d+\.)\s+(.+)$/.exec(line);
    if (bullet) {
      const parent = currentH3 ?? currentH2 ?? currentH1 ?? root;
      const color =
        parent.id === 'root' ? palette[branchIdx % palette.length] : parent.color;
      if (parent.id === 'root') branchIdx++;
      parent.children.push(
        node(stripMd(bullet[1]), {
          color,
          side: parent.id === 'root' ? (branchIdx % 2 === 0 ? 'right' : 'left') : parent.side,
        })
      );
    }
  }

  if (root.children.length === 0) {
    // Seed with plain paragraphs if no headings/lists found
    const paras = lines
      .map((l) => stripMd(l))
      .filter((l) => l.length > 0)
      .slice(0, 6);
    paras.forEach((p, idx) => {
      root.children.push(
        node(p.slice(0, 80), {
          color: palette[idx % palette.length],
          side: idx % 2 === 0 ? 'right' : 'left',
        })
      );
    });
  }

  return root;
}
