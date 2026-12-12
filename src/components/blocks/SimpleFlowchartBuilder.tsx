import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ChevronDown,
  Code2,
  GitBranch,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';

export type EasyNodeShape = 'box' | 'diamond' | 'round' | 'circle';

export interface EasyFlowNode {
  id: string;
  label: string;
  shape: EasyNodeShape;
}

export interface EasyFlowEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface EasyFlowState {
  direction: 'LR' | 'TD';
  nodes: EasyFlowNode[];
  edges: EasyFlowEdge[];
}

export const EASY_FLOW_TEMPLATES: Array<{
  id: string;
  label: string;
  description: string;
  state: EasyFlowState;
}> = [
  {
    id: 'process',
    label: 'Simple Steps',
    description: 'Start → Step 1 → Step 2 → Finish',
    state: {
      direction: 'LR',
      nodes: [
        { id: 'S1', label: 'Start', shape: 'round' },
        { id: 'S2', label: 'Gather Info', shape: 'box' },
        { id: 'S3', label: 'Do Work', shape: 'box' },
        { id: 'S4', label: 'Finish', shape: 'round' },
      ],
      edges: [
        { id: 'e1', from: 'S1', to: 'S2', label: '' },
        { id: 'e2', from: 'S2', to: 'S3', label: 'Next' },
        { id: 'e3', from: 'S3', to: 'S4', label: 'Done' },
      ],
    },
  },
  {
    id: 'decision',
    label: 'Yes / No Choice',
    description: 'Ask a question and split into Yes or No paths',
    state: {
      direction: 'LR',
      nodes: [
        { id: 'S1', label: 'Start', shape: 'round' },
        { id: 'S2', label: 'Approved?', shape: 'diamond' },
        { id: 'S3', label: 'Proceed', shape: 'box' },
        { id: 'S4', label: 'Revise', shape: 'box' },
      ],
      edges: [
        { id: 'e1', from: 'S1', to: 'S2', label: '' },
        { id: 'e2', from: 'S2', to: 'S3', label: 'Yes' },
        { id: 'e3', from: 'S2', to: 'S4', label: 'No' },
      ],
    },
  },
  {
    id: 'loop',
    label: 'Review Loop',
    description: 'Create → Check → Improve or Publish',
    state: {
      direction: 'TD',
      nodes: [
        { id: 'S1', label: 'Draft', shape: 'round' },
        { id: 'S2', label: 'Looks Good?', shape: 'diamond' },
        { id: 'S3', label: 'Fix Issues', shape: 'box' },
        { id: 'S4', label: 'Publish', shape: 'round' },
      ],
      edges: [
        { id: 'e1', from: 'S1', to: 'S2', label: '' },
        { id: 'e2', from: 'S2', to: 'S4', label: 'Yes' },
        { id: 'e3', from: 'S2', to: 'S3', label: 'No' },
        { id: 'e4', from: 'S3', to: 'S2', label: 'Retry' },
      ],
    },
  },
];

