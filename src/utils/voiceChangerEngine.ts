export type VoiceChangerPresetId =
  | 'off'
  | 'sweet_girl'
  | 'honey_soft'
  | 'radio_rj'
  | 'deep_velvet'
  | 'natural_persona';

export interface VoiceChangerSettings {
  enabled: boolean;
  preset: VoiceChangerPresetId;
  /** User fine-tune pitch offset in semitones (-4 to +4) */
  pitchOffset: number;
  /** User fine-tune tone warmth/brightness (-50 to +50) */
  warmth: number;
}

export interface VoicePresetDefinition {
  id: VoiceChangerPresetId;
  name: string;
  tagline: string;
  badge: string;
  accent: string;
  /** Base pitch shift in semitones (kept in natural human range to avoid cartoon artifacts) */
  semitones: number;
  /** Grain window in ms for overlap-add pitch shifting */
  grainMs: number;
  /** Highpass cutoff Hz to clear low mic rumble */
  highpassHz: number;
  /** Vocal chest / fundamental EQ band (Hz, dB, Q) */
  chestFreq: number;
  chestGainDb: number;
  chestQ: number;
  /** Lower vocal-tract formant F1 sculpting */
  f1Freq: number;
  f1GainDb: number;
  f1Q: number;
  /** Upper vocal-tract formant F2 presence sculpting */
  f2Freq: number;
  f2GainDb: number;
  f2Q: number;
  /** Soft de-esser dip to keep "s/sh" sweet and never harsh */
  deEssFreq: number;
  deEssGainDb: number;
  deEssQ: number;
  /** Silky high-shelf air / studio shine */
  airFreq: number;
  airGainDb: number;
  /** Subtle warm studio ambience wet mix (0 - 0.14) */
  studioAirMix: number;
  /** Makeup output gain */
  outputGain: number;
  /** Compressor tuning for smooth studio broadcast tone */
  compThreshold: number;
  compRatio: number;
}

export const VALID_VOICE_PRESET_IDS: readonly VoiceChangerPresetId[] = [
  'off',
  'sweet_girl',
  'honey_soft',
  'radio_rj',
  'deep_velvet',
  'natural_persona',
] as const;

