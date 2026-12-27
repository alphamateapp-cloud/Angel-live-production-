import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Disc3,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

export interface PartyMusicTrack {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  audioUrl: string;
  durationLabel: string;
  source: 'api' | 'device';
}

interface PartyMusicModalProps {
  open: boolean;
  onClose: () => void;
  currentTrack: PartyMusicTrack | null;
  isPlaying: boolean;
  deviceTracks: PartyMusicTrack[];
  onAddDeviceTracks: (tracks: PartyMusicTrack[]) => void;
  onRemoveDeviceTrack: (trackId: string) => void;
  onSelectTrack: (track: PartyMusicTrack) => void;
  onTogglePlayPause: () => void;
}

const QUICK_GENRES = [
  { label: 'Bollywood', query: 'Arijit Singh Bollywood' },
  { label: 'Punjabi', query: 'AP Dhillon Punjabi' },
  { label: 'Party Hits', query: 'Party Dance Hits' },
  { label: 'Romantic', query: 'Atif Aslam Romantic' },
  { label: 'Lo-Fi Chill', query: 'Lofi Chill Beats' },
  { label: 'Qawwali', query: 'Nusrat Fateh Ali Khan' },
];

interface ItunesResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

function formatDurationMs(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '0:30';
  const totalSecs = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSecs / 60);
  const secs = String(totalSecs % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export const PartyMusicModal: React.FC<PartyMusicModalProps> = ({
  open,
  onClose,
  currentTrack,
  isPlaying,
  deviceTracks,
  onAddDeviceTracks,
  onRemoveDeviceTrack,
  onSelectTrack,
  onTogglePlayPause,
}) => {
  const [tab, setTab] = useState<'search' | 'device'>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PartyMusicTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [hasLoadedInitial, setHasLoadedInitial] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const searchMusicApi = async (searchTerm: string) => {
    const clean = searchTerm.trim();
    if (!clean) return;
    setLoading(true);
    setErrorText('');
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        clean
      )}&media=music&entity=song&limit=18`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Music catalog unavailable right now.');
      const data = (await res.json()) as { results?: ItunesResult[] };
      const mapped: PartyMusicTrack[] = (data.results || [])
        .filter((item) => Boolean(item.previewUrl && item.trackName))
        .map((item) => ({
          id: `itunes_${item.trackId || Math.random()}`,
          title: item.trackName || 'Untitled Track',
          artist: item.artistName || 'Unknown Artist',
          artworkUrl: item.artworkUrl100 || '',
          audioUrl: item.previewUrl || '',
          durationLabel: formatDurationMs(item.trackTimeMillis),
          source: 'api' as const,
        }));
      setResults(mapped);
      if (mapped.length === 0) {
        setErrorText('No songs found. Try another song or artist name.');
      }
    } catch {
      setErrorText('Could not load online music search. You can still upload music from your device.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && !hasLoadedInitial) {
      setHasLoadedInitial(true);
      void searchMusicApi(QUICK_GENRES[0].query);
    }
  }, [open, hasLoadedInitial]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void searchMusicApi(query);
  };

  const handleDeviceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const added: PartyMusicTrack[] = Array.from(files).map((file, idx) => {
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
      return {
        id: `device_${Date.now()}_${idx}`,
        title: cleanTitle || 'Local Audio Track',
        artist: 'My Device Audio',
        artworkUrl: '',
        audioUrl: URL.createObjectURL(file),
        durationLabel: 'Local',
        source: 'device',
      };
    });
    onAddDeviceTracks(added);
    setTab('device');
    if (added[0]) {
      onSelectTrack(added[0]);
    }
    e.target.value = '';
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 70, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 70, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#140E24] border border-white/12 overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#221540] via-[#191030] to-[#23153C] border-b border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451] text-white flex items-center justify-center shadow">
                <Music className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-white">
                  Party Music Deck
                </h3>
                <p className="text-[11px] text-[#C8BEE3]">
                  Search online songs or play music from your device
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close music player"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#D7CEF0] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tabs + Quick Device Upload */}
          <div className="flex items-center gap-2">
            <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0C0818] border border-white/10">
              <button
                type="button"
                onClick={() => setTab('search')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  tab === 'search'
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                Online Music
              </button>
              <button
                type="button"
                onClick={() => setTab('device')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  tab === 'device'
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                My Device ({deviceTracks.length})
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              multiple
              onChange={handleDeviceUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-3 rounded-xl bg-[#9B5CFF]/25 hover:bg-[#9B5CFF]/40 border border-[#9B5CFF]/50 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#F5C451]" />
              Add File
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'search' ? (
            <>
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8E81B5] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search song, singer, or album..."
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#0C0818] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  Search
                </button>
              </form>

              {/* Quick Genre Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {QUICK_GENRES.map((genre) => (
                  <button
                    key={genre.label}
                    type="button"
                    onClick={() => {
                      setQuery(genre.label);
                      void searchMusicApi(genre.query);
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-white/6 hover:bg-[#F5C451]/18 border border-white/10 hover:border-[#F5C451]/45 text-[11px] font-semibold text-[#E4DCF7] cursor-pointer transition-colors"
                  >
                    {genre.label}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-[#B8AED1]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#F5C451]" />
                  <p className="text-xs">Searching music catalog...</p>
                </div>
              ) : errorText ? (
                <div className="rounded-2xl bg-[#1A132F] border border-white/8 p-6 text-center space-y-2">
                  <p className="text-xs text-[#C8BEE3]">{errorText}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {results.map((track) => {
                    const active = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        className={`rounded-2xl p-2.5 border flex items-center gap-3 transition-all ${
                          active
                            ? 'bg-[#F5C451]/14 border-[#F5C451]/55'
                            : 'bg-[#1B1330] border-white/8 hover:border-white/20'
                        }`}
                      >
                        {track.artworkUrl ? (
                          <img
                            src={track.artworkUrl}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-xl object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#271C47] flex items-center justify-center text-[#F5C451] shrink-0">
                            <Disc3 className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{track.title}</p>
                          <p className="text-[11px] text-[#B8AED1] truncate">
                            {track.artist} · {track.durationLabel}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (active) {
                              onTogglePlayPause();
                            } else {
                              onSelectTrack(track);
                            }
                          }}
                          className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
                            active && isPlaying
                              ? 'bg-[#F5C451] text-[#140D04]'
                              : 'bg-white/10 hover:bg-[#F5C451] text-white hover:text-[#140D04]'
                          }`}
                          aria-label={active && isPlaying ? 'Pause track' : `Play ${track.title}`}
                        >
                          {active && isPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-2xl border border-dashed border-[#F5C451]/45 bg-[#1B1330]/80 hover:bg-[#23193E] p-5 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-6 h-6 text-[#F5C451]" />
                <p className="text-xs font-bold text-white">Select Audio Files from Your Device</p>
                <p className="text-[11px] text-[#9B8FC0]">
                  Supports MP3, WAV, M4A, OGG — plays instantly in your Party Room
                </p>
              </button>

              {deviceTracks.length === 0 ? (
                <p className="text-center text-xs text-[#9B8FC0] py-4">
                  No local songs added yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {deviceTracks.map((track) => {
                    const active = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        className={`rounded-2xl p-2.5 border flex items-center gap-3 ${
                          active
                            ? 'bg-[#F5C451]/14 border-[#F5C451]/55'
                            : 'bg-[#1B1330] border-white/8'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#7C3AED] to-[#F5C451] flex items-center justify-center text-white shrink-0">
                          <Music className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{track.title}</p>
                          <p className="text-[11px] text-[#B8AED1]">Local Device Audio</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => (active ? onTogglePlayPause() : onSelectTrack(track))}
                          className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center cursor-pointer ${
                            active && isPlaying
                              ? 'bg-[#F5C451] text-[#140D04]'
                              : 'bg-white/10 hover:bg-[#F5C451] text-white hover:text-[#140D04]'
                          }`}
                        >
                          {active && isPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveDeviceTrack(track.id)}
                          aria-label="Remove track"
                          className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-rose-500/20 text-[#9B8FC0] hover:text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
