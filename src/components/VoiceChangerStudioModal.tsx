import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Mic,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import {
  buildVoiceChangerGraph,
  clampPitchOffset,
  clampWarmth,
  getVoicePreset,
  sanitizeVoicePreset,
  VOICE_CHANGER_PRESETS,
  type VoiceChangerGraphHandle,
  type VoiceChangerPresetId,
} from '../utils/voiceChangerEngine';

interface VoiceChangerStudioModalProps {
  open: boolean;
  onClose: () => void;
}

const MAX_TEST_SECONDS = 15;

export const VoiceChangerStudioModal: React.FC<VoiceChangerStudioModalProps> = ({
  open,
  onClose,
}) => {
  const { currentUser, saveVoiceChangerSettings, showToast } = useAngelLive();

  const [preset, setPreset] = useState<VoiceChangerPresetId>(() =>
    sanitizeVoicePreset(currentUser.voiceChangerPreset)
  );
  const [pitchOffset, setPitchOffset] = useState<number>(() =>
    clampPitchOffset(currentUser.voiceChangerPitchOffset)
  );
  const [warmth, setWarmth] = useState<number>(() =>
    clampWarmth(currentUser.voiceChangerWarmth)
  );
  const [saving, setSaving] = useState(false);

  // Voice Test Recorder & Live DSP Playback state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [hasSample, setHasSample] = useState(false);
  const [playingMode, setPlayingMode] = useState<'none' | 'transformed' | 'original'>('none');
  const [micError, setMicError] = useState<string | null>(null);

  const recordedBufferRef = useRef<AudioBuffer | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);

  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackGraphRef = useRef<VoiceChangerGraphHandle | null>(null);

  // Sync draft when modal opens
  useEffect(() => {
    if (!open) return;
    setPreset(sanitizeVoicePreset(currentUser.voiceChangerPreset));
    setPitchOffset(clampPitchOffset(currentUser.voiceChangerPitchOffset));
    setWarmth(clampWarmth(currentUser.voiceChangerWarmth));
    setMicError(null);
  }, [
    open,
    currentUser.voiceChangerPreset,
    currentUser.voiceChangerPitchOffset,
    currentUser.voiceChangerWarmth,
  ]);

  const stopPlayback = useCallback(() => {
    if (playbackSourceRef.current) {
      try {
        playbackSourceRef.current.onended = null;
        playbackSourceRef.current.stop();
        playbackSourceRef.current.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      playbackSourceRef.current = null;
    }
    if (playbackGraphRef.current) {
      playbackGraphRef.current.dispose();
      playbackGraphRef.current = null;
    }
    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close().catch(() => undefined);
      playbackCtxRef.current = null;
    }
    setPlayingMode('none');
  }, []);

  const stopRecordingCleanup = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => undefined);
      meterCtxRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    setMicLevel(0);
    setIsRecording(false);
  }, []);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopRecordingCleanup();
      }
    } else {
      stopRecordingCleanup();
    }
  }, [stopRecordingCleanup]);

  // Real-time update of currently playing test preview when user switches preset or sliders!
  useEffect(() => {
    if (playingMode === 'transformed' && playbackGraphRef.current) {
      playbackGraphRef.current.applySettings({
        enabled: preset !== 'off',
        preset,
        pitchOffset,
        warmth,
      });
    }
  }, [playingMode, preset, pitchOffset, warmth]);

  // Teardown on close / unmount
  useEffect(() => {
    if (!open) {
      stopPlayback();
      stopRecording();
    }
    return () => {
      stopPlayback();
      stopRecording();
    };
  }, [open, stopPlayback, stopRecording]);

  if (!open) return null;

  const startRecordingSample = async () => {
    setMicError(null);
    stopPlayback();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      recordStreamRef.current = stream;

      // Live mic level meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const meterCtx = new AudioCtx();
        meterCtxRef.current = meterCtx;
        const src = meterCtx.createMediaStreamSource(stream);
        const analyser = meterCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tickMeter = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const amp = Math.abs((data[i] - 128) / 128);
            if (amp > peak) peak = amp;
          }
          setMicLevel(Math.min(100, Math.round(peak * 220)));
          levelRafRef.current = window.requestAnimationFrame(tickMeter);
        };
        levelRafRef.current = window.requestAnimationFrame(tickMeter);
      }

      const chunks: BlobPart[] = [];
      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''];
      const chosenMime = mimeCandidates.find(
        (m) => !m || (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m))
      );
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stopRecordingCleanup();
        if (chunks.length === 0) {
          setMicError('No audio captured. Please speak clearly and try again.');
          return;
        }
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const arrayBuf = await blob.arrayBuffer();
          const DecodeCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!DecodeCtx) {
            setMicError('Audio playback is not supported in this browser.');
            return;
          }
          const decodeCtx = new DecodeCtx();
          const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
          await decodeCtx.close().catch(() => undefined);
          recordedBufferRef.current = decoded;
          setRecordedDuration(Math.max(1, Math.round(decoded.duration)));
          setHasSample(true);
        } catch {
          setMicError('Could not decode voice sample. Please record again.');
        }
      };

      recorder.start(120);
      setIsRecording(true);
      setRecordSeconds(0);
      let elapsed = 0;
      recordTimerRef.current = window.setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_TEST_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      stopRecordingCleanup();
      setMicError('Microphone permission is required to record and test your voice.');
    }
  };

  const playSample = async (mode: 'transformed' | 'original') => {
    const buffer = recordedBufferRef.current;
    if (!buffer) return;

    if (playingMode === mode) {
      stopPlayback();
      return;
    }

    stopPlayback();
    setMicError(null);

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }
      playbackCtxRef.current = ctx;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      playbackSourceRef.current = source;

      if (mode === 'transformed') {
        const graph = await buildVoiceChangerGraph(ctx, {
          enabled: preset !== 'off',
          preset,
          pitchOffset,
          warmth,
        });
        playbackGraphRef.current = graph;
        source.connect(graph.inputNode);
        graph.outputNode.connect(ctx.destination);
      } else {
        source.connect(ctx.destination);
      }

      source.onended = () => {
        stopPlayback();
      };

      setPlayingMode(mode);
      source.start(0);
    } catch {
      stopPlayback();
      showToast('Could not play voice preview right now.', 'error');
    }
  };

  const handleApplyAndSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await saveVoiceChangerSettings({
        preset,
        pitchOffset,
        warmth,
      });
      if (ok) {
        stopPlayback();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const activePresetDef = getVoicePreset(preset);
  const hasUnsavedChanges =
    preset !== sanitizeVoicePreset(currentUser.voiceChangerPreset) ||
    pitchOffset !== clampPitchOffset(currentUser.voiceChangerPitchOffset) ||
    warmth !== clampWarmth(currentUser.voiceChangerWarmth);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/82 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-gradient-to-b from-[#19122E] via-[#130D24] to-[#0E091C] border border-fuchsia-400/35 p-5 sm:p-6 space-y-5 shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-fuchsia-500/30 to-[#F5C451]/20 border border-fuchsia-400/45 flex items-center justify-center text-fuchsia-200 shrink-0 shadow-[0_0_24px_rgba(217,70,239,0.28)]">
              <AudioWaveform className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-extrabold text-white flex items-center gap-2">
                Voice Changer Studio
                <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/35 text-[10px] font-bold uppercase tracking-wider text-fuchsia-200">
                  VIP Access
                </span>
              </h3>
              <p className="text-[11px] text-[#B8AED1]">
                Natural studio voices for Party Rooms &amp; Solo Live — test before going live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voice Changer Studio"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/6 hover:bg-white/12 flex items-center justify-center text-[#C8BEE3] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Voice Presets Grid */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Select Voice Profile
            </p>
            <span className="text-[11px] text-[#9B8FC0]">Zero-cartoon studio engine</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {VOICE_CHANGER_PRESETS.map((item) => {
              const selected = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPreset(item.id);
                    setPitchOffset(0);
                    setWarmth(0);
                  }}
                  className={`relative rounded-2xl p-3.5 border text-left transition-all cursor-pointer ${
                    selected
                      ? `bg-gradient-to-br ${item.accent} shadow-[0_10px_28px_rgba(0,0,0,0.4)] ring-1 ring-[#F5C451]/60`
                      : 'bg-[#0D0918] border-white/10 hover:border-white/20 text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      {item.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider ${
                        selected
                          ? 'bg-black/35 text-[#F5C451]'
                          : 'bg-white/8 text-[#B8AED1]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#D2C9EC] leading-snug pr-5">{item.tagline}</p>
                  {selected && (
                    <span className="absolute bottom-3 right-3 w-5 h-5 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fine-Tune Studio Sliders (Hidden when Original Voice is selected) */}
        {preset !== 'off' && (
          <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#F5C451]" /> Fine-Tune for Your Voice
              </p>
              {(pitchOffset !== 0 || warmth !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setPitchOffset(0);
                    setWarmth(0);
                  }}
                  className="text-[11px] font-semibold text-[#F5C451] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C8BEE3]">Natural Pitch Fine-Tune</span>
                <span className="font-mono-num font-bold text-[#F5C451]">
                  {pitchOffset > 0 ? `+${pitchOffset.toFixed(1)}` : pitchOffset.toFixed(1)} st
                </span>
              </div>
              <input
                type="range"
                min={-4}
                max={4}
                step={0.5}
                value={pitchOffset}
                onChange={(e) => setPitchOffset(clampPitchOffset(Number(e.target.value)))}
                className="w-full accent-[#F5C451] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[#7E72A3]">
                <span>Deeper / Calmer</span>
                <span>Preset Natural</span>
                <span>Softer / Higher</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C8BEE3]">Vocal Warmth &amp; Studio Air</span>
                <span className="font-mono-num font-bold text-fuchsia-300">
                  {warmth > 0 ? `+${warmth}% Airy` : warmth < 0 ? `${warmth}% Warm` : 'Balanced'}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={5}
                value={warmth}
                onChange={(e) => setWarmth(clampWarmth(Number(e.target.value)))}
                className="w-full accent-fuchsia-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[#7E72A3]">
                <span>Velvet Warm</span>
                <span>Balanced Studio</span>
                <span>Silky Bright</span>
              </div>
            </div>
          </div>
        )}

        {/* Record & Test Your Voice Deck */}
        <div className="rounded-2xl bg-[#0D0918] border border-fuchsia-400/25 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-fuchsia-300" /> Record &amp; Test Your Voice
              </p>
              <p className="text-[11px] text-[#9B8FC0]">
                Record once, then tap any voice preset above to hear how you sound live!
              </p>
            </div>
            {hasSample && !isRecording && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono-num font-bold text-emerald-300 shrink-0">
                {recordedDuration}s ready
              </span>
            )}
          </div>

          {/* Live Mic Meter during recording */}
          {isRecording && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-rose-200 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Recording test clip...
                </span>
                <span className="font-mono-num font-bold text-white">
                  0:{String(recordSeconds).padStart(2, '0')} / 0:{MAX_TEST_SECONDS}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 via-[#F5C451] to-rose-400 transition-all duration-75"
                  style={{ width: `${Math.max(8, micLevel)}%` }}
                />
              </div>
            </div>
          )}

          {micError && (
            <p className="text-xs font-medium text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-xl px-3 py-2">
              {micError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!isRecording ? (
              <button
                type="button"
                onClick={() => void startRecordingSample()}
                className="flex-1 min-w-[140px] min-h-[42px] px-3.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 text-xs font-bold text-fuchsia-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                {hasSample ? 'Record New Sample' : 'Record Voice Test'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Recording
              </button>
            )}

            {hasSample && !isRecording && (
              <>
                <button
                  type="button"
                  onClick={() => void playSample('transformed')}
                  className={`flex-1 min-w-[155px] min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    playingMode === 'transformed'
                      ? 'bg-[#F5C451] border-[#F5C451] text-[#140D04]'
                      : 'bg-[#F5C451]/18 hover:bg-[#F5C451]/28 border-[#F5C451]/45 text-[#F5C451]'
                  }`}
                >
                  {playingMode === 'transformed' ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop Preview
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Test: {activePresetDef.name}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void playSample('original')}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    playingMode === 'original'
                      ? 'bg-white text-[#140D04] border-white'
                      : 'bg-white/6 hover:bg-white/12 border-white/12 text-[#C8BEE3]'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {playingMode === 'original' ? 'Stop' : 'Original'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Apply & Save Footer */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleApplyAndSave()}
            className="w-full min-h-[48px] px-5 rounded-2xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(245,196,81,0.3)] hover:brightness-110 active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving
              ? 'Saving Voice Profile...'
              : preset === 'off'
              ? 'Save: Use Original Voice'
              : hasUnsavedChanges
              ? `Apply "${activePresetDef.name}" for Live & Party`
              : `Saved: "${activePresetDef.name}" Active`}
          </button>
          <p className="text-[10px] text-center text-[#9B8FC0]">
            Your selected voice automatically activates whenever you speak in Party Rooms or Solo Live.
          </p>
        </div>
      </div>
    </div>
  );
};