export const VOICE_CHANGER_PRESETS: VoicePresetDefinition[] = [
  {
    id: 'off',
    name: 'Original Voice',
    tagline: 'Natural mic audio with no voice effect applied.',
    badge: 'Default',
    accent: 'from-slate-500/20 to-slate-600/10 border-white/15 text-slate-200',
    semitones: 0,
    grainMs: 40,
    highpassHz: 80,
    chestFreq: 160,
    chestGainDb: 0,
    chestQ: 1.0,
    f1Freq: 600,
    f1GainDb: 0,
    f1Q: 1.2,
    f2Freq: 2200,
    f2GainDb: 0,
    f2Q: 1.2,
    deEssFreq: 5200,
    deEssGainDb: 0,
    deEssQ: 2.0,
    airFreq: 7500,
    airGainDb: 0,
    studioAirMix: 0,
    outputGain: 1.0,
    compThreshold: -18,
    compRatio: 2.2,
  },
  {
    id: 'sweet_girl',
    name: 'Sweet AI Girl',
    tagline: 'Soft, silky, natural feminine voice with gentle AI-studio warmth (zero cartoon).',
    badge: 'Popular',
    accent: 'from-pink-500/25 to-fuchsia-500/15 border-pink-400/40 text-pink-200',
    semitones: 4.5,
    grainMs: 36,
    highpassHz: 155,
    chestFreq: 175,
    chestGainDb: -6.8,
    chestQ: 1.1,
    f1Freq: 680,
    f1GainDb: 2.6,
    f1Q: 1.3,
    f2Freq: 2350,
    f2GainDb: 3.6,
    f2Q: 1.4,
    deEssFreq: 5100,
    deEssGainDb: -2.6,
    deEssQ: 2.4,
    airFreq: 6800,
    airGainDb: 3.4,
    studioAirMix: 0.08,
    outputGain: 1.16,
    compThreshold: -21,
    compRatio: 3.4,
  },
  {
    id: 'honey_soft',
    name: 'Honey Soft Girl',
    tagline: 'Bright, cute, airy feminine voice with delicate smooth highs.',
    badge: 'Sweet',
    accent: 'from-rose-400/25 to-amber-400/15 border-rose-300/40 text-rose-200',
    semitones: 5.6,
    grainMs: 34,
    highpassHz: 175,
    chestFreq: 165,
    chestGainDb: -8.2,
    chestQ: 1.0,
    f1Freq: 760,
    f1GainDb: 3.0,
    f1Q: 1.35,
    f2Freq: 2650,
    f2GainDb: 4.0,
    f2Q: 1.45,
    deEssFreq: 5400,
    deEssGainDb: -3.0,
    deEssQ: 2.6,
    airFreq: 7200,
    airGainDb: 4.2,
    studioAirMix: 0.1,
    outputGain: 1.18,
    compThreshold: -22,
    compRatio: 3.6,
  },
  {
    id: 'radio_rj',
    name: 'Radio RJ Studio',
    tagline: 'Rich, velvety FM broadcast host tone with crisp studio clarity and warmth.',
    badge: 'Studio RJ',
    accent: 'from-amber-500/25 to-yellow-500/15 border-[#F5C451]/45 text-[#F5C451]',
    semitones: -1.4,
    grainMs: 46,
    highpassHz: 75,
    chestFreq: 120,
    chestGainDb: 4.8,
    chestQ: 0.9,
    f1Freq: 340,
    f1GainDb: -3.6,
    f1Q: 1.5,
    f2Freq: 2650,
    f2GainDb: 3.8,
    f2Q: 1.25,
    deEssFreq: 5800,
    deEssGainDb: -2.0,
    deEssQ: 2.2,
    airFreq: 8500,
    airGainDb: 2.8,
    studioAirMix: 0.06,
    outputGain: 1.14,
    compThreshold: -24,
    compRatio: 4.8,
  },
  {
    id: 'deep_velvet',
    name: 'Velvet Deep Voice',
    tagline: 'Smooth, charismatic deeper human persona with warm bass resonance.',
    badge: 'Charisma',
    accent: 'from-violet-500/25 to-indigo-500/15 border-violet-400/40 text-violet-200',
    semitones: -3.1,
    grainMs: 48,
    highpassHz: 70,
    chestFreq: 130,
    chestGainDb: 4.2,
    chestQ: 0.95,
    f1Freq: 380,
    f1GainDb: -2.4,
    f1Q: 1.4,
    f2Freq: 2300,
    f2GainDb: 2.4,
    f2Q: 1.3,
    deEssFreq: 5500,
    deEssGainDb: -2.2,
    deEssQ: 2.2,
    airFreq: 7600,
    airGainDb: 1.2,
    studioAirMix: 0.05,
    outputGain: 1.15,
    compThreshold: -23,
    compRatio: 4.2,
  },
  {
    id: 'natural_persona',
    name: 'Natural Persona Shift',
    tagline: 'Subtle, lifelike voice shift that sounds like a completely different real speaker.',
    badge: 'Natural',
    accent: 'from-emerald-500/25 to-teal-500/15 border-emerald-400/40 text-emerald-200',
    semitones: 2.1,
    grainMs: 40,
    highpassHz: 115,
    chestFreq: 205,
    chestGainDb: -3.4,
    chestQ: 1.2,
    f1Freq: 610,
    f1GainDb: 1.8,
    f1Q: 1.2,
    f2Freq: 1950,
    f2GainDb: 2.8,
    f2Q: 1.3,
    deEssFreq: 5200,
    deEssGainDb: -1.8,
    deEssQ: 2.2,
    airFreq: 7200,
    airGainDb: 2.0,
    studioAirMix: 0.05,
    outputGain: 1.12,
    compThreshold: -20,
    compRatio: 3.0,
  },
];

export function sanitizeVoicePreset(raw?: unknown): VoiceChangerPresetId {
  if (typeof raw === 'string' && (VALID_VOICE_PRESET_IDS as readonly string[]).includes(raw)) {
    return raw as VoiceChangerPresetId;
  }
  return 'off';
}

export function clampPitchOffset(raw?: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-4, Math.min(4, Math.round(n * 2) / 2));
}

export function clampWarmth(raw?: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-50, Math.min(50, Math.round(n)));
}

export function getVoicePreset(id?: string | null): VoicePresetDefinition {
  const safeId = sanitizeVoicePreset(id);
  return VOICE_CHANGER_PRESETS.find((p) => p.id === safeId) || VOICE_CHANGER_PRESETS[0];
}