export function parseMermaidToEasyFlow(source: string): EasyFlowState {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  let direction: 'LR' | 'TD' = 'LR';
  const nodeMap = new Map<string, EasyFlowNode>();
  const edges: EasyFlowEdge[] = [];

  const registerToken = (rawToken: string): string => {
    const cleaned = rawToken.trim();
    const m = cleaned.match(
      /^([a-zA-Z0-9_]+)\s*(?:\(\(([^)]+)\)\)|\[([^\]]+)\]|[(]([^)]+)[)]|\{([^}]+)\})?$/
    );
    if (m) {
      const id = m[1];
      const lbl = (m[2] || m[3] || m[4] || m[5] || '').trim();
      const shape: EasyNodeShape = m[2]
        ? 'circle'
        : m[5]
          ? 'diamond'
          : m[4]
            ? 'round'
            : 'box';
      const existing = nodeMap.get(id);
      if (lbl || !existing) {
        nodeMap.set(id, {
          id,
          label: lbl || existing?.label || id,
          shape: lbl ? shape : existing?.shape || 'box',
        });
      }
      return id;
    }
    const safeId = cleaned.replace(/[^a-zA-Z0-9_]/g, '_') || `S${nodeMap.size + 1}`;
    if (!nodeMap.has(safeId)) {
      nodeMap.set(safeId, { id: safeId, label: cleaned, shape: 'box' });
    }
    return safeId;
  };

  for (const line of lines) {
    const dirMatch = line.match(/^(?:graph|flowchart)\s+(LR|RL|TD|TB|BT)/i);
    if (dirMatch) {
      const d = dirMatch[1].toUpperCase();
      direction = d === 'TD' || d === 'TB' || d === 'BT' ? 'TD' : 'LR';
      continue;
    }
    const edgeMatch = line.match(
      /^(.+?)\s*(?:-->|---|-\.->|==>)\s*(?:\|([^|]+)\|\s*)?(.+)$/
    );
    if (edgeMatch) {
      const from = registerToken(edgeMatch[1]);
      const label = (edgeMatch[2] || '').trim();
      const to = registerToken(edgeMatch[3]);
      edges.push({
        id: `e_${edges.length + 1}`,
        from,
        to,
        label,
      });
    } else {
      registerToken(line);
    }
  }

  const nodes = Array.from(nodeMap.values());
  if (nodes.length === 0) {
    return {
      direction,
      nodes: EASY_FLOW_TEMPLATES[0].state.nodes.map((n) => ({ ...n })),
      edges: EASY_FLOW_TEMPLATES[0].state.edges.map((e) => ({ ...e })),
    };
  }
  return { direction, nodes, edges };
}

function sanitizeMermaidText(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[\[\]{}()|<>]/g, '').trim();
  return cleaned || fallback;
}

function formatMermaidToken(node: EasyFlowNode): string {
  const label = sanitizeMermaidText(node.label, node.id);
  if (node.shape === 'diamond') return `${node.id}{${label}}`;
  if (node.shape === 'round') return `${node.id}(${label})`;
  if (node.shape === 'circle') return `${node.id}((${label}))`;
  return `${node.id}[${label}]`;
}

export function serializeEasyFlowToMermaid(state: EasyFlowState): string {
  const lines: string[] = [`graph ${state.direction}`];
  const defined = new Set<string>();
  const nodeById = new Map(state.nodes.map((n) => [n.id, n]));

  const emitNode = (id: string) => {
    const node = nodeById.get(id);
    if (!node) return id;
    if (!defined.has(id)) {
      defined.add(id);
      return formatMermaidToken(node);
    }
    return id;
  };

  for (const edge of state.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) continue;
    const fromTok = emitNode(edge.from);
    const toTok = emitNode(edge.to);
    const lbl = sanitizeMermaidText(edge.label, '');
    if (lbl) {
      lines.push(`  ${fromTok} -->|${lbl}| ${toTok}`);
    } else {
      lines.push(`  ${fromTok} --> ${toTok}`);
    }
  }

  for (const n of state.nodes) {
    if (!defined.has(n.id)) {
      lines.push(`  ${formatMermaidToken(n)}`);
    }
  }

  return lines.join('\n');
}

const SHAPE_OPTIONS: Array<{ id: EasyNodeShape; label: string; glyph: string }> = [
  { id: 'box', label: 'Step', glyph: '▭' },
  { id: 'diamond', label: 'Question', glyph: '◇' },
  { id: 'round', label: 'Start / End', glyph: '▢' },
  { id: 'circle', label: 'Hub', glyph: '○' },
];

