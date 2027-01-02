import React, { useEffect, useMemo, useState } from 'react';
import { Cloud, Cpu, Radio, RefreshCw, Save, Users, Wifi, Zap } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { clampString, db } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { fetchMediaPipelineStatus } from '../services/r2Storage';
import type { AppSettings, LiveRoom, StreamEngineType } from '../types/angel';

interface SuperAdminEngineSwitcherProps {
  settings: AppSettings;
  rooms: LiveRoom[];
  onSyncedDraft?: (patch: Partial<AppSettings>) => void;
  compact?: boolean;
}

const ENGINE_OPTIONS: Array<{
  id: StreamEngineType;
  label: string;
  shortLabel: string;
  desc: string;
  badge: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'webrtc',
    label: 'Built-in WebRTC Engine',
    shortLabel: 'WebRTC (Built-in)',
    desc: 'Direct peer-to-peer Angel Live voice & video. Zero SFU cost — ideal for normal viewership.',
    badge: 'Zero Cost',
    icon: Wifi,
  },
  {
    id: 'cloudflare_sfu',
    label: 'Cloudflare Realtime SFU',
    shortLabel: 'Cloudflare SFU',
    desc: 'Global edge SFU routing for high-viewer rooms, busy 16-seat Parties, and mega PK battles.',
    badge: 'High Scale',
    icon: Cloud,
  },
];

