import type { AttachmentMeta } from '../types/jivanlekh';

export interface NoteSizeBreakdown {
  totalBytes: number;
  textBytes: number;
  imageBytes: number;
  drawingBytes: number;
  otherAttachmentBytes: number;
}

const DRAWING_FENCE_RX =
  /:::(?:canvas|sketch|mermaid|flowchart|mindmap|chart|network)\b[^\n]*\n[\s\S]*?\n:::/g;
const DATA_IMAGE_RX = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g;

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(text: string): number {
  if (!text) return 0;
  return utf8Encoder ? utf8Encoder.encode(text).length : text.length;
}

export function formatNoteBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) {
    return `${Math.round(safe)} B`;
  }
  const kb = safe / 1024;
  if (kb < 1024) {
    return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function computeNoteSizeBreakdown(input: {
  title?: string;
  content?: string;
  attachments?: readonly AttachmentMeta[];
}): NoteSizeBreakdown {
  const title = input.title || '';
  const content = input.content || '';
  const titleBytes = utf8ByteLength(title);
  const totalContentBytes = utf8ByteLength(content);

  let drawingBytes = 0;
  let inlineImageBytes = 0;

  if (content.includes(':::')) {
    DRAWING_FENCE_RX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = DRAWING_FENCE_RX.exec(content)) !== null) {
      const blockStr = match[0];
      const blockTotal = utf8ByteLength(blockStr);
      let embeddedImgBytes = 0;
      if (blockStr.includes('data:image/')) {
        DATA_IMAGE_RX.lastIndex = 0;
        let imgMatch: RegExpExecArray | null;
        while ((imgMatch = DATA_IMAGE_RX.exec(blockStr)) !== null) {
          embeddedImgBytes += utf8ByteLength(imgMatch[0]);
        }
      }
      drawingBytes += Math.max(0, blockTotal - embeddedImgBytes);
      inlineImageBytes += embeddedImgBytes;
    }
  }

  // Also count inline markdown data:image/... URLs outside drawing fences
  if (content.includes('data:image/')) {
    const contentWithoutDrawings = content.includes(':::')
      ? content.replace(DRAWING_FENCE_RX, '')
      : content;
    if (contentWithoutDrawings.includes('data:image/')) {
      DATA_IMAGE_RX.lastIndex = 0;
      let imgMatch: RegExpExecArray | null;
      while ((imgMatch = DATA_IMAGE_RX.exec(contentWithoutDrawings)) !== null) {
        inlineImageBytes += utf8ByteLength(imgMatch[0]);
      }
    }
  }

  const textBytes = titleBytes + Math.max(0, totalContentBytes - drawingBytes - inlineImageBytes);

  let attachmentImageBytes = 0;
  let otherAttachmentBytes = 0;
  if (Array.isArray(input.attachments)) {
    for (const att of input.attachments) {
      if (!att || att.deletedAt) continue;
      const isImage =
        (att.mimeType || '').startsWith('image/') ||
        Boolean(att.dataUrl && att.dataUrl.startsWith('data:image/'));
      const attBytes =
        typeof att.size === 'number' && att.size > 0
          ? att.size
          : att.dataUrl
            ? Math.floor((att.dataUrl.length * 3) / 4)
            : 0;
      if (attBytes <= 0) continue;
      if (isImage) {
        attachmentImageBytes += attBytes;
      } else {
        otherAttachmentBytes += attBytes;
      }
    }
  }

  const imageBytes = inlineImageBytes + attachmentImageBytes;
  const totalBytes = textBytes + imageBytes + drawingBytes + otherAttachmentBytes;

  return {
    totalBytes,
    textBytes,
    imageBytes,
    drawingBytes,
    otherAttachmentBytes,
  };
}
