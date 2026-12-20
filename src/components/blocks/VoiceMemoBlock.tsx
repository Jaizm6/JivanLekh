import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';

interface Props {
  label: string;
  audioDataUrl?: string;
  durationSec?: number;
  readOnly?: boolean;
  onSaveAudio: (next: {
    label: string;
    audioDataUrl?: string;
    durationSec?: number;
  }) => void;
}

export function VoiceMemoBlock({
  label,
  audioDataUrl,
  durationSec,
  readOnly,
  onSaveAudio,
}: Props) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [waveform, setWaveform] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 4)
  );

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const cleanupRecordingResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
    }
    audioCtxRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      cleanupRecordingResources();
    };
  }, []);

  const formatElapsed = (sec: number) =>
    `${Math.floor(sec / 60)
      .toString()
      .padStart(2, '0')}:${(sec % 60).toString().padStart(2, '0')}`;

  const startRecording = async () => {
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Microphone recording is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ].find((t) => MediaRecorder.isTypeSupported(t));

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: mimeType || 'audio/webm',
        });
        const totalSec = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        );
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl =
            typeof reader.result === 'string' ? reader.result : undefined;
          onSaveAudio({
            label:
              label ||
              `Voice Memo ${new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`,
            audioDataUrl: dataUrl,
            durationSec: totalSec,
          });
        };
        reader.readAsDataURL(blob);
        cleanupRecordingResources();
        setIsRecording(false);
      };

      // Live Web Audio API waveform analyser
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      let analyser: AnalyserNode | null = null;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        ctx.createMediaStreamSource(stream).connect(analyser);
        audioCtxRef.current = ctx;
      }

      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsed(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
        if (analyser) {
          const data = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(data);
          const avg =
            data.reduce((sum, v) => sum + v, 0) / Math.max(1, data.length);
          const bar = Math.max(4, Math.min(28, Math.round((avg / 255) * 32)));
          setWaveform((prev) => [...prev.slice(1), bar]);
        }
      }, 160);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not access microphone. Check browser permissions.'
      );
      cleanupRecordingResources();
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              isRecording
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 animate-pulse'
                : 'bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {label || 'Voice Memo'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {isRecording
                ? `Recording · ${formatElapsed(elapsed)}`
                : audioDataUrl
                  ? `Saved audio · ${formatElapsed(durationSec || 0)}`
                  : 'Record voice memo directly inside this note'}
            </p>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1.5">
            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="h-7.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop & Save
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Mic className="w-3 h-3" />
                {audioDataUrl ? 'Re-record' : 'Record'}
              </button>
            )}
            {audioDataUrl && !isRecording && (
              <button
                type="button"
                onClick={() =>
                  onSaveAudio({ label: 'Voice Memo', audioDataUrl: undefined, durationSec: 0 })
                }
                aria-label="Clear voice memo"
                className="h-7.5 w-7.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live 24-bar audio waveform during recording */}
      {isRecording && (
        <div className="h-9 px-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-1">
          {waveform.map((h, idx) => (
            <span
              key={idx}
              className="w-1 h-7 rounded-full bg-rose-500 transition-transform duration-100 origin-center"
              style={{ transform: `scaleY(${Math.max(0.12, Math.min(1, h / 28)).toFixed(3)})` }}
            />
          ))}
        </div>
      )}

      {/* Playback audio control */}
      {audioDataUrl && !isRecording && (
        <audio
          controls
          src={audioDataUrl}
          className="w-full h-9 rounded-lg"
        />
      )}

      {error && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>
      )}
    </div>
  );
}