/**
 * High-precision Dual-Tap Hann-Window Overlap-Add Granular Pitch Shifter AudioWorklet.
 * Runs off the main thread for glitch-free, low-latency, smooth human vocal pitch shifting.
 */
const PITCH_SHIFTER_WORKLET_CODE = `
class AngelPitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'pitchRatio', defaultValue: 1.0, minValue: 0.55, maxValue: 1.85, automationRate: 'k-rate' },
      { name: 'grainMs', defaultValue: 40, minValue: 22, maxValue: 75, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.bufSize = 16384;
    this.bufMask = this.bufSize - 1;
    this.ring = new Float32Array(this.bufSize);
    this.writeIdx = 0;
    this.phase = 0;
    this.lastPitch = 1.0;
    this.dcPrevIn = 0;
    this.dcPrevOut = 0;
  }

  readInterp(pos) {
    let p = pos % this.bufSize;
    if (p < 0) p += this.bufSize;
    const i0 = p | 0;
    const i1 = (i0 + 1) & this.bufMask;
    const frac = p - i0;
    return this.ring[i0] + (this.ring[i1] - this.ring[i0]) * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outCh = output[0];
    const inCh = input && input.length > 0 ? input[0] : null;
    if (!inCh) {
      outCh.fill(0);
      return true;
    }

    const targetRatio = parameters.pitchRatio[0];
    const grainMs = parameters.grainMs[0];
    const windowSamples = Math.max(512, Math.min(4096, Math.round((grainMs / 1000) * sampleRate)));
    const len = outCh.length;

    // Smooth ratio transitions to avoid clicks
    const ratio = this.lastPitch + (targetRatio - this.lastPitch) * 0.25;
    this.lastPitch = ratio;

    // Exact bypass when ratio is unity
    if (Math.abs(ratio - 1.0) < 0.002) {
      for (let i = 0; i < len; i++) {
        const s = inCh[i];
        this.ring[this.writeIdx] = s;
        this.writeIdx = (this.writeIdx + 1) & this.bufMask;
        outCh[i] = s;
      }
      return true;
    }

    // Frequency of phase sweep for dual-tap overlap-add
    const phaseInc = (1.0 - ratio) / windowSamples;
    const safetyLag = 64;

    for (let i = 0; i < len; i++) {
      const sample = inCh[i];
      this.ring[this.writeIdx] = sample;

      // Tap A (phase 0..1) and Tap B (phase offset by 0.5)
      let pA = this.phase;
      pA = pA - Math.floor(pA);
      let pB = pA + 0.5;
      if (pB >= 1.0) pB -= 1.0;

      const delayA = safetyLag + pA * windowSamples;
      const delayB = safetyLag + pB * windowSamples;

      // Raised-cosine (Hann) window guarantees constant-sum amplitude = 1.0
      const wA = 0.5 - 0.5 * Math.cos(2.0 * Math.PI * pA);
      const wB = 0.5 - 0.5 * Math.cos(2.0 * Math.PI * pB);

      const sA = this.readInterp(this.writeIdx - delayA);
      const sB = this.readInterp(this.writeIdx - delayB);
      const mixed = sA * wA + sB * wB;

      // Gentle DC blocker for crystal-clear vocal output
      const dcOut = mixed - this.dcPrevIn + 0.995 * this.dcPrevOut;
      this.dcPrevIn = mixed;
      this.dcPrevOut = dcOut;

      outCh[i] = Math.max(-0.98, Math.min(0.98, dcOut));

      this.writeIdx = (this.writeIdx + 1) & this.bufMask;
      this.phase += phaseInc;
      if (this.phase >= 1.0) this.phase -= 1.0;
      if (this.phase < 0.0) this.phase += 1.0;
    }

    // Copy to extra output channels if stereo
    for (let ch = 1; ch < output.length; ch++) {
      output[ch].set(outCh);
    }

    return true;
  }
}

registerProcessor('angel-pitch-shifter', AngelPitchShifterProcessor);
`;

let sharedWorkletBlobUrl: string | null = null;
const registeredContexts = new WeakSet<BaseAudioContext>();

