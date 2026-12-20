import React, { useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Film,
  Link2,
  Pencil,
  Play,
  Upload,
  Video,
  X,
} from 'lucide-react';

export type VideoWidthSize = 'sm' | 'md' | 'full';

export interface VideoEmbedData {
  url: string;
  caption?: string;
  size?: VideoWidthSize;
}

export interface ParsedVideoSource {
  provider: 'youtube' | 'vimeo' | 'loom' | 'dailymotion' | 'direct';
  providerLabel: string;
  embedUrl: string;
  originalUrl: string;
}

function parseYouTubeTimestamp(raw: string | null): number | null {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i.exec(raw.trim());
  if (!match) return null;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : null;
}

export function parseVideoUrl(rawUrl: string): ParsedVideoSource | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Local uploaded video (data:video/... or blob:...)
  if (/^(data:video\/[a-z0-9.+-]+;base64,|blob:https?:\/\/)/i.test(trimmed)) {
    return {
      provider: 'direct',
      providerLabel: 'Local Video',
      embedUrl: trimmed,
      originalUrl: trimmed,
    };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/|$)/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  const pathParts = parsed.pathname.split('/').filter(Boolean);

  // YouTube (youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/, youtube.com/live/)
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = pathParts[0] || null;
    } else if (pathParts[0] === 'watch') {
      videoId = parsed.searchParams.get('v');
    } else if (
      pathParts[0] === 'embed' ||
      pathParts[0] === 'shorts' ||
      pathParts[0] === 'live'
    ) {
      videoId = pathParts[1] || null;
    }
    if (videoId && /^[a-zA-Z0-9_-]{6,15}$/.test(videoId)) {
      const startSec =
        parseYouTubeTimestamp(parsed.searchParams.get('t')) ??
        parseYouTubeTimestamp(parsed.searchParams.get('start'));
      const query = startSec ? `?start=${startSec}&rel=0` : '?rel=0';
      return {
        provider: 'youtube',
        providerLabel: 'YouTube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}${query}`,
        originalUrl: parsed.toString(),
      };
    }
  }

  // Vimeo (vimeo.com/123456789, player.vimeo.com/video/123456789)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const idPart =
      host === 'player.vimeo.com' && pathParts[0] === 'video'
        ? pathParts[1]
        : pathParts.find((p) => /^\d{6,12}$/.test(p));
    if (idPart && /^\d{6,12}$/.test(idPart)) {
      return {
        provider: 'vimeo',
        providerLabel: 'Vimeo',
        embedUrl: `https://player.vimeo.com/video/${idPart}`,
        originalUrl: parsed.toString(),
      };
    }
  }

  // Loom (loom.com/share/{id}, loom.com/embed/{id})
  if (host === 'loom.com') {
    if ((pathParts[0] === 'share' || pathParts[0] === 'embed') && pathParts[1]) {
      const cleanId = pathParts[1].replace(/[^a-zA-Z0-9_-]/g, '');
      if (cleanId.length >= 8) {
        return {
          provider: 'loom',
          providerLabel: 'Loom',
          embedUrl: `https://www.loom.com/embed/${cleanId}`,
          originalUrl: parsed.toString(),
        };
      }
    }
  }

  // Dailymotion (dailymotion.com/video/{id}, dai.ly/{id})
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const dmId =
      host === 'dai.ly'
        ? pathParts[0]
        : pathParts[0] === 'video'
          ? pathParts[1]
          : null;
    if (dmId && /^[a-zA-Z0-9]+$/.test(dmId)) {
      return {
        provider: 'dailymotion',
        providerLabel: 'Dailymotion',
        embedUrl: `https://www.dailymotion.com/embed/video/${dmId}`,
        originalUrl: parsed.toString(),
      };
    }
  }

  // Direct HTML5 Video (.mp4, .webm, .ogg, .mov, .m4v)
  if (/\.(mp4|webm|ogg|ogv|mov|m4v)(\?.*)?$/i.test(parsed.pathname)) {
    return {
      provider: 'direct',
      providerLabel: 'Video',
      embedUrl: parsed.toString(),
      originalUrl: parsed.toString(),
    };
  }

  return null;
}

export function parseVideoBlockText(raw: string): VideoEmbedData {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { url: '', caption: '', size: 'full' };
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as Partial<VideoEmbedData>;
      return {
        url: typeof obj.url === 'string' ? obj.url : '',
        caption: typeof obj.caption === 'string' ? obj.caption : '',
        size:
          obj.size === 'sm' || obj.size === 'md' || obj.size === 'full'
            ? obj.size
            : 'full',
      };
    } catch {
      // Fall through to plain URL
    }
  }
  return { url: trimmed, caption: '', size: 'full' };
}

export function serializeVideoBlockText(data: VideoEmbedData): string {
  return JSON.stringify({
    url: data.url,
    caption: data.caption || '',
    size: data.size || 'full',
  });
}

interface Props {
  rawText: string;
  readOnly?: boolean;
  onChangeRawText: (next: string) => void;
  onFocus?: () => void;
}

