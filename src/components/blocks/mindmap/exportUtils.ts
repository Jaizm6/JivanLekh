import {
  type ComputedLayout,
  type LayoutEdge,
  buildEdgeSvgPath,
  buildRelationshipPath,
  computeHierarchicalNumbers,
  computeMindMapLayout,
} from './layouts';
import {
  type MindMapLayoutMode,
  type MindMapNode,
  type MindMapSheet,
} from './types';

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function serializeTreeToMarkdown(node: MindMapNode, depth = 0): string {
  const indent = '  '.repeat(depth);
  const prefix = node.isTask ? (node.done ? '[x] ' : '[ ] ') : '';
  const noteSuffix = node.note?.trim() ? ` — ${node.note.trim()}` : '';
  const lines = [`${indent}- ${prefix}${node.text || 'Untitled'}${noteSuffix}`];
  for (const ch of node.children) {
    lines.push(serializeTreeToMarkdown(ch, depth + 1));
  }
  return lines.join('\n');
}

export function buildMindMapSvgString(
  sheet: MindMapSheet,
  currentRoot: MindMapNode,
  layoutMode: MindMapLayoutMode,
  currentLayout: ComputedLayout
): string {
  const activeMode =
    layoutMode === 'outline' || layoutMode === 'matrix' ? 'balanced' : layoutMode;
  const activeLayout =
    layoutMode === 'outline' || layoutMode === 'matrix'
      ? computeMindMapLayout(currentRoot, activeMode, sheet)
      : currentLayout;

  const pad = 44;
  const b = activeLayout.bounds;
  const w = Math.max(320, Math.round(b.width + pad * 2));
  const h = Math.max(220, Math.round(b.height + pad * 2));
  const ox = -b.minX + pad;
  const oy = -b.minY + pad;
  const edgeStyle = sheet.edgeStyle || 'curved';
  const numbersMap = sheet.autoNumbering
    ? computeHierarchicalNumbers(currentRoot)
    : new Map<string, string>();

  const boundaryXml = activeLayout.boundaries
    .map((bnd) => {
      const rx = bnd.x + ox;
      const ry = bnd.y + oy;
      const color = escapeXml(bnd.boundary.color || '#0284c7');
      const lbl = bnd.boundary.label
        ? `<text x="${rx + 12}" y="${ry + 16}" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${color}">${escapeXml(bnd.boundary.label)}</text>`
        : '';
      return `<g>
  <rect x="${rx}" y="${ry}" width="${bnd.w}" height="${bnd.h}" rx="${bnd.boundary.variant === 'cloud' ? 24 : 14}" fill="${color}" fill-opacity="0.08" stroke="${color}" stroke-width="1.5" stroke-dasharray="6 4" />
  ${lbl}
</g>`;
    })
    .join('\n');

  const spineXml = activeLayout.timelineSpine
    ? `<line x1="${activeLayout.timelineSpine.x1 + ox}" y1="${activeLayout.timelineSpine.y1 + oy}" x2="${activeLayout.timelineSpine.x2 + ox}" y2="${activeLayout.timelineSpine.y2 + oy}" stroke="#059669" stroke-width="3" stroke-linecap="round" />`
    : activeLayout.fishboneSpine
      ? `<line x1="${activeLayout.fishboneSpine.x1 + ox}" y1="${activeLayout.fishboneSpine.y1 + oy}" x2="${activeLayout.fishboneSpine.x2 + ox}" y2="${activeLayout.fishboneSpine.y2 + oy}" stroke="#475569" stroke-width="3" stroke-linecap="round" />`
      : '';

  const edgePaths = activeLayout.edges
    .map((e) => {
      const shifted: LayoutEdge = {
        ...e,
        sx: e.sx + ox,
        sy: e.sy + oy,
        tx: e.tx + ox,
        ty: e.ty + oy,
      };
      const pathRes = buildEdgeSvgPath(shifted, edgeStyle);
      if (pathRes.filled) {
        return `<path d="${pathRes.d}" fill="${escapeXml(e.color)}" fill-opacity="0.72" />`;
      }
      return `<path d="${pathRes.d}" fill="none" stroke="${escapeXml(
        e.color
      )}" stroke-opacity="0.75" stroke-width="${e.depth === 0 ? 2.5 : 1.75}" stroke-linecap="round" />`;
    })
    .join('\n  ');

  const summaryXml = activeLayout.summaries
    .map((s) => {
      const lbl = escapeXml(s.summary.text || 'Summary');
      const color = escapeXml(s.summary.color || '#7c3aed');
      const anchor = s.side === 'left' ? 'end' : 'start';
      return `<g transform="translate(${ox}, ${oy})">
  <path d="${s.bracketPath}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" />
  <text x="${s.labelX}" y="${s.labelY + 4}" text-anchor="${anchor}" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="${color}">${lbl}</text>
</g>`;
    })
    .join('\n');

  const nodeMap = new Map(activeLayout.nodes.map((n) => [n.node.id, n]));
  const relXml = sheet.relationships
    .map((rel) => {
      const from = nodeMap.get(rel.fromId);
      const to = nodeMap.get(rel.toId);
      if (!from || !to) return '';
      const rPath = buildRelationshipPath(from, to);
      const col = escapeXml(rel.color || '#f59e0b');
      const dash =
        rel.style === 'solid'
          ? ''
          : rel.style === 'dotted'
            ? 'stroke-dasharray="2 5"'
            : 'stroke-dasharray="6 4"';
      const lbl = rel.label
        ? `<text x="${rPath.mx + ox}" y="${rPath.my + oy - 4}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10.5" font-weight="600" fill="${col}">${escapeXml(rel.label)}</text>`
        : '';
      return `<g>
  <path transform="translate(${ox}, ${oy})" d="${rPath.d}" fill="none" stroke="${col}" stroke-width="1.8" ${dash} marker-end="url(#mm-arrow)" />
  ${lbl}
</g>`;
    })
    .join('\n');

  const nodeRects = activeLayout.nodes
    .map((pn) => {
      const rx = pn.x + ox;
      const ry = pn.y + oy;
      const accent = pn.node.color || '#059669';
      const fill = pn.depth === 0 ? accent : '#ffffff';
      const stroke = accent;
      const textFill = pn.depth === 0 ? '#ffffff' : '#0f172a';
      const numStr = sheet.autoNumbering ? numbersMap.get(pn.node.id) : undefined;
      const rawFirstLine = (pn.node.text || 'Idea').split('\n')[0];
      const label = escapeXml(numStr ? `${numStr}. ${rawFirstLine}` : rawFirstLine);
      const radius = pn.node.shape === 'pill' ? pn.h / 2 : pn.node.shape === 'cloud' ? 20 : 10;
      return `<g>
    <rect x="${rx}" y="${ry}" width="${pn.w}" height="${pn.h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${
        pn.depth === 0 ? 2 : 1.5
      }" ${pn.isFloating ? 'stroke-dasharray="4 3"' : ''} />
    <text x="${rx + pn.w / 2}" y="${
        ry + pn.h / 2 + 4
      }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${
        pn.depth === 0 ? 13 : 12
      }" font-weight="${pn.depth === 0 ? 700 : 500}" fill="${textFill}">${label}</text>
  </g>`;
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <marker id="mm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#f59e0b" />
    </marker>
  </defs>
  <rect width="100%" height="100%" fill="#f8fafc" />
  ${boundaryXml}
  ${spineXml}
  ${edgePaths}
  ${summaryXml}
  ${relXml}
  ${nodeRects}
</svg>`;
}

export function downloadSvgFile(svgContent: string, filenamePrefix = 'mindmap') {
  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${Date.now()}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadPngFromSvg(
  svgContent: string,
  filenamePrefix = 'mindmap'
): Promise<boolean> {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgContent, 'image/svg+xml');
    const svgEl = doc.documentElement;
    const width = Number(svgEl.getAttribute('width') || 1200);
    const height = Number(svgEl.getAttribute('height') || 800);

    const svgBlob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(4096, width * scale);
        canvas.height = Math.min(4096, height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(canvas.width / width, canvas.height / height);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);

        canvas.toBlob((pngBlob) => {
          if (!pngBlob) {
            reject(new Error('PNG encode failed'));
            return;
          }
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `${filenamePrefix}-${Date.now()}.png`;
          a.click();
          URL.revokeObjectURL(pngUrl);
          resolve();
        }, 'image/png');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('SVG image decode failed'));
      };
      img.src = url;
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Triggers clean print-to-PDF dialog using a hidden same-origin iframe (avoids popup blockers & window.open).
 */
export function printSvgAsPdf(svgContent: string, title = 'JivanLekh Mind Map') {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
<title>${escapeXml(title)}</title>
<style>
  @page { size: landscape; margin: 12mm; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; }
  .hdr { font-size: 14px; font-weight: 700; margin-bottom: 10px; }
  svg { width: 100%; height: auto; max-height: 90vh; display: block; }
</style>
</head>
<body>
  <div class="hdr">${escapeXml(title)}</div>
  ${svgContent}
</body>
</html>`);
  doc.close();
  window.setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    window.setTimeout(() => iframe.remove(), 1200);
  }, 200);
}
