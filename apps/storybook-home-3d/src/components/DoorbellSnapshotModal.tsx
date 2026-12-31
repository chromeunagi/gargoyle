import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Lock,
  Radio,
  RefreshCw,
  Scan,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useHomeStore } from '../store/useHomeStore';

export type DoorbellViewerMode = '1' | '2' | 'live';

interface ParsedCropParams {
  bestFrame: '1' | '2';
  timestampSec: number | null;
  box: { ymin: number; xmin: number; ymax: number; xmax: number } | null;
  rawVersion: string;
}

function parseCropParams(raw?: string): ParsedCropParams {
  if (!raw) {
    return { bestFrame: '1', timestampSec: null, box: null, rawVersion: '0' };
  }
  const sp = new URLSearchParams(raw);
  const frame = sp.get('frame') === '2' ? '2' : '1';
  const vRaw = sp.get('v') || '0';
  const vNum = Number(vRaw);
  const ymin = Number(sp.get('ymin'));
  const xmin = Number(sp.get('xmin'));
  const ymax = Number(sp.get('ymax'));
  const xmax = Number(sp.get('xmax'));
  const validBox =
    Number.isFinite(ymin) &&
    Number.isFinite(xmin) &&
    Number.isFinite(ymax) &&
    Number.isFinite(xmax) &&
    ymin >= 0 &&
    xmin >= 0 &&
    ymax > ymin &&
    xmax > xmin &&
    ymax <= 1000 &&
    xmax <= 1000;

  return {
    bestFrame: frame,
    timestampSec: Number.isFinite(vNum) && vNum > 1_000_000_000 ? vNum : null,
    box: validBox ? { ymin, xmin, ymax, xmax } : null,
    rawVersion: vRaw,
  };
}