export function SimpleFlowchartBuilder({
  value,
  onChange,
  compact = false,
  actionButton,
}: {
  value: string;
  onChange: (nextDsl: string) => void;
  compact?: boolean;
  actionButton?: React.ReactNode;
}) {
  const [showRawCode, setShowRawCode] = useState(false);

  const flow = useMemo(() => parseMermaidToEasyFlow(value), [value]);

  const commitFlow = (next: EasyFlowState) => {
    onChange(serializeEasyFlowToMermaid(next));
  };

  const makeNextNodeId = (nodes: EasyFlowNode[]) => {
    let idx = nodes.length + 1;
    const used = new Set(nodes.map((n) => n.id));
    while (used.has(`S${idx}`)) idx += 1;
    return `S${idx}`;
  };

  const addStep = (connectFromLast = true) => {
    const newId = makeNextNodeId(flow.nodes);
    const prev = flow.nodes[flow.nodes.length - 1];
    const nextNodes: EasyFlowNode[] = [
      ...flow.nodes,
      { id: newId, label: `Step ${flow.nodes.length + 1}`, shape: 'box' },
    ];
    const nextEdges: EasyFlowEdge[] = [...flow.edges];
    if (connectFromLast && prev) {
      nextEdges.push({
        id: `e_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        from: prev.id,
        to: newId,
        label: prev.shape === 'diamond' ? 'Yes' : '',
      });
    }
    commitFlow({ ...flow, nodes: nextNodes, edges: nextEdges });
  };

  const addYesNoBranches = (sourceId: string) => {
    const src = flow.nodes.find((n) => n.id === sourceId);
    if (!src) return;
    const yesId = makeNextNodeId(flow.nodes);
    const updatedSrcNodes = flow.nodes.map((n) =>
      n.id === sourceId ? { ...n, shape: 'diamond' as const } : n
    );
    const noId = makeNextNodeId([
      ...updatedSrcNodes,
      { id: yesId, label: 'If Yes', shape: 'box' },
    ]);
    const nextNodes: EasyFlowNode[] = [
      ...updatedSrcNodes,
      { id: yesId, label: 'If Yes', shape: 'box' },
      { id: noId, label: 'If No', shape: 'box' },
    ];
    const nextEdges: EasyFlowEdge[] = [
      ...flow.edges,
      { id: `e_y_${Date.now()}`, from: sourceId, to: yesId, label: 'Yes' },
      { id: `e_n_${Date.now() + 1}`, from: sourceId, to: noId, label: 'No' },
    ];
    commitFlow({ ...flow, nodes: nextNodes, edges: nextEdges });
  };

  return (
    <div className="space-y-2.5 text-xs">
      {/* Quick Starter Presets + Direction Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          {EASY_FLOW_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              title={tpl.description}
              onClick={() => commitFlow(tpl.state)}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-teal-400 hover:bg-teal-50/70 dark:hover:bg-teal-950/40 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <Sparkles className="w-2.5 h-2.5 text-teal-600" />
              <span>{tpl.label}</span>
            </button>
          ))}
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5 text-[10.5px] font-semibold">
          <button
            type="button"
            onClick={() => commitFlow({ ...flow, direction: 'LR' })}
            className={`h-5.5 px-2 rounded-md inline-flex items-center gap-1 transition-colors ${
              flow.direction === 'LR'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs'
                : 'text-slate-500'
            }`}
          >
            <ArrowRight className="w-3 h-3" />
            <span>Left→Right</span>
          </button>
          <button
            type="button"
            onClick={() => commitFlow({ ...flow, direction: 'TD' })}
            className={`h-5.5 px-2 rounded-md inline-flex items-center gap-1 transition-colors ${
              flow.direction === 'TD'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs'
                : 'text-slate-500'
            }`}
          >
            <ArrowDown className="w-3 h-3" />
            <span>Top↓Down</span>
          </button>
        </div>
      </div>

      {/* 1. Steps / Boxes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            1. Your Steps &amp; Questions ({flow.nodes.length})
          </span>
          <button
            type="button"
            onClick={() => addStep(true)}
            className="h-6 px-2 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-[10.5px] font-semibold inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            <span>Add Step</span>
          </button>
        </div>

        <div
          className={`space-y-1 overflow-y-auto pr-0.5 ${
            compact ? 'max-h-36' : 'max-h-48'
          }`}
        >
          {flow.nodes.map((node, idx) => (
            <div
              key={node.id}
              className="flex items-center gap-1.5 p-1 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40"
            >
              <span className="w-5 h-5 rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <input
                type="text"
                value={node.label}
                onChange={(e) => {
                  const val = e.target.value;
                  commitFlow({
                    ...flow,
                    nodes: flow.nodes.map((n) =>
                      n.id === node.id ? { ...n, label: val } : n
                    ),
                  });
                }}
                placeholder={`Step ${idx + 1} text...`}
                className="flex-1 min-w-0 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-teal-500"
              />
              <select
                value={node.shape}
                title="Step shape"
                onChange={(e) => {
                  const shape = e.target.value as EasyNodeShape;
                  commitFlow({
                    ...flow,
                    nodes: flow.nodes.map((n) =>
                      n.id === node.id ? { ...n, shape } : n
                    ),
                  });
                }}
                className="h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 outline-none"
              >
                {SHAPE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.glyph} {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                title="Split this step into Yes / No branches"
                onClick={() => addYesNoBranches(node.id)}
                className="h-7 px-1.5 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 text-[10px] font-bold inline-flex items-center gap-0.5 shrink-0"
              >
                <GitBranch className="w-3 h-3" />
                <span className="hidden sm:inline">Yes/No</span>
              </button>
              {flow.nodes.length > 1 && (
                <button
                  type="button"
                  title="Remove step"
                  onClick={() => {
                    commitFlow({
                      ...flow,
                      nodes: flow.nodes.filter((n) => n.id !== node.id),
                      edges: flow.edges.filter(
                        (edge) => edge.from !== node.id && edge.to !== node.id
                      ),
                    });
                  }}
                  className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 2. Arrows / Connections */}
      <div className="space-y-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            2. Arrows Connecting Steps ({flow.edges.length})
          </span>
          {flow.nodes.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                const from = flow.nodes[0].id;
                const to = flow.nodes[flow.nodes.length - 1].id;
                commitFlow({
                  ...flow,
                  edges: [
                    ...flow.edges,
                    { id: `e_${Date.now()}`, from, to, label: '' },
                  ],
                });
              }}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Add Arrow</span>
            </button>
          )}
        </div>

        <div
          className={`space-y-1 overflow-y-auto pr-0.5 ${
            compact ? 'max-h-28' : 'max-h-40'
          }`}
        >
          {flow.edges.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic py-1">
              No arrows yet — click &quot;Add Arrow&quot; to connect two steps.
            </p>
          ) : (
            flow.edges.map((edge) => (
              <div
                key={edge.id}
                className="grid grid-cols-[minmax(0,1fr)_auto_74px_auto_minmax(0,1fr)_auto] items-center gap-1 p-1 rounded-lg bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70"
              >
                <select
                  value={edge.from}
                  onChange={(e) => {
                    const from = e.target.value;
                    commitFlow({
                      ...flow,
                      edges: flow.edges.map((item) =>
                        item.id === edge.id ? { ...item, from } : item
                      ),
                    });
                  }}
                  className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate"
                >
                  {flow.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label || n.id}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400 text-[10px]">→</span>
                <input
                  type="text"
                  value={edge.label}
                  onChange={(e) => {
                    const label = e.target.value;
                    commitFlow({
                      ...flow,
                      edges: flow.edges.map((item) =>
                        item.id === edge.id ? { ...item, label } : item
                      ),
                    });
                  }}
                  placeholder="Label..."
                  title="Optional arrow label (e.g. Yes, No, Done)"
                  className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px] text-center text-slate-700 dark:text-slate-200 outline-none focus:border-teal-500"
                />
                <span className="text-slate-400 text-[10px]">→</span>
                <select
                  value={edge.to}
                  onChange={(e) => {
                    const to = e.target.value;
                    commitFlow({
                      ...flow,
                      edges: flow.edges.map((item) =>
                        item.id === edge.id ? { ...item, to } : item
                      ),
                    });
                  }}
                  className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate"
                >
                  {flow.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label || n.id}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  title="Delete arrow"
                  onClick={() =>
                    commitFlow({
                      ...flow,
                      edges: flow.edges.filter((item) => item.id !== edge.id),
                    })
                  }
                  className="w-6 h-6 rounded text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Footer: Optional Advanced Code Toggle + Caller Action Button */}
      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowRawCode((v) => !v)}
          className="h-7 px-2 rounded-lg text-[10.5px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
        >
          <Code2 className="w-3 h-3" />
          <span>{showRawCode ? 'Hide Code' : 'Advanced Code'}</span>
          <ChevronDown
            className={`w-3 h-3 transition-transform ${
              showRawCode ? 'rotate-180' : ''
            }`}
          />
        </button>

        {actionButton}
      </div>

      {showRawCode && (
        <textarea
          rows={4}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="graph LR&#10;  S1[Start] --> S2{Question?}&#10;  S2 -->|Yes| S3[Done]"
          className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-200 outline-none focus:border-teal-500"
        />
      )}
    </div>
  );
}