export function VideoEmbedBlock({
  rawText,
  readOnly = false,
  onChangeRawText,
  onFocus,
}: Props) {
  const data = useMemo(() => parseVideoBlockText(rawText), [rawText]);
  const parsed = useMemo(() => parseVideoUrl(data.url), [data.url]);

  const [mode, setMode] = useState<'embed' | 'upload'>('embed');
  const [urlDraft, setUrlDraft] = useState(data.url);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const commit = (patch: Partial<VideoEmbedData>) => {
    onChangeRawText(
      serializeVideoBlockText({
        ...data,
        ...patch,
      })
    );
  };

  const handleEmbedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = parseVideoUrl(urlDraft);
    if (!res) {
      setErrorMsg(
        'Paste a valid YouTube, Vimeo, Loom, Dailymotion, or direct .mp4/.webm video link.'
      );
      return;
    }
    setErrorMsg(null);
    commit({ url: res.originalUrl });
    setIsEditingUrl(false);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Please select a valid video file (.mp4, .webm, .mov).');
      return;
    }
    setErrorMsg(null);
    // Store small clips (<= 2.5MB) inline so they persist across reloads; larger files use session blob URL
    if (file.size <= 2.5 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          commit({
            url: reader.result,
            caption: data.caption || file.name.replace(/\.[^.]+$/, ''),
          });
          setIsEditingUrl(false);
        }
      };
      reader.readAsDataURL(file);
    } else {
      const objectUrl = URL.createObjectURL(file);
      commit({
        url: objectUrl,
        caption: data.caption || file.name.replace(/\.[^.]+$/, ''),
      });
      setIsEditingUrl(false);
    }
  };

  const widthClass =
    data.size === 'sm'
      ? 'max-w-sm'
      : data.size === 'md'
        ? 'max-w-xl'
        : 'w-full';

  // Setup / Replace Card
  if (!parsed || isEditingUrl) {
    return (
      <div
        onClick={() => onFocus?.()}
        className="my-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/90 dark:bg-slate-800/55 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-rose-500/12 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Video className="w-4 h-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                {parsed ? 'Replace Embedded Video' : 'Embed a Video'}
              </p>
              <p className="text-[10.5px] text-slate-400">
                YouTube, Vimeo, Loom, Dailymotion, or MP4/WebM
              </p>
            </div>
          </div>

          {!readOnly && (
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900/80">
              <button
                type="button"
                onClick={() => {
                  setMode('embed');
                  setErrorMsg(null);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                  mode === 'embed'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Link2 className="w-3 h-3" />
                <span>Embed link</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('upload');
                  setErrorMsg(null);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                  mode === 'upload'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Upload className="w-3 h-3" />
                <span>Upload</span>
              </button>
            </div>
          )}
        </div>

        {readOnly ? (
          <p className="text-xs text-slate-400 italic">No video embedded yet.</p>
        ) : mode === 'embed' ? (
          <form onSubmit={handleEmbedSubmit} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                autoFocus
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Paste YouTube, Vimeo, Loom, or .mp4 video link…"
                className="flex-1 h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/70"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="h-8.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Embed video</span>
                </button>
                {parsed && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingUrl(false);
                      setUrlDraft(data.url);
                      setErrorMsg(null);
                    }}
                    className="h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
            {errorMsg && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}
          </form>
        ) : (
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={handleUploadFile}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-10 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white/80 dark:bg-slate-900/70 hover:border-emerald-400 dark:hover:border-emerald-500 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Film className="w-4 h-4 text-rose-500" />
                <span>Choose a video file from device…</span>
              </button>
              {parsed && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingUrl(false);
                    setErrorMsg(null);
                  }}
                  aria-label="Cancel replace"
                  className="h-10 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {errorMsg && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const isExternalHttp = /^https?:\/\//i.test(parsed.originalUrl);

  return (
    <div
      onClick={() => onFocus?.()}
      className={`group/video my-2 ${widthClass} transition-opacity`}
    >
      <div className="relative rounded-xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-slate-950 shadow-xs">
        {/* Compact Top Bar (Provider badge + width toggle + Open + Replace) */}
        <div className="px-2.5 py-1.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-300">
          <div className="flex items-center gap-1.5 min-w-0">
            <Video className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="font-medium truncate">{parsed.providerLabel}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!readOnly && (
              <div
                className="inline-flex items-center rounded-md bg-slate-800/90 p-0.5 text-[10px]"
                title="Resize video width"
              >
                {(
                  [
                    { id: 'sm', label: 'S' },
                    { id: 'md', label: 'M' },
                    { id: 'full', label: 'Full' },
                  ] as const
                ).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => commit({ size: sz.id })}
                    className={`px-1.5 py-0.5 rounded font-semibold transition-colors ${
                      (data.size || 'full') === sz.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            )}

            {isExternalHttp && (
              <a
                href={parsed.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open original video"
                aria-label="Open original video"
                className="w-6 h-6 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setUrlDraft(isExternalHttp ? parsed.originalUrl : '');
                  setIsEditingUrl(true);
                  setErrorMsg(null);
                }}
                title="Change video URL or upload another"
                aria-label="Change video"
                className="h-6 px-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white inline-flex items-center gap-1 transition-colors"
              >
                <Pencil className="w-3 h-3" />
                <span className="hidden sm:inline">Replace</span>
              </button>
            )}
          </div>
        </div>

        {/* Responsive 16:9 Video Frame */}
        <div className="relative w-full aspect-video bg-black">
          {parsed.provider === 'direct' ? (
            <video
              src={parsed.embedUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <iframe
              src={parsed.embedUrl}
              title={data.caption || `${parsed.providerLabel} video`}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
        </div>
      </div>

      {/* Caption beneath video */}
      {!readOnly ? (
        <input
          type="text"
          value={data.caption || ''}
          onChange={(e) => commit({ caption: e.target.value })}
          placeholder="Write a caption…"
          className="mt-1 w-full bg-transparent text-xs text-slate-500 dark:text-slate-400 placeholder:text-slate-400/70 outline-none focus:text-slate-700 dark:focus:text-slate-200 px-0.5"
        />
      ) : data.caption ? (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 px-0.5">
          {data.caption}
        </p>
      ) : null}
    </div>
  );
}