function formatCapturedAgo(timestampSec: number | null, nowMs: number): string {
  if (!timestampSec) return 'Latest HD capture';
  const dt = new Date(timestampSec * 1000);
  const clock = dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const diffSec = Math.max(0, Math.round(nowMs / 1000 - timestampSec));
  if (diffSec < 60) return `${clock} • just now`;
  if (diffSec < 3600) return `${clock} • ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${clock} • ${Math.floor(diffSec / 3600)}h ago`;
  const day = dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day}, ${clock}`;
}

export const DoorbellSnapshotModal: React.FC<{
  open: boolean;
  onClose: () => void;
  preferredFrame?: '1' | '2' | null;
}> = ({ open, onClose, preferredFrame }) => {
  const entities = useHomeStore((s) => s.entities);
  const haUrl = useHomeStore((s) => s.haUrl);
  const connectionMode = useHomeStore((s) => s.connectionMode);
  const toggleDevice = useHomeStore((s) => s.toggleDevice);

  const cropParamsRaw = entities['input_text.front_door_crop_params']?.state;
  const parsed = useMemo(() => parseCropParams(cropParamsRaw), [cropParamsRaw]);

  const [mode, setMode] = useState<DoorbellViewerMode>('1');
  const [zoomed, setZoomed] = useState(false);
  const [showAiBox, setShowAiBox] = useState(false);
  const [liveTick, setLiveTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmUnlock, setConfirmUnlock] = useState(false);

  // Sync active frame whenever the lightbox opens or a preferred frame is pushed from a notification tap
  useEffect(() => {
    if (!open) return;
    setMode(preferredFrame || parsed.bestFrame);
    setZoomed(false);
    setConfirmUnlock(false);
    setNowMs(Date.now());
  }, [open, preferredFrame, parsed.bestFrame]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Refresh live camera frame every 2s while Live tab is active, and update relative time label
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(
      () => {
        setNowMs(Date.now());
        if (mode === 'live') setLiveTick((t) => t + 1);
      },
      mode === 'live' ? 2000 : 15000
    );
    return () => window.clearInterval(id);
  }, [open, mode]);

  if (!open) return null;

  const lockState = entities['lock.entry_way_encode_plus']?.state || 'locked';
  const isLocked = lockState === 'locked';

  const activeEntityId =
    mode === 'live'
      ? 'camera.reolink_video_doorbell_poe_fluent'
      : mode === '2'
      ? 'camera.front_door_2'
      : 'camera.front_door_1';

  const activeEntity = entities[activeEntityId];
  const entityPicture =
    typeof activeEntity?.attributes?.entity_picture === 'string'
      ? activeEntity.attributes.entity_picture
      : null;

  const cacheBust = mode === 'live' ? `live=${liveTick}` : `v=${parsed.rawVersion}`;
  const imageSrc =
    connectionMode === 'live' && entityPicture
      ? `${haUrl}${entityPicture}${entityPicture.includes('?') ? '&' : '?'}${cacheBust}`
      : null;

  const rawOpenHref =
    mode === 'live'
      ? imageSrc
      : `${haUrl}/local/front_door_${mode}.jpg?v=${encodeURIComponent(parsed.rawVersion)}`;

  const handleLockClick = () => {
    if (confirmUnlock) {
      void toggleDevice('lock.entry_way_encode_plus');
      setConfirmUnlock(false);
    } else {
      setConfirmUnlock(true);
      window.setTimeout(() => setConfirmUnlock(false), 4000);
    }
  };

  const canShowBox = mode !== 'live' && mode === parsed.bestFrame && parsed.box !== null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 bg-[#1a1410]/72 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="storybook-card rounded-2xl w-full max-w-4xl max-h-[94dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b-[1.5px] border-[#2b221c] bg-[#f8f0df] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#d9653b] shrink-0" />
              <h2 className="font-serif-display text-sm sm:text-base font-bold truncate">
                Front Door Snapshot
              </h2>
              <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-[#efe3ca] border border-[#2b221c]/40 font-mono-tech text-[10px] font-semibold text-[#5b4c40]">
                {mode === 'live' ? 'LIVE' : '2560×1920'}
              </span>
            </div>
            <div className="text-[11px] text-[#6e5d4f] font-medium truncate">
              {mode === 'live'
                ? 'Live doorbell stream • refreshes every 2s'
                : formatCapturedAgo(parsed.timestampSec, nowMs)}
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#fffdf7] hover:bg-[#efe3ca] border-[1.5px] border-[#2b221c] flex items-center justify-center cursor-pointer shrink-0"
            title="Close full-size snapshot"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode & Zoom Toolbar */}
        <div className="px-3.5 sm:px-4 py-2 border-b border-[#2b221c]/20 bg-[#fffdf7] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-full bg-[#efe3ca] border border-[#2b221c]">
            {(
              [
                { id: '1', label: 'Frame 1' },
                { id: '2', label: 'Frame 2' },
                { id: 'live', label: 'Live' },
              ] as { id: DoorbellViewerMode; label: string }[]
            ).map((tab) => {
              const active = mode === tab.id;
              const isBest = tab.id !== 'live' && tab.id === parsed.bestFrame;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setMode(tab.id);
                    setZoomed(false);
                    if (tab.id === 'live') setLiveTick((t) => t + 1);
                  }}
                  className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    active
                      ? 'bg-[#2b221c] text-[#fffdf7] shadow-[1px_1px_0px_#d9653b]'
                      : 'text-[#4e3f33] hover:text-[#2b221c]'
                  }`}
                >
                  {tab.id === 'live' ? (
                    <Radio className={`w-3 h-3 ${active ? 'text-[#f4b942] animate-pulse' : ''}`} />
                  ) : isBest ? (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#d9653b]"
                      title="Best frame picked by Gemini"
                    />
                  ) : null}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {canShowBox && (
              <button
                onClick={() => setShowAiBox((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border border-[#2b221c] flex items-center gap-1 cursor-pointer ${
                  showAiBox
                    ? 'bg-[#ffe49e] text-[#2b221c]'
                    : 'bg-[#f8f0df] text-[#5b4c40] hover:bg-[#efe3ca]'
                }`}
                title="Toggle Gemini face/subject crop box"
              >
                <Scan className="w-3 h-3" />
                <span>AI Box</span>
              </button>
            )}
            <button
              onClick={() => setZoomed((z) => !z)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border border-[#2b221c] flex items-center gap-1 cursor-pointer ${
                zoomed
                  ? 'bg-[#2b221c] text-[#fffdf7]'
                  : 'bg-[#f8f0df] text-[#2b221c] hover:bg-[#efe3ca]'
              }`}
              title={zoomed ? 'Fit full photo to screen' : 'Zoom in 2× (drag to pan)'}
            >
              {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span>{zoomed ? '1× Fit' : '2× Zoom'}</span>
            </button>
            {mode === 'live' && (
              <button
                onClick={() => setLiveTick((t) => t + 1)}
                className="p-1.5 rounded-full border border-[#2b221c] bg-[#f8f0df] hover:bg-[#efe3ca] cursor-pointer"
                title="Refresh live snapshot"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Full-Size Photo Viewport */}
        <div
          className={`relative bg-[#181412] flex-1 min-h-[240px] ${
            zoomed
              ? 'overflow-auto touch-pan-x touch-pan-y cursor-zoom-out'
              : 'overflow-hidden flex items-center justify-center cursor-zoom-in'
          }`}
          onClick={() => setZoomed((z) => !z)}
        >
          {imageSrc ? (
            <div
              className={
                zoomed
                  ? 'relative w-[195%] sm:w-[175%] max-w-none'
                  : 'relative w-full h-full flex items-center justify-center'
              }
            >
              <div className="relative inline-block max-w-full">
                <img
                  src={imageSrc}
                  alt={
                    mode === 'live'
                      ? 'Front Doorbell Live View'
                      : `Front Door HD Snapshot Frame ${mode}`
                  }
                  className={
                    zoomed
                      ? 'block w-full h-auto select-none'
                      : 'block max-w-full max-h-[62dvh] w-auto h-auto object-contain select-none'
                  }
                />
                {showAiBox && canShowBox && parsed.box && (
                  <div
                    className="pointer-events-none absolute border-2 border-[#f4b942] rounded-md shadow-[0_0_0_1px_rgba(43,34,28,0.8)]"
                    style={{
                      top: `${parsed.box.ymin / 10}%`,
                      left: `${parsed.box.xmin / 10}%`,
                      height: `${(parsed.box.ymax - parsed.box.ymin) / 10}%`,
                      width: `${(parsed.box.xmax - parsed.box.xmin) / 10}%`,
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 px-6 text-center text-[#d6c7b4] space-y-2">
              <Camera className="w-8 h-8 mx-auto text-[#f4b942]" />
              <div className="text-sm font-semibold text-[#fffdf7]">
                {connectionMode === 'live'
                  ? 'Loading full-size doorbell snapshot…'
                  : 'Connecting to Home Assistant…'}
              </div>
              <div className="text-xs opacity-75">
                Full 2560×1920 snapshot will appear automatically once connected.
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls: Guarded Front Lock + Raw JPEG Link */}
        <div className="px-3.5 sm:px-4 py-2.5 border-t-[1.5px] border-[#2b221c] bg-[#f8f0df] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            onClick={handleLockClick}
            className={`px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] transition ${
              confirmUnlock
                ? 'bg-[#d9482b] text-white'
                : isLocked
                ? 'bg-[#fffdf7] text-[#2b221c] hover:bg-[#efe3ca]'
                : 'bg-[#e5f0e7] text-[#225432] hover:bg-[#d5e8d9]'
            }`}
          >
            {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>
              {confirmUnlock
                ? isLocked
                  ? 'Tap Again to UNLOCK'
                  : 'Tap Again to LOCK'
                : isLocked
                ? 'Unlock Front Door'
                : 'Lock Front Door'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-1 rounded-full text-[10.5px] font-bold border ${
                isLocked
                  ? 'bg-[#e5f0e7] border-[#4f8f5f]/50 text-[#225432]'
                  : 'bg-[#ffe2d9] border-[#d9482b] text-[#9e2c13]'
              }`}
            >
              Front Lock: {lockState}
            </span>
            {rawOpenHref && connectionMode === 'live' && (
              <a
                href={rawOpenHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#fffdf7] hover:bg-[#efe3ca] border border-[#2b221c] inline-flex items-center gap-1 text-[#2b221c]"
                title="Open raw JPEG in a new tab (for saving to Photos)"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Raw Photo</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