async function ensurePitchWorkletRegistered(ctx: BaseAudioContext): Promise<boolean> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return false;
  if (registeredContexts.has(ctx)) return true;
  try {
    if (!sharedWorkletBlobUrl) {
      const blob = new Blob([PITCH_SHIFTER_WORKLET_CODE], { type: 'application/javascript' });
      sharedWorkletBlobUrl = URL.createObjectURL(blob);
    }
    await ctx.audioWorklet.addModule(sharedWorkletBlobUrl);
    registeredContexts.add(ctx);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fallback ScriptProcessor-based overlap-add pitch shifter for older WebViews
 * where AudioWorklet may be restricted.
 */
function createFallbackPitchNode(
  ctx: AudioContext,
  initialRatio: number,
  initialGrainMs: number
): {
  node: ScriptProcessorNode;
  setParams: (ratio: number, grainMs: number) => void;
} {
  const proc = ctx.createScriptProcessor(1024, 1, 1);
  const bufSize = 16384;
  const bufMask = bufSize - 1;
  const ring = new Float32Array(bufSize);
  let writeIdx = 0;
  let phase = 0;
  let pitchRatio = initialRatio;
  let grainMs = initialGrainMs;

  const readInterp = (pos: number): number => {
    let p = pos % bufSize;
    if (p < 0) p += bufSize;
    const i0 = p | 0;
    const i1 = (i0 + 1) & bufMask;
    const frac = p - i0;
    return ring[i0] + (ring[i1] - ring[i0]) * frac;
  };

  proc.onaudioprocess = (ev) => {
    const inData = ev.inputBuffer.getChannelData(0);
    const outData = ev.outputBuffer.getChannelData(0);
    const len = outData.length;

    if (Math.abs(pitchRatio - 1.0) < 0.002) {
      for (let i = 0; i < len; i++) {
        ring[writeIdx] = inData[i];
        writeIdx = (writeIdx + 1) & bufMask;
        outData[i] = inData[i];
      }
      return;
    }

    const windowSamples = Math.max(512, Math.min(4096, Math.round((grainMs / 1000) * ctx.sampleRate)));
    const phaseInc = (1.0 - pitchRatio) / windowSamples;
    const safetyLag = 64;

    for (let i = 0; i < len; i++) {
      ring[writeIdx] = inData[i];
      let pA = phase - Math.floor(phase);
      let pB = pA + 0.5;
      if (pB >= 1.0) pB -= 1.0;

      const wA = 0.5 - 0.5 * Math.cos(2.0 * Math.PI * pA);
      const wB = 0.5 - 0.5 * Math.cos(2.0 * Math.PI * pB);

      const sA = readInterp(writeIdx - (safetyLag + pA * windowSamples));
      const sB = readInterp(writeIdx - (safetyLag + pB * windowSamples));
      outData[i] = Math.max(-0.98, Math.min(0.98, sA * wA + sB * wB));

      writeIdx = (writeIdx + 1) & bufMask;
      phase += phaseInc;
      if (phase >= 1.0) phase -= 1.0;
      if (phase < 0.0) phase += 1.0;
    }
  };

  return {
    node: proc,
    setParams: (ratio, grain) => {
      pitchRatio = ratio;
      grainMs = grain;
    },
  };
}

/**
 * Generates a tiny ultra-smooth studio vocal ambience impulse (140ms silky room polish)
 * so transformed voices sit naturally like a studio mic instead of sounding dry/artificial.
 */
function createStudioPolishImpulse(ctx: BaseAudioContext): AudioBuffer {
  const durationSec = 0.14;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const decay = Math.pow(1 - t, 3.4);
    const white = Math.random() * 2 - 1;
    // Low-pass smooth noise for warm studio tone
    last = last * 0.72 + white * 0.28;
    data[i] = last * decay * 0.38;
  }
  return buffer;
}

export interface VoiceChangerGraphHandle {
  inputNode: AudioNode;
  outputNode: AudioNode;
  applySettings: (settings: VoiceChangerSettings) => void;
  dispose: () => void;
}

/**
 * Builds the complete real-time studio voice processing graph on any AudioContext:
 * Input -> Highpass -> Input Leveller -> Pitch Shifter (AudioWorklet / Fallback)
 * -> Vocal Formant EQ (Chest + F1 + F2 + De-Esser + Air Shelf)
 * -> Subtle Studio Polish Reverb Mix -> Broadcast Compressor -> Output Gain
 */