export const SuperAdminEngineSwitcher: React.FC<SuperAdminEngineSwitcherProps> = ({
  settings,
  rooms,
  onSyncedDraft,
  compact = false,
}) => {
  const { firebaseUser, hasAdminPerm, showToast, logAdminAction } = useAngelLive();
  const canSwitchLive = hasAdminPerm('rtc.live');
  const canSwitchParty = hasAdminPerm('rtc.party');
  const [partyEngine, setPartyEngine] = useState<StreamEngineType>(
    settings.partyStreamEngine || 'webrtc'
  );
  const [liveEngine, setLiveEngine] = useState<StreamEngineType>(
    settings.liveStreamEngine || 'webrtc'
  );
  const [saving, setSaving] = useState(false);
  const [pipelineStatus, setPipelineStatus] = useState<{
    sfuConfigured: boolean;
    turnConfigured: boolean;
    checked: boolean;
  }>({ sfuConfigured: false, turnConfigured: false, checked: false });

  useEffect(() => {
    setPartyEngine(settings.partyStreamEngine || 'webrtc');
    setLiveEngine(settings.liveStreamEngine || 'webrtc');
  }, [settings.partyStreamEngine, settings.liveStreamEngine]);

  useEffect(() => {
    let active = true;
    void fetchMediaPipelineStatus().then((st) => {
      if (active) {
        setPipelineStatus({
          sfuConfigured: st.sfuConfigured,
          turnConfigured: st.turnConfigured,
          checked: true,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const roomStats = useMemo(() => {
    const liveActive = rooms.filter(
      (r) => r.status === 'live' && (r.type === 'solo' || r.type === 'pk')
    );
    const partyActive = rooms.filter((r) => r.status === 'live' && r.type === 'party');
    return {
      liveRooms: liveActive.length,
      liveViewers: liveActive.reduce((s, r) => s + (r.viewerCount || 0), 0),
      partyRooms: partyActive.length,
      partyViewers: partyActive.reduce((s, r) => s + (r.viewerCount || 0), 0),
    };
  }, [rooms]);

  const hasUnsavedChanges =
    partyEngine !== (settings.partyStreamEngine || 'webrtc') ||
    liveEngine !== (settings.liveStreamEngine || 'webrtc');

  const applyPreset = (nextParty: StreamEngineType, nextLive: StreamEngineType) => {
    setPartyEngine(nextParty);
    setLiveEngine(nextLive);
    onSyncedDraft?.({ partyStreamEngine: nextParty, liveStreamEngine: nextLive });
  };

  const handleSaveEnginesNow = async () => {
    if (!canSwitchLive && !canSwitchParty) {
      showToast('You do not have permission to switch streaming engines.', 'error');
      return;
    }
    const nextLiveEngine = canSwitchLive ? liveEngine : settings.liveStreamEngine || 'webrtc';
    const nextPartyEngine = canSwitchParty ? partyEngine : settings.partyStreamEngine || 'webrtc';
    setSaving(true);
    try {
      await setDoc(doc(db, 'app_settings', 'global'), {
        id: 'global',
        maintenanceMode: Boolean(settings.maintenanceMode),
        maintenanceMessage: clampString(settings.maintenanceMessage, 240),
        announcementBanner: clampString(settings.announcementBanner, 200),
        coinPricePkrPer100k: Math.max(
          100,
          Math.min(1000000, Math.floor(Number(settings.coinPricePkrPer100k) || 5000))
        ),
        hostGiftSharePercent: Math.max(
          10,
          Math.min(95, Math.floor(Number(settings.hostGiftSharePercent) || 60))
        ),
        minWithdrawalDiamonds: Math.max(
          100,
          Math.min(10000000, Math.floor(Number(settings.minWithdrawalDiamonds) || 10000))
        ),
        requireKycForWithdrawal: Boolean(settings.requireKycForWithdrawal),
        allowNewSignups: Boolean(settings.allowNewSignups),
        allowLiveStreaming: Boolean(settings.allowLiveStreaming),
        allowPartyRooms: Boolean(settings.allowPartyRooms),
        allowVideoUploads: Boolean(settings.allowVideoUploads),
        liveStreamEngine: nextLiveEngine,
        partyStreamEngine: nextPartyEngine,
        updatedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      onSyncedDraft?.({ partyStreamEngine: nextPartyEngine, liveStreamEngine: nextLiveEngine });
      await logAdminAction(
        'SWITCH_STREAM_ENGINES',
        'global',
        `Party: ${nextPartyEngine.toUpperCase()} · Live/PK: ${nextLiveEngine.toUpperCase()}`
      );
      showToast(
        `Streaming Engines updated live! Party: ${
          partyEngine === 'cloudflare_sfu' ? 'Cloudflare SFU' : 'WebRTC'
        } · Live: ${liveEngine === 'cloudflare_sfu' ? 'Cloudflare SFU' : 'WebRTC'}`,
        'gold'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to switch streaming engines',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl bg-[#151026] border border-[#9B5CFF]/35 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-[#C084FC]" />
            Live &amp; Party Streaming Engine Switcher
          </h3>
          <p className="text-[11px] text-[#B8AED1] mt-0.5">
            Instantly shift Party Rooms and Solo/PK Live Rooms between Built-in WebRTC and
            Cloudflare Realtime SFU based on live viewership. Saves apply immediately to all active
            rooms.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${
              pipelineStatus.sfuConfigured
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
            }`}
          >
            <Cloud className="w-3 h-3" />
            {pipelineStatus.checked
              ? pipelineStatus.sfuConfigured
                ? 'Cloudflare SFU Ready'
                : 'SFU Keys Optional (Auto-Fallback WebRTC)'
              : 'Checking SFU...'}
          </span>
        </div>
      </div>

      {/* Quick Viewership Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#9B8FC0]">
          Quick Switch:
        </span>
        {(
          [
            { label: 'Both WebRTC', party: 'webrtc', live: 'webrtc' },
            { label: 'Party SFU + Live WebRTC', party: 'cloudflare_sfu', live: 'webrtc' },
            { label: 'Live SFU + Party WebRTC', party: 'webrtc', live: 'cloudflare_sfu' },
            { label: 'Both Cloudflare SFU', party: 'cloudflare_sfu', live: 'cloudflare_sfu' },
          ] as const
        ).map((preset) => {
          const active = partyEngine === preset.party && liveEngine === preset.live;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset.party, preset.live)}
              className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#F5C451]/20 border-[#F5C451] text-[#F5C451]'
                  : 'bg-[#0D0919] border-white/10 text-[#C8BEE3] hover:border-white/25'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Independent Party & Live Engine Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* PARTY ROOMS ENGINE */}
        <div className="rounded-xl bg-[#0D0919] border border-white/10 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[#9B5CFF]/20 border border-[#9B5CFF]/40 flex items-center justify-center text-[#C084FC]">
                <Users className="w-4 h-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-white">Party Rooms Engine</p>
                <p className="text-[10px] text-[#9B8FC0] font-mono-num">
                  {roomStats.partyRooms} Live Rooms · {roomStats.partyViewers.toLocaleString()}{' '}
                  Viewers
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                partyEngine === 'cloudflare_sfu'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
              }`}
            >
              {partyEngine === 'cloudflare_sfu' ? 'Cloudflare SFU' : 'WebRTC'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {ENGINE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = partyEngine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPartyEngine(opt.id);
                    onSyncedDraft?.({ partyStreamEngine: opt.id });
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? opt.id === 'cloudflare_sfu'
                        ? 'bg-sky-500/18 border-sky-400 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                        : 'bg-emerald-500/18 border-emerald-400 text-white shadow-[0_0_16px_rgba(52,211,153,0.2)]'
                      : 'bg-[#151026] border-white/10 text-[#B8AED1] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-[9px] font-bold uppercase opacity-80">{opt.badge}</span>
                  </div>
                  <p className="text-[11px] font-bold mt-1.5 leading-tight">{opt.shortLabel}</p>
                  {!compact && (
                    <p className="text-[10px] text-[#9B8FC0] mt-1 leading-snug">{opt.desc}</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* LIVE & 1V1 PK ENGINE */}
        <div className="rounded-xl bg-[#0D0919] border border-white/10 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[#F5C451]/18 border border-[#F5C451]/40 flex items-center justify-center text-[#F5C451]">
                <Radio className="w-4 h-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-white">Solo Live &amp; 1v1 PK Engine</p>
                <p className="text-[10px] text-[#9B8FC0] font-mono-num">
                  {roomStats.liveRooms} Live Broadcasts · {roomStats.liveViewers.toLocaleString()}{' '}
                  Viewers
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                liveEngine === 'cloudflare_sfu'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
              }`}
            >
              {liveEngine === 'cloudflare_sfu' ? 'Cloudflare SFU' : 'WebRTC'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {ENGINE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = liveEngine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLiveEngine(opt.id);
                    onSyncedDraft?.({ liveStreamEngine: opt.id });
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? opt.id === 'cloudflare_sfu'
                        ? 'bg-sky-500/18 border-sky-400 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                        : 'bg-emerald-500/18 border-emerald-400 text-white shadow-[0_0_16px_rgba(52,211,153,0.2)]'
                      : 'bg-[#151026] border-white/10 text-[#B8AED1] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-[9px] font-bold uppercase opacity-80">{opt.badge}</span>
                  </div>
                  <p className="text-[11px] font-bold mt-1.5 leading-tight">{opt.shortLabel}</p>
                  {!compact && (
                    <p className="text-[10px] text-[#9B8FC0] mt-1 leading-snug">{opt.desc}</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Instant Save & Apply Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-[#B8AED1] flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-[#F5C451]" />
          {hasUnsavedChanges
            ? 'Pending engine change — click Save & Apply to switch all rooms immediately.'
            : 'Engines synced live across all Party & Live rooms.'}
        </p>

        <button
          type="button"
          onClick={() => void handleSaveEnginesNow()}
          disabled={saving}
          className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 disabled:opacity-60 shadow-md"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Applying Live...' : 'Save & Apply Engines Live'}
        </button>
      </div>
    </section>
  );
};