export async function buildVoiceChangerGraph(
  ctx: AudioContext,
  initialSettings: VoiceChangerSettings
): Promise<VoiceChangerGraphHandle> {
  const inputGain = ctx.createGain();
  inputGain.gain.value = 1.0;

  // Clean bypass bus vs wet processed bus so toggling to 'off' is instant & click-free
  const dryBypassGain = ctx.createGain();
  const wetBusGain = ctx.createGain();
  const masterOut = ctx.createGain();
  masterOut.gain.value = 1.0;

  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';

  const inputComp = ctx.createDynamicsCompressor();
  inputComp.threshold.value = -24;
  inputComp.knee.value = 14;
  inputComp.ratio.value = 2.4;
  inputComp.attack.value = 0.008;
  inputComp.release.value = 0.14;

  // Pitch Shifter node (prefer real-time AudioWorklet)
  const hasWorklet = await ensurePitchWorkletRegistered(ctx);
  let pitchNode: AudioNode;
  let setPitchParams: (ratio: number, grainMs: number) => void;

  if (hasWorklet) {
    const worklet = new AudioWorkletNode(ctx, 'angel-pitch-shifter', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    pitchNode = worklet;
    setPitchParams = (ratio, grainMs) => {
      const now = ctx.currentTime;
      const ratioParam = worklet.parameters.get('pitchRatio');
      const grainParam = worklet.parameters.get('grainMs');
      if (ratioParam) ratioParam.setTargetAtTime(ratio, now, 0.025);
      if (grainParam) grainParam.setTargetAtTime(grainMs, now, 0.025);
    };
  } else {
    const fallback = createFallbackPitchNode(ctx, 1.0, 40);
    pitchNode = fallback.node;
    setPitchParams = fallback.setParams;
  }

  // 5-band Vocal Tract Formant & Broadcast Tone Bank
  const chestEq = ctx.createBiquadFilter();
  chestEq.type = 'peaking';

  const f1Eq = ctx.createBiquadFilter();
  f1Eq.type = 'peaking';

  const f2Eq = ctx.createBiquadFilter();
  f2Eq.type = 'peaking';

  const deEssEq = ctx.createBiquadFilter();
  deEssEq.type = 'peaking';

  const airShelf = ctx.createBiquadFilter();
  airShelf.type = 'highshelf';

  // Subtle studio room polish (parallel convolver)
  const convolver = ctx.createConvolver();
  convolver.buffer = createStudioPolishImpulse(ctx);
  const reverbSend = ctx.createGain();
  const directSend = ctx.createGain();
  directSend.gain.value = 1.0;

  // Final broadcast vocal dynamics
  const outComp = ctx.createDynamicsCompressor();
  outComp.knee.value = 12;
  outComp.attack.value = 0.005;
  outComp.release.value = 0.12;

  const makeupGain = ctx.createGain();

  // Wire dry bypass path
  inputGain.connect(dryBypassGain);
  dryBypassGain.connect(masterOut);

  // Wire wet studio voice-changer path
  inputGain.connect(highpass);
  highpass.connect(inputComp);
  inputComp.connect(pitchNode);
  pitchNode.connect(chestEq);
  chestEq.connect(f1Eq);
  f1Eq.connect(f2Eq);
  f2Eq.connect(deEssEq);
  deEssEq.connect(airShelf);

  airShelf.connect(directSend);
  directSend.connect(outComp);

  airShelf.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(outComp);

  outComp.connect(makeupGain);
  makeupGain.connect(wetBusGain);
  wetBusGain.connect(masterOut);

  const applySettings = (settings: VoiceChangerSettings) => {
    const now = ctx.currentTime;
    const isActive = Boolean(settings.enabled) && sanitizeVoicePreset(settings.preset) !== 'off';
    const preset = getVoicePreset(settings.preset);

    if (!isActive) {
      dryBypassGain.gain.setTargetAtTime(1.0, now, 0.02);
      wetBusGain.gain.setTargetAtTime(0.0, now, 0.02);
      setPitchParams(1.0, 40);
      return;
    }

    dryBypassGain.gain.setTargetAtTime(0.0, now, 0.02);
    wetBusGain.gain.setTargetAtTime(1.0, now, 0.02);

    const pitchOffset = clampPitchOffset(settings.pitchOffset);
    const warmth = clampWarmth(settings.warmth); // -50 (warmer/softer) to +50 (brighter/airier)
    const warmthNorm = warmth / 50; // -1 to +1

    const totalSemitones = Math.max(-7.5, Math.min(8.0, preset.semitones + pitchOffset));
    const ratio = Math.pow(2, totalSemitones / 12);
    setPitchParams(ratio, preset.grainMs);

    highpass.frequency.setTargetAtTime(
      Math.max(60, Math.min(240, preset.highpassHz + warmthNorm * 18)),
      now,
      0.03
    );

    chestEq.frequency.setTargetAtTime(preset.chestFreq, now, 0.03);
    chestEq.Q.setTargetAtTime(preset.chestQ, now, 0.03);
    chestEq.gain.setTargetAtTime(preset.chestGainDb - warmthNorm * 2.2, now, 0.03);

    f1Eq.frequency.setTargetAtTime(preset.f1Freq, now, 0.03);
    f1Eq.Q.setTargetAtTime(preset.f1Q, now, 0.03);
    f1Eq.gain.setTargetAtTime(preset.f1GainDb, now, 0.03);

    f2Eq.frequency.setTargetAtTime(preset.f2Freq, now, 0.03);
    f2Eq.Q.setTargetAtTime(preset.f2Q, now, 0.03);
    f2Eq.gain.setTargetAtTime(preset.f2GainDb + warmthNorm * 1.6, now, 0.03);

    deEssEq.frequency.setTargetAtTime(preset.deEssFreq, now, 0.03);
    deEssEq.Q.setTargetAtTime(preset.deEssQ, now, 0.03);
    deEssEq.gain.setTargetAtTime(preset.deEssGainDb, now, 0.03);

    airShelf.frequency.setTargetAtTime(preset.airFreq, now, 0.03);
    airShelf.gain.setTargetAtTime(preset.airGainDb + warmthNorm * 2.8, now, 0.03);

    reverbSend.gain.setTargetAtTime(preset.studioAirMix, now, 0.03);
    outComp.threshold.setTargetAtTime(preset.compThreshold, now, 0.03);
    outComp.ratio.setTargetAtTime(preset.compRatio, now, 0.03);
    makeupGain.gain.setTargetAtTime(preset.outputGain, now, 0.03);
  };

  applySettings(initialSettings);

  return {
    inputNode: inputGain,
    outputNode: masterOut,
    applySettings,
    dispose: () => {
      try {
        inputGain.disconnect();
        dryBypassGain.disconnect();
        wetBusGain.disconnect();
        highpass.disconnect();
        inputComp.disconnect();
        pitchNode.disconnect();
        chestEq.disconnect();
        f1Eq.disconnect();
        f2Eq.disconnect();
        deEssEq.disconnect();
        airShelf.disconnect();
        directSend.disconnect();
        reverbSend.disconnect();
        convolver.disconnect();
        outComp.disconnect();
        makeupGain.disconnect();
        masterOut.disconnect();
      } catch {
        // Ignore teardown errors
      }
    },
  };
}

export interface LiveVoiceChangerPipeline {
  processedTrack: MediaStreamTrack;
  processedStream: MediaStream;
  updateSettings: (settings: VoiceChangerSettings) => void;
  setMuted: (muted: boolean) => void;
  dispose: () => void;
}

/**
 * Wraps a raw microphone MediaStream in a real-time studio Voice Changer pipeline
 * outputting a MediaStreamTrack ready for WebRTC or Cloudflare SFU transmission.
 */
export async function createLiveVoiceChangerPipeline(
  rawStream: MediaStream,
  settings: VoiceChangerSettings,
  initialMuted = false
): Promise<LiveVoiceChangerPipeline | null> {
  const rawTrack = rawStream.getAudioTracks()[0];
  if (!rawTrack) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => undefined);
  }

  const source = ctx.createMediaStreamSource(new MediaStream([rawTrack]));
  const graph = await buildVoiceChangerGraph(ctx, settings);
  const dest = ctx.createMediaStreamDestination();

  source.connect(graph.inputNode);
  graph.outputNode.connect(dest);

  const processedTrack = dest.stream.getAudioTracks()[0];
  if (!processedTrack) {
    graph.dispose();
    void ctx.close().catch(() => undefined);
    return null;
  }

  processedTrack.enabled = !initialMuted;
  rawTrack.enabled = !initialMuted;

  return {
    processedTrack,
    processedStream: dest.stream,
    updateSettings: (nextSettings) => {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      graph.applySettings(nextSettings);
    },
    setMuted: (muted) => {
      rawTrack.enabled = !muted;
      processedTrack.enabled = !muted;
    },
    dispose: () => {
      try {
        source.disconnect();
      } catch {
        // Ignore
      }
      graph.dispose();
      dest.stream.getTracks().forEach((t) => t.stop());
      rawStream.getAudioTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
    },
  };
}
