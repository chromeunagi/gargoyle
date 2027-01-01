import React, { useEffect, useRef, useState } from 'react';
import {
  Lightbulb,
  Video,
  ShieldCheck,
  Tv,
  Radio,
  Layers,
  Compass,
  RotateCcw,
  Home,
  Sun,
  Moon,
  Cloud,
  CloudRain,
  CloudDrizzle,
  CloudLightning,
  CloudFog,
  Sunset,
  Wind,
  Wifi,
  Lock,
  Unlock,
  BellRing,
  Car,
  RefreshCw,
  Sparkles,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  Eye,
  Power,
  PencilRuler,
  Play,
  Pause,
  Zap,
  Flame,
  Thermometer,
  Blinds,
  Clock,
  Droplets,
  Maximize2,
} from 'lucide-react';
import {
  GARAGE_DEHUMIDIFIER_ID,
  RIVIAN_DEVICE_ID,
  SMART_DEVICES,
  type DeviceCategory,
} from '../data/devices';
import {
  useHomeStore,
  entitySupportsBrightness,
  type CameraFocusPreset,
  type DrivewayLineup,
} from '../store/useHomeStore';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  INSPO_PRESET_TOGGLES,
  hasAnyInspoToggle,
  type InspoToggles,
} from '../data/futureLayout';
import { resolveWeatherMood } from '../utils/weatherMood';
import { WeatherForecastModal } from './WeatherForecastModal';
import { DoorbellSnapshotModal } from './DoorbellSnapshotModal';
import { computeSuggestedActions, type SuggestedActionItem } from '../utils/suggestedActions';
import { resolveDockAssignments } from '../utils/robotDocks';

const CATEGORY_META: { id: DeviceCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'lighting', label: 'Lamps & Bistro', icon: <Lightbulb className="w-3.5 h-3.5" /> },
  { id: 'cameras', label: 'Cameras & FOV', icon: <Video className="w-3.5 h-3.5" /> },
  { id: 'security', label: 'Lock & Garage', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'media', label: 'TV & Speakers', icon: <Tv className="w-3.5 h-3.5" /> },
  { id: 'sensors', label: 'Sensors & Robot Vacs', icon: <Radio className="w-3.5 h-3.5" /> },
];

const DRIVEWAY_LINEUP_LABELS: Record<DrivewayLineup, string> = {
  live_ha: 'Cars: Live AI',
  street_3: 'Cars: Preview 2 + Street CX-9',
  all_3: 'Cars: Preview All 3 (Block-In)',
  r2_cx9: 'Cars: Preview R2 + CX-9',
  miata_r2: 'Cars: Preview Miata + R2',
  miata_cx9: 'Cars: Preview Miata + CX-9',
  empty: 'Cars: Preview Empty',
};

function formatLiveDrivewayLabel(rawJson?: string): { pill: string; detail: string } {
  if (!rawJson || !rawJson.trim().startsWith('{')) {
    return { pill: 'Cars: Live AI', detail: 'Waiting for Home Assistant driveway scan...' };
  }
  try {
    const p = JSON.parse(rawJson) as Record<string, string>;
    const names: Record<string, string> = {
      miata: 'Miata',
      rivian_r2: 'Rivian R2',
      cx9: 'CX-9',
      guest: 'Guest',
    };
    const active = [
      ...[p.fl, p.fr, p.rb]
        .filter((c) => c && c !== 'none')
        .map((c) => names[c] || c),
      ...(p.st && p.st !== 'none' ? [`${names[p.st] || p.st} (Street)`] : []),
    ];
    const summary = active.length > 0 ? active.join(' + ') : 'Empty';
    const blockNote = p.rb && p.rb !== 'none' ? ' (Blocking In)' : '';
    return {
      pill: `Cars: Live • ${summary}${blockNote}`,
      detail: `Last AI scan ${p.updated || 'recently'} (${p.src || 'auto'})`,
    };
  } catch {
    return { pill: 'Cars: Live AI', detail: 'Invalid JSON in input_text.driveway_cars_state' };
  }
}

  const FLOOR_PRESETS: { id: CameraFocusPreset; label: string; sub: string }[] = [
  { id: 'all', label: 'Whole Property', sub: 'Full Driveway & Yard' },
  { id: 'front', label: 'Front & Driveway', sub: 'Pergola, Star & Cars' },
  { id: 'skydeck', label: 'L4 Sky Roof Deck', sub: 'Louver Pergola & Spiral' },
  { id: 'roofdeck', label: 'L3 Front Terrace', sub: "Y=16' Walk-Out Deck" },
  { id: 'decks', label: 'Backyard & Patio', sub: "Hot Tub & 30'×25' Yard" },
  { id: 'floor3', label: 'L3 • Upstairs', sub: 'Bedroom, Office, Bath' },
  { id: 'floor2', label: 'L2 • Main Floor', sub: 'Living, Kitchen, Dog Rm' },
  { id: 'floor1', label: 'L1 • Garage Cutaway', sub: 'Garage & Full Driveway' },
];

const FLOOR_SCRUB_SEGMENTS: {
  id: CameraFocusPreset;
  short: string;
  title: string;
  sub: string;
}[] = [
  { id: 'all', short: 'All', title: 'Whole House', sub: 'All 3 Levels' },
  { id: 'floor3', short: '3', title: 'L3 • Upstairs', sub: 'Bedroom & Office' },
  { id: 'floor2', short: '2', title: 'L2 • Main Floor', sub: 'Living, Kitchen & Yard' },
  { id: 'floor1', short: '1', title: 'L1 • Garage', sub: 'Garage & Driveway' },
];

export const StorybookUI: React.FC = () => {
  const {
    connectionMode,
    autoConnectDone,
    haUrl,
    haToken,
    connectionError,
    entities,
    focusPreset,
    drivewayLineup,
    hourlyForecast,
    garagePreviewMode,
    scanningDriveway,
    exploded,
    dollhouse,
    showAllPins,
    haModalOpen,
    selectedDeviceId,
    activeCategories,
    events,
    setFocusPreset,
    cycleDrivewayLineup,
    setDrivewayLineup,
    replayDrivewayArrival,
    setWeatherModalOpen,
    toggleGaragePreview,
    scanDrivewayNow,
    toggleExploded,
    toggleDollhouse,
    toggleShowAllPins,
    setHaModalOpen,
    selectDevice,
    toggleCategory,
    toggleDevice,
    setLightBrightness,
    coverCommand,
    setCoverPosition,
    setInputNumber,
    toggleInputBoolean,
    setInputTime,
    triggerScenario,
    runSuggestedAction,
    vacuumCommand,
    toggleRivianPreheat,
    signInWithHomeAssistant,
    connectLiveHA,
    disconnectHA,
  } = useHomeStore();

  const [rightTab, setRightTab] = useState<'inspector' | 'directory'>('inspector');
  const [showTokenGateForm, setShowTokenGateForm] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [suggestionsCollapsed, setSuggestionsCollapsed] = useState(false);
  const [urlInput, setUrlInput] = useState(haUrl);
  const [tokenInput, setTokenInput] = useState(haToken);
  const [guardConfirmId, setGuardConfirmId] = useState<string | null>(null);
  const [doorbellModalOpen, setDoorbellModalOpen] = useState(false);
  const [doorbellPreferredFrame, setDoorbellPreferredFrame] = useState<'1' | '2' | null>(null);
  const [inspoModalOpen, setInspoModalOpen] = useState(false);
  const secretTapCountRef = useRef<{ count: number; timer: number | null }>({
    count: 0,
    timer: null,
  });

  // Mobile (< 768px) 4-Tab Thumb Dock + 2-level progressive disclosure state
  type MobileDockTab = 'views' | 'control' | 'scenes' | 'more';
  type MobileControlGroup = 'lights' | 'security' | 'cameras' | 'vac_media';
  type MobileMoreGroup = 'cars' | 'life' | 'system' | 'inspo';
  const [mobileTab, setMobileTab] = useState<MobileDockTab | null>(null);
  const [mobileControlGroup, setMobileControlGroup] = useState<MobileControlGroup | null>(null);
  const [mobileMoreGroup, setMobileMoreGroup] = useState<MobileMoreGroup | null>(null);

  // Tactile vertical floor scrubber state (supports both single tap & continuous thumb slide)
  const [scrubCalloutVisible, setScrubCalloutVisible] = useState(false);
  const scrubHideTimerRef = useRef<number | null>(null);
  const scrubSessionRef = useRef<{
    active: boolean;
    startPreset: CameraFocusPreset;
    lastPreset: CameraFocusPreset;
    moved: boolean;
    handledClickUntil: number;
  }>({
    active: false,
    startPreset: 'all',
    lastPreset: 'all',
    moved: false,
    handledClickUntil: 0,
  });

  // Long-press helper for light rows (tap = toggle immediately, hold = open brightness/detail menu)
  const lightRowHoldRef = useRef<{
    timer: number | null;
    down: boolean;
    sx: number;
    sy: number;
    moved: boolean;
    longPressed: boolean;
    suppressClickUntil: number;
  }>({
    timer: null,
    down: false,
    sx: 0,
    sy: 0,
    moved: false,
    longPressed: false,
    suppressClickUntil: 0,
  });

  useEffect(() => {
    return () => {
      if (scrubHideTimerRef.current !== null) {
        window.clearTimeout(scrubHideTimerRef.current);
      }
      if (lightRowHoldRef.current.timer !== null) {
        window.clearTimeout(lightRowHoldRef.current.timer);
      }
    };
  }, []);

  const inspoPreset = useLayoutStore((s) => s.inspoPreset) ?? 'off';
  const rawInspoToggles = useLayoutStore((s) => s.inspoToggles);
  const inspoToggles: InspoToggles = {
    ...INSPO_PRESET_TOGGLES.off,
    ...(rawInspoToggles || {}),
  };
  const setInspoPreset = useLayoutStore((s) => s.setInspoPreset);
  const toggleInspoModule = useLayoutStore((s) => s.toggleInspoModule);
  const inspoActive = hasAnyInspoToggle(inspoToggles);

  const resolveScrubPresetFromY = (
    el: HTMLElement,
    clientY: number,
    segments: typeof FLOOR_SCRUB_SEGMENTS
  ): CameraFocusPreset => {
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (clientY - rect.top) / Math.max(1, rect.height)));
    const idx = Math.floor(ratio * segments.length);
    return segments[idx].id;
  };

  const renderFloorScrubberPill = (side: 'left' | 'right') => {
    const scrubSegments = inspoToggles.skyDeckOnL3
      ? [
          FLOOR_SCRUB_SEGMENTS[0],
          {
            id: 'skydeck' as CameraFocusPreset,
            short: '4',
            title: 'L4 • Sky Roof Deck',
            sub: 'Louver Pergola & Spiral',
          },
          ...FLOOR_SCRUB_SEGMENTS.slice(1),
        ]
      : FLOOR_SCRUB_SEGMENTS;
    const activeSliceIdx = scrubSegments.findIndex((s) => s.id === focusPreset);
    const activeMeta =
      scrubSegments.find((s) => s.id === focusPreset) ||
      FLOOR_PRESETS.find((f) => f.id === focusPreset) ||
      scrubSegments[0];
    const showBadge =
      side === 'right' ? scrubCalloutVisible || focusPreset !== 'all' : scrubCalloutVisible;

    return (
      <div
        className={`flex items-center gap-2 ${
          side === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        {side === 'right' && showBadge && (
          <button
            type="button"
            onClick={() => setFocusPreset('all', { preserveOrbit: true })}
            className="pointer-events-auto storybook-card rounded-2xl px-2.5 py-1.5 text-right leading-tight cursor-pointer transition-opacity"
            title="Tap to return to Whole House"
          >
            <div className="text-[11px] font-bold text-[#2b221c]">
              {'title' in activeMeta ? activeMeta.title : activeMeta.label}
            </div>
            <div className="text-[9.5px] font-medium text-[#6e5d4f]">{activeMeta.sub}</div>
          </button>
        )}

        <div
          role="group"
          aria-label="Floor level scrubber"
          onPointerDown={(e) => {
            if (e.clientX === 0 && e.clientY === 0) return;
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic pointer capture errors
            }
            if (scrubHideTimerRef.current !== null) {
              window.clearTimeout(scrubHideTimerRef.current);
              scrubHideTimerRef.current = null;
            }
            setScrubCalloutVisible(true);
            const next = resolveScrubPresetFromY(e.currentTarget, e.clientY, scrubSegments);
            scrubSessionRef.current = {
              active: true,
              startPreset: focusPreset,
              lastPreset: next,
              moved: false,
              handledClickUntil: performance.now() + 500,
            };
            if (next !== focusPreset) {
              setFocusPreset(next, { preserveOrbit: true });
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate?.(8);
              }
            }
          }}
          onPointerMove={(e) => {
            if (!scrubSessionRef.current.active) return;
            e.stopPropagation();
            const next = resolveScrubPresetFromY(e.currentTarget, e.clientY, scrubSegments);
            if (next !== scrubSessionRef.current.lastPreset) {
              scrubSessionRef.current.moved = true;
              scrubSessionRef.current.lastPreset = next;
              scrubSessionRef.current.handledClickUntil = performance.now() + 500;
              setFocusPreset(next, { preserveOrbit: true });
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate?.(8);
              }
            }
          }}
          onPointerUp={(e) => {
            if (!scrubSessionRef.current.active) return;
            e.stopPropagation();
            const sess = scrubSessionRef.current;
            sess.active = false;
            sess.handledClickUntil = performance.now() + 350;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            if (!sess.moved && sess.lastPreset === sess.startPreset) {
              // Second tap on the active floor resets camera angle cleanly to home isometric view
              setFocusPreset(sess.lastPreset, { preserveOrbit: false });
            }
            scrubHideTimerRef.current = window.setTimeout(() => {
              setScrubCalloutVisible(false);
            }, 1100);
          }}
          onPointerCancel={(e) => {
            scrubSessionRef.current.active = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            scrubHideTimerRef.current = window.setTimeout(() => {
              setScrubCalloutVisible(false);
            }, 700);
          }}
          className="pointer-events-auto relative w-11 p-1 rounded-2xl storybook-card flex flex-col gap-0.5 select-none touch-none"
          title="Tap or slide up/down to peel floors (All • 3 • 2 • 1)"
        >
          {/* Smooth sliding dark-espresso active thumb indicator */}
          {activeSliceIdx >= 0 && (
            <div
              aria-hidden="true"
              className="absolute left-1 right-1 top-1 h-10 rounded-xl bg-[#2b221c] shadow-[1.5px_1.5px_0px_#d9653b] transition-transform duration-150 ease-out pointer-events-none"
              style={{ transform: `translateY(${activeSliceIdx * 42}px)` }}
            />
          )}

          {scrubSegments.map((seg, idx) => {
            const active = focusPreset === seg.id;
            const prevActive = idx > 0 && focusPreset === scrubSegments[idx - 1].id;
            return (
              <React.Fragment key={seg.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (performance.now() < scrubSessionRef.current.handledClickUntil) return;
                    setFocusPreset(seg.id, { preserveOrbit: seg.id !== focusPreset });
                  }}
                  aria-pressed={active}
                  aria-label={seg.title}
                  className={`relative z-10 h-10 w-full rounded-xl flex items-center justify-center font-bold text-xs cursor-pointer transition-colors ${
                    active ? 'text-[#fffdf7]' : 'text-[#2b221c] hover:bg-[#efe3ca]/60'
                  } ${
                    idx > 0 && !active && !prevActive ? 'border-t border-[#2b221c]/15' : ''
                  }`}
                >
                  {seg.short}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {side === 'left' && showBadge && (
          <div className="pointer-events-none storybook-card rounded-2xl px-2.5 py-1.5 text-left leading-tight">
            <div className="text-[11px] font-bold text-[#2b221c]">
              {'title' in activeMeta ? activeMeta.title : activeMeta.label}
            </div>
            <div className="text-[9.5px] font-medium text-[#6e5d4f]">{activeMeta.sub}</div>
          </div>
        )}
      </div>
    );
  };

  const selectedDevice = SMART_DEVICES.find((d) => d.id === selectedDeviceId) || null;
  const layoutItems = useLayoutStore((s) => s.items);
  const updateLayoutItem = useLayoutStore((s) => s.updateItem);
  const inspoParentGroupRef = useRef<'life' | 'system'>('system');

  const handleSecretHouseIconTap = () => {
    if (secretTapCountRef.current.timer !== null) {
      window.clearTimeout(secretTapCountRef.current.timer);
    }
    secretTapCountRef.current.count += 1;
    if (secretTapCountRef.current.count >= 3) {
      secretTapCountRef.current.count = 0;
      setInspoModalOpen(true);
      return;
    }
    secretTapCountRef.current.timer = window.setTimeout(() => {
      secretTapCountRef.current.count = 0;
    }, 900);
  };

  const INSPO_MODULES: {
    key: keyof InspoToggles;
    title: string;
    badge: string;
    desc: string;
    jumpPreset: CameraFocusPreset;
  }[] = [
    {
      key: 'skyDeckOnL3',
      title: 'Top-of-L3 Sky Deck + Louvered Pergola + Spiral',
      badge: '+628 sf • 0 FAR',
      desc: "Y=24' pedestal deck, 2.7' privacy setback, bioclimatic sun louvers, West ZipScreen, wet bar & 2-story spiral",
      jumpPreset: 'skydeck',
    },
    {
      key: 'steppedL3AndRoofDeck',
      title: 'Spa Master (Soaking Tub + 2 Closets) + Bay Office',
      badge: '+293 sf • 0.72 FAR',
      desc: "Clara's soaking tub + glass rain shower, 12.4' dual wardrobes, Sam's Bay office, 2 kids' rooms & L3 terrace",
      jumpPreset: 'floor3',
    },
    {
      key: 'openPeninsulaKitchen',
      title: 'Kitchen Finish Refresh + 6-Seat Dining',
      badge: 'As-Is Layout',
      desc: 'Keeps existing kitchen walls/layout intact — upgrades walnut/cream finishes, induction top & 6-seat dining',
      jumpPreset: 'floor2',
    },
    {
      key: 'garageInteriorStair',
      title: 'Laundry-to-Garage Stair + Rivian NACS',
      badge: '13 Steps + EV',
      desc: 'Dry indoor oak stair from Laundry/Mudroom into rear-right of garage (foyer untouched!)',
      jumpPreset: 'floor1',
    },
    {
      key: 'gardenPlayroomAndWfh',
      title: 'Playroom Sightline + Guest Flex + DIY Balcony Garden',
      badge: 'DIY + Pocket Door',
      desc: 'Keeps existing backyard slider! Swaps interior playroom door to glass + guest suite & DIY balcony planters',
      jumpPreset: 'floor2',
    },
  ];

  const renderInspoControlsBody = (onNavigate?: () => void) => {
    const estGla = 1650 + (inspoToggles.steppedL3AndRoofDeck ? 293 : 0);
    const estFar = (estGla / 2700).toFixed(2);
    const bedBath = inspoToggles.steppedL3AndRoofDeck ? '4BR + Office / 3BA' : '3BR / 2BA';
    const skyDeckSf = inspoToggles.skyDeckOnL3
      ? inspoToggles.steppedL3AndRoofDeck
        ? 628
        : 399
      : 0;
    const totalRoofDeckSf = skyDeckSf + (inspoToggles.steppedL3AndRoofDeck ? 269 : 0);

    return (
      <div className="space-y-3 text-xs">
        {/* Live Brisbane Zoning & Square-Footage Telemetry Banner */}
        <div className="p-2.5 rounded-xl bg-[#eef4f8] border-[1.5px] border-[#2b221c] flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#3b5d78]">
              Brisbane R-1 Stepped-Lot Check (BMC §17.02.400)
            </div>
            <div className="font-bold text-[#2b221c] mt-0.5">
              {estGla.toLocaleString()} sf GLA • {bedBath}
              {totalRoofDeckSf > 0 ? ` + ${totalRoofDeckSf} sf Roof Decks` : ''}
            </div>
          </div>
          <div className="text-right font-mono-tech text-[10px]">
            <div className="px-2 py-0.5 rounded-full bg-[#d5eadb] border border-[#2b221c] font-bold text-[#225432]">
              FAR {estFar} ≤ 0.72
            </div>
            <div className="text-[#52606d] mt-0.5">
              {inspoToggles.skyDeckOnL3
                ? "Pergola 24'–28.5' < 30' Cap"
                : inspoToggles.steppedL3AndRoofDeck
                ? "Deck Rail 19.3' < 30' Cap"
                : 'Within Existing Shell'}
            </div>
          </div>
        </div>

        {/* 4 Phased Architectural Presets */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
            Phased Build Roadmap (Tap to Render Each Phase in 3D)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                {
                  id: 'off',
                  title: 'Current',
                  sub: 'Live 1,650 sf',
                },
                {
                  id: 'phase1',
                  title: 'Phase 1',
                  sub: 'Stair + Finishes',
                },
                {
                  id: 'phase2',
                  title: 'Phase 2',
                  sub: '4BR + Spa Bath',
                },
                {
                  id: 'forever',
                  title: 'Phase 3',
                  sub: '+ L4 Sky Deck',
                },
              ] as const
            ).map((p) => {
              const active = inspoPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setInspoPreset(p.id);
                    if (p.id === 'forever') {
                      setFocusPreset('skydeck');
                    } else if (p.id === 'phase2') {
                      setFocusPreset('floor3');
                    } else if (p.id === 'phase1') {
                      setFocusPreset('floor2', { preserveOrbit: true });
                    } else if (focusPreset === 'roofdeck' || focusPreset === 'skydeck') {
                      setFocusPreset('all', { preserveOrbit: true });
                    }
                  }}
                  className={`p-2 rounded-xl border-[1.5px] border-[#2b221c] text-left cursor-pointer transition ${
                    active
                      ? 'bg-[#2b221c] text-[#fffdf7] shadow-[2px_2px_0px_#d9653b]'
                      : 'bg-[#f8f0df] hover:bg-[#efe3ca] text-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c]'
                  }`}
                >
                  <div className="font-bold text-[11.5px] leading-tight">{p.title}</div>
                  <div
                    className={`text-[9.5px] mt-0.5 ${
                      active ? 'text-[#f4b942]' : 'text-[#6e5d4f]'
                    }`}
                  >
                    {p.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mix-and-Match Remodel Modules */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
            Mix &amp; Match Architectural Modules
          </div>
          <div className="space-y-1.5">
            {INSPO_MODULES.map((mod) => {
              const on = inspoToggles[mod.key];
              return (
                <div
                  key={mod.key}
                  className={`p-2.5 rounded-xl border-[1.5px] transition ${
                    on
                      ? 'bg-[#fdf3dc] border-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c]'
                      : 'bg-[#f8f0df]/75 border-[#2b221c]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleInspoModule(mod.key)}
                      className="flex-1 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[12px] text-[#2b221c]">{mod.title}</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-[#efe3ca] border border-[#2b221c]/40 font-mono-tech text-[9.5px] font-bold text-[#4e3f33]">
                          {mod.badge}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#6e5d4f] leading-snug mt-0.5">
                        {mod.desc}
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleInspoModule(mod.key)}
                        className={`px-2.5 py-1 rounded-full font-mono-tech text-[10px] font-bold border border-[#2b221c] cursor-pointer ${
                          on ? 'bg-[#d9653b] text-white' : 'bg-[#fffdf7] text-[#6e5d4f]'
                        }`}
                      >
                        {on ? 'ON' : 'OFF'}
                      </button>
                      {on && (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusPreset(mod.jumpPreset);
                            onNavigate?.();
                          }}
                          className="text-[10px] font-bold text-[#3b5d78] underline cursor-pointer"
                        >
                          Fly here →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 1-Tap Camera Tour Bar when Inspo is Active */}
        {inspoActive && (
          <div className="pt-1.5 border-t border-[#2b221c]/20 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
              Quick 3D Remodel Camera Tour
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ...(inspoToggles.skyDeckOnL3
                    ? ([{ id: 'skydeck', label: '✦ L4 Sky Deck' }] as const)
                    : []),
                  ...(inspoToggles.steppedL3AndRoofDeck
                    ? ([
                        { id: 'roofdeck', label: 'L3 Front Terrace' },
                        { id: 'floor3', label: 'Master + Bay Office' },
                      ] as const)
                    : []),
                  { id: 'front', label: 'Curb Appeal' },
                  { id: 'floor2', label: 'Kitchen & Laundry' },
                  { id: 'floor1', label: 'Laundry→Garage Stair' },
                  { id: 'all', label: 'Whole Property' },
                ] as { id: CameraFocusPreset; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setFocusPreset(cam.id);
                    onNavigate?.();
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border border-[#2b221c] cursor-pointer ${
                    focusPreset === cam.id
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'bg-[#fffdf7] hover:bg-[#efe3ca] text-[#2b221c]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };
  const vacPositions = useHomeStore((s) => s.vacPositions);
  const selectedEntity = selectedDevice
    ? entities[selectedDevice.id] || { state: 'unknown', attributes: {} }
    : null;

  // On mobile phones, tapping any 3D device automatically opens the thumb-zone Control sheet onto Device Detail
  useEffect(() => {
    if (selectedDeviceId) {
      setRightTab('inspector');
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobileTab('control');
      }
    }
  }, [selectedDeviceId]);

  // Tapping empty 3D sky/ground dismisses any open mobile thumb sub-sheet cleanly
  useEffect(() => {
    const onCanvasMissed = () => {
      setMobileTab(null);
    };
    window.addEventListener('storybook-canvas-missed', onCanvasMissed);
    return () => window.removeEventListener('storybook-canvas-missed', onCanvasMissed);
  }, []);

  // Auto-open Full-Size Front Door Snapshot Lightbox when launched from an iOS doorbell notification
  // (?front_door_alert=1 or ?front_door_alert=2 on either the iframe or its same-origin HA parent).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const consumeAlertParam = (win: Window): boolean => {
      try {
        const sp = new URLSearchParams(win.location.search);
        const flag = sp.get('front_door_alert');
        if (!flag) return false;
        setDoorbellPreferredFrame(flag === '2' ? '2' : flag === '1' ? '1' : null);
        setDoorbellModalOpen(true);
        sp.delete('front_door_alert');
        const nextQuery = sp.toString();
        const nextUrl = `${win.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${win.location.hash}`;
        win.history.replaceState(win.history.state, '', nextUrl);
        return true;
      } catch {
        return false;
      }
    };

    const checkAllWindows = () => {
      if (consumeAlertParam(window)) return;
      if (window.parent && window.parent !== window) {
        consumeAlertParam(window.parent);
      }
    };

    checkAllWindows();
    const onVis = () => {
      if (document.visibilityState === 'visible') checkAllWindows();
    };
    window.addEventListener('focus', checkAllWindows);
    document.addEventListener('visibilitychange', onVis);

    let parentAttached = false;
    try {
      if (window.parent && window.parent !== window) {
        window.parent.addEventListener('popstate', checkAllWindows);
        window.parent.addEventListener('location-changed', checkAllWindows);
        window.parent.addEventListener('focus', checkAllWindows);
        parentAttached = true;
      }
    } catch {
      // Cross-origin parent (dev proxy) — ignore
    }

    return () => {
      window.removeEventListener('focus', checkAllWindows);
      document.removeEventListener('visibilitychange', onVis);
      if (parentAttached) {
        try {
          window.parent.removeEventListener('popstate', checkAllWindows);
          window.parent.removeEventListener('location-changed', checkAllWindows);
          window.parent.removeEventListener('focus', checkAllWindows);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const activeLightsCount = SMART_DEVICES.filter(
    (d) =>
      (d.domain === 'light' || (d.domain === 'switch' && d.category === 'lighting')) &&
      entities[d.id]?.state === 'on'
  ).length;
  const lockState = entities['lock.entry_way_encode_plus']?.state || 'locked';
  const garageState = entities['cover.garage_door']?.state || 'closed';
  const donutWatts = entities['sensor.lamp_donut_living_power']?.state || '1.5';

  const handleGuardedAction = (id: string) => {
    if (guardConfirmId === id) {
      toggleDevice(id);
      setGuardConfirmId(null);
    } else {
      setGuardConfirmId(id);
      setTimeout(() => {
        setGuardConfirmId((cur) => (cur === id ? null : cur));
      }, 4000);
    }
  };

  const renderSuggestedIcon = (kind: SuggestedActionItem['iconKind']) => {
    const cls = 'w-3.5 h-3.5 shrink-0';
    switch (kind) {
      case 'lock':
        return <Lock className={`${cls} text-[#d9482b]`} />;
      case 'garage':
        return <Home className={`${cls} text-[#d9482b]`} />;
      case 'camera':
        return <Video className={`${cls} text-[#d9482b]`} />;
      case 'lamp':
        return <Lightbulb className={`${cls} text-[#d97925]`} />;
      case 'sun':
        return <Sun className={`${cls} text-[#c97a16]`} />;
      case 'sparkles':
        return <Sparkles className={`${cls} text-[#d9653b]`} />;
      case 'tv':
        return <Tv className={`${cls} text-[#b85d19]`} />;
      case 'moon':
        return <Moon className={`${cls} text-[#4c628a]`} />;
      case 'car':
      default:
        return <Car className={`${cls} text-[#437352]`} />;
    }
  };

  const renderSelectedDeviceDetail = () => {
    if (!selectedDevice || !selectedEntity) return null;
    return (
      <>
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="px-2 py-0.5 rounded-md bg-[#efe3ca] border border-[#2b221c] text-[10px] font-bold">
              Level {selectedDevice.floor} • {selectedDevice.room}
            </span>
            <span className="font-mono-tech text-[10px] text-[#6e5d4f] truncate max-w-[140px]">
              {selectedDevice.id}
            </span>
          </div>
          <h2 className="font-serif-display text-lg font-bold mt-1.5">{selectedDevice.name}</h2>
        </div>

        {/* Interactive Controls by Domain */}
        {(selectedDevice.domain === 'light' || selectedDevice.domain === 'switch') && (() => {
          const isDehum = selectedDevice.id === GARAGE_DEHUMIDIFIER_ID;
          const dehumPower = Number(entities['sensor.dehumidifier_garage_power']?.state);
          const dehumWatts = Number.isFinite(dehumPower) ? Math.round(dehumPower) : null;
          const dehumRunning =
            isDehum &&
            selectedEntity.state === 'on' &&
            (entities['binary_sensor.garage_dehumidifier_running']?.state === 'on' ||
              (dehumWatts !== null && dehumWatts > 150));
          const isConfirming = guardConfirmId === selectedDevice.id;
          return (
          <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">
                {isDehum ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Droplets
                      className={`w-3.5 h-3.5 ${
                        dehumRunning
                          ? 'text-[#2b8fa3]'
                          : selectedEntity.state === 'on'
                          ? 'text-[#5b9269]'
                          : 'text-[#6e5d4f]'
                      }`}
                    />
                    <span
                      className={
                        dehumRunning
                          ? 'text-[#1c6475]'
                          : selectedEntity.state === 'on'
                          ? 'text-[#3a6b48]'
                          : 'text-[#6e5d4f]'
                      }
                    >
                      {selectedEntity.state !== 'on'
                        ? 'PLUG OFF'
                        : dehumRunning
                        ? `RUNNING${dehumWatts !== null ? ` • ${dehumWatts}W` : ''}`
                        : 'STANDBY'}
                    </span>
                  </span>
                ) : (
                  <>
                    Power State:{' '}
                    <span
                      className={
                        selectedEntity.state === 'on' ? 'text-[#d9653b]' : 'text-[#6e5d4f]'
                      }
                    >
                      {selectedEntity.state.toUpperCase()}
                    </span>
                  </>
                )}
              </span>
              <button
                onClick={() =>
                  selectedDevice.guarded
                    ? handleGuardedAction(selectedDevice.id)
                    : toggleDevice(selectedDevice.id)
                }
                className={`px-3.5 py-1.5 rounded-full font-bold flex items-center gap-1.5 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] ${
                  isConfirming
                    ? 'bg-[#d9482b] text-white'
                    : selectedEntity.state === 'on'
                    ? isDehum
                      ? 'bg-[#d9f3f8] text-[#1c6475]'
                      : 'bg-[#f4b942] text-[#2b221c]'
                    : 'bg-[#fffdf7] text-[#2b221c]'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>
                  {isConfirming
                    ? `Confirm ${selectedEntity.state === 'on' ? 'Off' : 'On'}`
                    : selectedEntity.state === 'on'
                    ? 'Turn Off'
                    : 'Turn On'}
                </span>
              </button>
            </div>
            {isDehum && (
              <div className="text-[10.5px] text-[#6e5d4f]">
                Auto-managed at 55% RH on unit • Plug stays ON after power outages (2-tap guarded off)
              </div>
            )}

            {selectedDevice.domain === 'light' &&
              (entitySupportsBrightness(selectedEntity) ? (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Warm Brightness</span>
                    <span className="font-mono-tech">
                      {selectedEntity.state === 'on'
                        ? `${Math.round(
                            ((Number(selectedEntity.attributes.brightness) || 220) / 255) * 100
                          )}%`
                        : '0%'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={
                      selectedEntity.state === 'on'
                        ? Math.round(
                            ((Number(selectedEntity.attributes.brightness) || 220) / 255) * 100
                          )
                        : 5
                    }
                    onChange={(e) =>
                      setLightBrightness(selectedDevice.id, Number(e.target.value))
                    }
                    className="w-full storybook-slider"
                  />
                </div>
              ) : (
                <div className="text-[11px] text-[#6e5d4f]">
                  On/Off smart plug lamp (hardware does not support dimming)
                </div>
              ))}
          </div>
          );
        })()}

        {/* Motorized Window Blinds / Shades (Non-Guarded Cover) */}
        {selectedDevice.domain === 'cover' &&
          !selectedDevice.guarded &&
          (() => {
            const st = selectedEntity.state;
            const rawPos = selectedEntity.attributes?.current_position;
            const pos =
              typeof rawPos === 'number' && Number.isFinite(rawPos)
                ? Math.max(0, Math.min(100, Math.round(rawPos)))
                : st === 'closed'
                ? 0
                : 100;
            const isUnavail = st === 'unavailable' || st === 'unknown';

            const lowStopRaw = Number(entities['input_number.bedroom_blinds_low_stop']?.state);
            const lowStop = Number.isFinite(lowStopRaw)
              ? Math.max(0, Math.min(50, Math.round(lowStopRaw)))
              : 3;
            const openStopRaw = Number(entities['input_number.bedroom_blinds_open_stop']?.state);
            const openStop = Number.isFinite(openStopRaw)
              ? Math.max(50, Math.min(100, Math.round(openStopRaw)))
              : 100;

            const morningOn =
              entities['input_boolean.bedroom_blinds_morning_schedule']?.state === 'on';
            const openTimeRaw =
              entities['input_datetime.bedroom_blinds_open_time']?.state || '08:00:00';
            const openTimeHHMM = openTimeRaw.slice(0, 5);

            const eveningOn =
              entities['input_boolean.bedroom_blinds_evening_schedule']?.state === 'on';
            const closeTimeRaw =
              entities['input_datetime.bedroom_blinds_close_time']?.state || '21:30:00';
            const closeTimeHHMM = closeTimeRaw.slice(0, 5);

            const isClosedOrLow = st === 'closed' || pos <= lowStop + 2;
            const btn =
              'py-2 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c] bg-[#fffdf7] hover:bg-[#efe3ca] disabled:opacity-50';
            return (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold inline-flex items-center gap-1.5">
                      <Blinds className="w-4 h-4 text-[#d9653b]" />
                      <span>Shade Position</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[11px] border border-[#2b221c] ${
                        isUnavail
                          ? 'bg-[#ffe2d9] text-[#9e2c13]'
                          : isClosedOrLow
                          ? 'bg-[#d5eadb] text-[#225432]'
                          : 'bg-[#ffe8b3] text-[#7a3d0a]'
                      }`}
                    >
                      {isUnavail
                        ? 'OFFLINE'
                        : isClosedOrLow
                        ? `CLOSED • ${pos}%`
                        : `OPEN • ${pos}%`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      disabled={isUnavail}
                      onClick={() => setCoverPosition(selectedDevice.id, openStop)}
                      className={btn}
                    >
                      Open ({openStop}%)
                    </button>
                    <button
                      disabled={isUnavail}
                      onClick={() => coverCommand(selectedDevice.id, 'stop_cover')}
                      className={btn}
                    >
                      Stop
                    </button>
                    <button
                      disabled={isUnavail}
                      onClick={() => setCoverPosition(selectedDevice.id, lowStop)}
                      className={btn}
                    >
                      Close ({lowStop}%)
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Manual Open Level</span>
                      <span className="font-mono-tech">{isUnavail ? '—' : `${pos}%`}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={isUnavail}
                      value={pos}
                      onChange={(e) => setCoverPosition(selectedDevice.id, Number(e.target.value))}
                      className="w-full storybook-slider"
                    />
                  </div>

                  {isUnavail && (
                    <div className="text-[11px] text-[#9e2c13] leading-snug">
                      In Smart Life, open <strong>BLE Gateway Pro → Add existing device</strong> and
                      link <strong>BLE Roller V2</strong> so it reports online to Home Assistant.
                    </div>
                  )}
                </div>

                {/* Custom Low / Open Stop Limits */}
                <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                    Tap &amp; Schedule Stop Limits
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Closed / Low Stop</span>
                      <span className="font-mono-tech font-bold text-[#2b221c]">{lowStop}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      value={lowStop}
                      onChange={(e) =>
                        setInputNumber('input_number.bedroom_blinds_low_stop', Number(e.target.value))
                      }
                      className="w-full storybook-slider"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Max Open Stop</span>
                      <span className="font-mono-tech font-bold text-[#2b221c]">{openStop}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={100}
                      value={openStop}
                      onChange={(e) =>
                        setInputNumber(
                          'input_number.bedroom_blinds_open_stop',
                          Number(e.target.value)
                        )
                      }
                      className="w-full storybook-slider"
                    />
                  </div>
                  <div className="text-[10px] text-[#6e5d4f]">
                    Tap the Blinds icon to flip between {lowStop}% and {openStop}%. Hold to edit.
                  </div>
                </div>

                {/* Live Home Assistant Daily Schedule */}
                <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                    <Clock className="w-3 h-3 text-[#d9653b]" />
                    <span>Daily Schedule (Home Assistant)</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#fffdf7] border border-[#2b221c]">
                    <button
                      type="button"
                      onClick={() =>
                        toggleInputBoolean('input_boolean.bedroom_blinds_morning_schedule')
                      }
                      className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                    >
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#2b221c] ${
                          morningOn
                            ? 'bg-[#f4b942] text-[#2b221c]'
                            : 'bg-[#efe3ca] text-[#6e5d4f]'
                        }`}
                      >
                        {morningOn ? 'ON' : 'OFF'}
                      </span>
                      <span className="text-xs font-bold truncate">Open ({openStop}%)</span>
                    </button>
                    <input
                      type="time"
                      value={openTimeHHMM}
                      onChange={(e) =>
                        e.target.value &&
                        setInputTime('input_datetime.bedroom_blinds_open_time', e.target.value)
                      }
                      className="px-2 py-1 rounded-lg bg-[#f8f0df] border border-[#2b221c] font-mono-tech text-xs font-bold"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#fffdf7] border border-[#2b221c]">
                    <button
                      type="button"
                      onClick={() =>
                        toggleInputBoolean('input_boolean.bedroom_blinds_evening_schedule')
                      }
                      className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                    >
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#2b221c] ${
                          eveningOn
                            ? 'bg-[#f4b942] text-[#2b221c]'
                            : 'bg-[#efe3ca] text-[#6e5d4f]'
                        }`}
                      >
                        {eveningOn ? 'ON' : 'OFF'}
                      </span>
                      <span className="text-xs font-bold truncate">Close ({lowStop}%)</span>
                    </button>
                    <input
                      type="time"
                      value={closeTimeHHMM}
                      onChange={(e) =>
                        e.target.value &&
                        setInputTime('input_datetime.bedroom_blinds_close_time', e.target.value)
                      }
                      className="px-2 py-1 rounded-lg bg-[#f8f0df] border border-[#2b221c] font-mono-tech text-xs font-bold"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Guarded Lock & Garage Controls */}
        {(selectedDevice.domain === 'lock' ||
          (selectedDevice.domain === 'cover' && selectedDevice.guarded)) && (
          <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold">Current Status</span>
              <span
                className={`px-2 py-0.5 rounded-full font-bold text-[11px] border border-[#2b221c] ${
                  selectedEntity.state === 'locked' || selectedEntity.state === 'closed'
                    ? 'bg-[#d5eadb] text-[#225432]'
                    : 'bg-[#ffe2d9] text-[#9e2c13]'
                }`}
              >
                {selectedEntity.state.toUpperCase()}
              </span>
            </div>
            <button
              onClick={() => handleGuardedAction(selectedDevice.id)}
              className={`w-full py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] ${
                guardConfirmId === selectedDevice.id
                  ? 'bg-[#d9482b] text-white'
                  : 'bg-[#fffdf7] text-[#2b221c] hover:bg-[#efe3ca]'
              }`}
            >
              {selectedEntity.state === 'locked' || selectedEntity.state === 'closed' ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>
                {guardConfirmId === selectedDevice.id
                  ? `Tap again to confirm ${
                      selectedDevice.domain === 'lock'
                        ? selectedEntity.state === 'locked'
                          ? 'UNLOCK'
                          : 'LOCK'
                        : selectedEntity.state === 'closed'
                        ? 'OPEN GARAGE'
                        : 'CLOSE GARAGE'
                    }`
                  : selectedDevice.domain === 'lock'
                  ? selectedEntity.state === 'locked'
                    ? 'Unlock Front Door (Guarded)'
                    : 'Lock Front Door'
                  : selectedEntity.state === 'closed'
                  ? 'Open Garage Door (Guarded)'
                  : 'Close Garage Door'}
              </span>
            </button>
            {selectedDevice.domain === 'cover' && (
              <button
                onClick={toggleGaragePreview}
                className={`w-full py-1.5 rounded-lg font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer border border-[#2b221c]/60 ${
                  garagePreviewMode !== 'live_ha'
                    ? 'bg-[#f4b942] text-[#2b221c]'
                    : 'bg-[#efe3ca]/70 text-[#4e3f33] hover:bg-[#efe3ca]'
                }`}
                title="Preview the 4-panel overhead J-track roll-up animation in 3D without triggering your physical garage door"
              >
                <Sparkles className="w-3 h-3" />
                <span>
                  {garagePreviewMode !== 'live_ha'
                    ? 'Reset 3D Preview to Live Door'
                    : 'Preview 3D Roll-Up (Demo Only)'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Camera Stream & AI Sensor Viewfinder */}
        {selectedDevice.domain === 'camera' && (
          <div className="space-y-2.5">
            <div
              onClick={
                selectedDevice.id === 'camera.reolink_video_doorbell_poe_fluent'
                  ? () => {
                      setDoorbellPreferredFrame(null);
                      setDoorbellModalOpen(true);
                    }
                  : undefined
              }
              className={`rounded-xl overflow-hidden border-[1.5px] border-[#2b221c] bg-[#2c2520] text-[#fffdf7] relative aspect-video flex flex-col justify-between p-2.5 ${
                selectedDevice.id === 'camera.reolink_video_doorbell_poe_fluent'
                  ? 'cursor-pointer group'
                  : ''
              }`}
            >
              {connectionMode === 'live' &&
              typeof selectedEntity.attributes.entity_picture === 'string' ? (
                <img
                  src={`${haUrl}${selectedEntity.attributes.entity_picture}`}
                  alt={selectedDevice.name}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div className="my-auto text-center space-y-1 px-2">
                  <Video className="w-6 h-6 mx-auto text-[#f4b942]" />
                  <div className="font-semibold text-xs">{selectedDevice.name} Feed</div>
                  <div className="text-[10px] text-[#d6c7b4]">
                    Connect Live HA to stream Reolink snapshot proxy
                  </div>
                </div>
              )}
              <div className="relative z-10 flex items-center justify-between text-[10px]">
                <span className="px-2 py-0.5 rounded bg-black/65 font-mono-tech">
                  ● FOV CONE ACTIVE
                </span>
                {selectedDevice.floodlightEntityId && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleDevice(selectedDevice.floodlightEntityId!);
                    }}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      entities[selectedDevice.floodlightEntityId]?.state === 'on'
                        ? 'bg-[#f4b942] text-[#2b221c]'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    Floodlight:{' '}
                    {entities[selectedDevice.floodlightEntityId]?.state === 'on' ? 'ON' : 'OFF'}
                  </button>
                )}
              </div>
            </div>
            {selectedDevice.id === 'camera.reolink_video_doorbell_poe_fluent' && (
              <button
                onClick={() => {
                  setDoorbellPreferredFrame(null);
                  setDoorbellModalOpen(true);
                }}
                className="w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer bg-[#f8f0df] hover:bg-[#efe3ca] text-[#2b221c] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c]"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#d9653b]" />
                <span>Full-Size Last Snapshot (2560×1920)</span>
              </button>
            )}
          </div>
        )}

        {/* Media Player Controls */}
        {selectedDevice.domain === 'media_player' && (
          <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold">
                  {selectedEntity.state === 'playing' ? 'Now Playing' : 'Standby'}
                </div>
                <div className="text-[11px] text-[#6e5d4f]">
                  {(selectedEntity.attributes.media_title as string) || 'Ready'}
                </div>
              </div>
              <button
                onClick={() => toggleDevice(selectedDevice.id)}
                className="storybook-pill rounded-full px-3 py-1 font-bold cursor-pointer"
              >
                {selectedEntity.state === 'playing' ? 'Pause' : 'Play'}
              </button>
            </div>
          </div>
        )}

        {/* Roborock Robot Vacuum Controls */}
        {selectedDevice.domain === 'vacuum' &&
          (() => {
            const st = selectedEntity.state;
            const unpaired = Boolean(selectedEntity.attributes._unpaired);
            const battery = selectedEntity.attributes.battery_level;
            const status = selectedEntity.attributes._status as string | undefined;
            const progress = selectedEntity.attributes._progress as number | undefined;
            const mapRoom = selectedEntity.attributes._current_room as string | undefined;
            const sensorHours = selectedEntity.attributes._sensor_hours as number | undefined;
            const titleCase = (s: string) =>
              s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
            const pretty = st === 'unpaired' ? 'Not paired' : titleCase(st);
            const dock = resolveDockAssignments(layoutItems)[selectedDevice.id];
            const livePos = vacPositions[selectedDevice.id];
            const liveFresh = livePos && Date.now() - livePos.t < 120_000;
            const rotDeg = dock?.vacMapRotDeg ?? 0;
            const setRot = (deg: number) =>
              dock &&
              updateLayoutItem(dock.id, {
                vacMapRotDeg: ((Math.round(deg) % 360) + 360) % 360,
              });
            const btn =
              'py-2 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c] bg-[#fffdf7] hover:bg-[#efe3ca]';
            const miniBtn =
              'px-1.5 py-0.5 rounded-md font-bold text-[10px] cursor-pointer border border-[#2b221c] bg-[#fffdf7] hover:bg-[#efe3ca]';
            return (
              <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Status</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[11px] border border-[#2b221c] ${
                      st === 'cleaning'
                        ? 'bg-[#ffe49e] text-[#7a3d0a]'
                        : st === 'error'
                        ? 'bg-[#ffe2d9] text-[#9e2c13]'
                        : 'bg-[#d5eadb] text-[#225432]'
                    }`}
                  >
                    {pretty}
                    {typeof battery === 'number' ? ` • ${battery}%` : ''}
                  </span>
                </div>
                {!unpaired && (status || mapRoom) && (
                  <div className="flex items-center justify-between text-[11px] text-[#6e5d4f]">
                    <span>{status ? titleCase(status) : ''}</span>
                    {mapRoom && st !== 'docked' && <span>Map room: {mapRoom}</span>}
                  </div>
                )}
                {st === 'cleaning' && typeof progress === 'number' && (
                  <div className="h-2 rounded-full bg-[#efe3ca] border border-[#2b221c] overflow-hidden">
                    <div
                      className="h-full bg-[#e8a54b]"
                      style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
                    />
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => vacuumCommand(selectedDevice.id, 'start')}
                    className={btn}
                  >
                    <Play className="w-3 h-3" /> Clean
                  </button>
                  <button
                    onClick={() => vacuumCommand(selectedDevice.id, 'pause')}
                    className={btn}
                  >
                    <Pause className="w-3 h-3" /> Pause
                  </button>
                  <button
                    onClick={() => vacuumCommand(selectedDevice.id, 'return_to_base')}
                    className={btn}
                  >
                    <Home className="w-3 h-3" /> Dock
                  </button>
                </div>
                {typeof sensorHours === 'number' && sensorHours >= 30 && (
                  <div className="text-[11px] text-[#9e4c0e] leading-snug">
                    Sensors due for a wipe ({Math.round(sensorHours)}h since last clean).
                  </div>
                )}
                {!unpaired && dock && (
                  <div className="pt-2 border-t border-[#2b221c]/20 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Map alignment</span>
                      <span className="text-[10px] text-[#6e5d4f]">
                        {liveFresh
                          ? '● Live position'
                          : st === 'docked'
                          ? 'On dock'
                          : 'Waiting for position…'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button className={miniBtn} onClick={() => setRot(rotDeg - 90)}>
                        ↔90°
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={359}
                        value={rotDeg}
                        onChange={(e) => setRot(Number(e.target.value))}
                        className="flex-1 accent-[#d9653b]"
                      />
                      <button className={miniBtn} onClick={() => setRot(rotDeg + 90)}>
                        ↕90°
                      </button>
                      <span className="w-8 text-right text-[10px] font-bold">{rotDeg}°</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#6e5d4f]">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(dock.vacMapMirror)}
                          onChange={(e) =>
                            updateLayoutItem(dock.id, { vacMapMirror: e.target.checked })
                          }
                        />
                        Mirror
                      </label>
                      <button
                        className={miniBtn}
                        title="Forget the dock reference point; the next live position becomes the new one"
                        onClick={() =>
                          updateLayoutItem(dock.id, {
                            vacMapAnchor: undefined,
                            vacMapAnchorProvisional: undefined,
                          })
                        }
                      >
                        Reset dock point
                      </button>
                    </div>
                    <div className="text-[10px] text-[#6e5d4f] leading-snug">
                      {!dock.vacMapAnchor
                        ? 'Dock reference not set yet — it fills in from the first live position while cleaning.'
                        : dock.vacMapAnchorProvisional
                        ? 'Dock reference is a rough guess — it auto-corrects the next time this robot returns to its dock.'
                        : 'Dock reference locked in from the last time it docked.'}{' '}
                      While it cleans, turn the dial until the orange trail lines up with the room.
                    </div>
                  </div>
                )}
                {unpaired && (
                  <div className="text-[11px] text-[#6e5d4f] leading-snug">
                    Not connected to Home Assistant yet, so these buttons only run a 3D demo. Add
                    the <strong>Roborock</strong> integration in HA and this robot connects
                    automatically.
                  </div>
                )}
                {!resolveDockAssignments(layoutItems)[selectedDevice.id] && (
                  <div className="text-[11px] text-[#9e4c0e] leading-snug">
                    No dock placed yet. Open{' '}
                    <strong>Edit Rooms → Furniture → Roborock Dock</strong> and drop it where the
                    real dock sits.
                  </div>
                )}
              </div>
            );
          })()}

        {/* Driveway Fleet Switcher when inspecting Driveway Cam or Garage */}
        {(selectedDevice.id === 'camera.rlc_833a_fluent' ||
          selectedDevice.id === 'cover.garage_door') && (
          <div className="p-2.5 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                Household Driveway Fleet
              </div>
              <button
                onClick={() => scanDrivewayNow()}
                disabled={scanningDriveway}
                className="text-[10px] font-bold text-[#5b9269] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${scanningDriveway ? 'animate-spin' : ''}`}
                />
                <span>{scanningDriveway ? 'Scanning…' : 'Scan Now'}</span>
              </button>
            </div>
            <select
              value={drivewayLineup}
              onChange={(e) => setDrivewayLineup(e.target.value as DrivewayLineup)}
              className="w-full px-2 py-1.5 rounded-lg bg-[#fffdf7] border border-[#2b221c] font-bold text-xs cursor-pointer"
            >
              <option value="live_ha">
                {formatLiveDrivewayLabel(entities['input_text.driveway_cars_state']?.state).pill.replace(
                  /^Cars:\s*/,
                  ''
                )}
              </option>
              <option value="street_3">Preview All 3: Miata + R2 + CX-9 on Street</option>
              <option value="all_3">Preview All 3: Miata + CX-9 (R2 Blocking In)</option>
              <option value="r2_cx9">Preview 2 Cars: 2027 Green R2 + 2024 Red CX-9</option>
              <option value="miata_r2">Preview 2 Cars: 2025 Silver Miata + 2027 Green R2</option>
              <option value="miata_cx9">Preview 2 Cars: 2025 Silver Miata + 2024 Red CX-9</option>
              <option value="empty">Preview Empty Driveway</option>
            </select>
          </div>
        )}

        {/* Rivian R2 ("Slider") Live Battery, Range & Cabin Status Card */}
        {selectedDevice.id === RIVIAN_DEVICE_ID &&
          (() => {
            const socNum = Number(selectedEntity.state);
            const socPct = Number.isFinite(socNum) ? Math.max(0, Math.min(100, Math.round(socNum))) : null;
            const limitNum = Number(entities['sensor.driveway_slider_battery_state_of_charge_limit']?.state);
            const limitPct = Number.isFinite(limitNum) ? Math.max(0, Math.min(100, Math.round(limitNum))) : 90;
            const rangeNum = Number(entities['sensor.driveway_slider_estimated_vehicle_range']?.state);
            const rangeMi = Number.isFinite(rangeNum) ? Math.round(rangeNum) : null;
            const charging = entities['binary_sensor.driveway_slider_charging_status']?.state === 'on';
            const pluggedIn = entities['binary_sensor.driveway_slider_charger_connection']?.state === 'on';
            const chargeRate = Number(entities['sensor.driveway_slider_charging_rate']?.state);
            const timeRem = Number(entities['sensor.driveway_slider_charging_time_remaining']?.state);
            const cabinNum = Number(entities['sensor.driveway_slider_cabin_temperature']?.state);
            const cabinF = Number.isFinite(cabinNum) ? Math.round(cabinNum) : null;
            const preconditioning =
              entities['binary_sensor.driveway_slider_cabin_climate_preconditioning']?.state === 'on';
            const powerState = entities['sensor.driveway_slider_power_state']?.state || 'sleep';
            const location = entities['device_tracker.driveway_slider']?.state || 'home';
            const climateEnt = entities['climate.driveway_slider_cabin_climate'];
            const canPreheat = Boolean(climateEnt) && connectionMode === 'live';
            const isHeating = preconditioning || (climateEnt && climateEnt.state !== 'off');
            const barColor = charging
              ? '#2f9e44'
              : socPct !== null && socPct <= 20
              ? '#d9482b'
              : socPct !== null && socPct < 50
              ? '#e68a2e'
              : '#4f8f5f';

            return (
              <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-3">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                      Battery State of Charge
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-serif-display text-2xl font-bold text-[#2b221c]">
                        {socPct !== null ? `${socPct}%` : '—'}
                      </span>
                      {rangeMi !== null && (
                        <span className="font-mono-tech text-xs font-bold text-[#5b4c40]">
                          {rangeMi} mi est.
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[10.5px] border border-[#2b221c] inline-flex items-center gap-1 ${
                      charging
                        ? 'bg-[#d5eadb] text-[#225432]'
                        : pluggedIn
                        ? 'bg-[#efe3ca] text-[#2b221c]'
                        : 'bg-[#fffdf7] text-[#6e5d4f]'
                    }`}
                  >
                    {charging && <Zap className="w-3 h-3 text-[#2f9e44] fill-[#2f9e44]" />}
                    <span>{charging ? 'Charging' : pluggedIn ? 'Plugged In' : 'Unplugged'}</span>
                  </span>
                </div>

                {/* Battery gauge with charge limit tick */}
                <div className="space-y-1">
                  <div className="relative h-3.5 rounded-full bg-[#efe3ca] border-[1.5px] border-[#2b221c] overflow-hidden">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${socPct ?? 0}%`,
                        backgroundColor: barColor,
                      }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-[2px] bg-[#2b221c]"
                      style={{ left: `${limitPct}%` }}
                      title={`Charge limit: ${limitPct}%`}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono-tech text-[#6e5d4f]">
                    <span>
                      {charging && Number.isFinite(chargeRate) && chargeRate > 0
                        ? `+${Math.round(chargeRate)} mph${
                            Number.isFinite(timeRem) && timeRem > 0 ? ` • ${Math.round(timeRem)}m left` : ''
                          }`
                        : `Power: ${powerState}`}
                    </span>
                    <span>Limit: {limitPct}%</span>
                  </div>
                </div>

                {/* Cabin & status chips */}
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div
                    className={`px-2.5 py-1.5 rounded-lg border border-[#2b221c] flex items-center justify-between ${
                      isHeating ? 'bg-[#ffe9d6] font-bold' : 'bg-[#fffdf7]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-[#6e5d4f]">
                      <Thermometer className="w-3 h-3 text-[#d9653b]" />
                      <span>Cabin</span>
                    </span>
                    <span className="font-mono-tech font-bold">
                      {cabinF !== null ? `${cabinF}°F` : '—'}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg border border-[#2b221c] bg-[#fffdf7] flex items-center justify-between">
                    <span className="text-[#6e5d4f]">Location</span>
                    <span className="font-mono-tech font-bold capitalize">{location}</span>
                  </div>
                </div>

                {/* Preheat status / control (auto-unlocks once phone key is paired) */}
                {canPreheat ? (
                  <button
                    onClick={() => toggleRivianPreheat()}
                    className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] ${
                      isHeating
                        ? 'bg-[#d9653b] text-white'
                        : 'bg-[#f4b942] text-[#2b221c]'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{isHeating ? 'Stop Cabin Preheat' : 'Start Cabin Preheat'}</span>
                  </button>
                ) : (
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#efe3ca]/70 border border-[#2b221c]/30 text-[10.5px] text-[#5b4c40] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Flame className={`w-3.5 h-3.5 shrink-0 ${isHeating ? 'text-[#d9653b]' : 'text-[#8c7b6b]'}`} />
                      <span>
                        {isHeating
                          ? 'Cabin preconditioning active'
                          : 'Preheat unlocks after ESP32 phone key pairing'}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

        {/* Linked Telemetry & AI Binary Sensors */}
        {selectedDevice.id !== RIVIAN_DEVICE_ID &&
          selectedDevice.relatedEntities &&
          selectedDevice.relatedEntities.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
              Linked Signals &amp; Telemetry
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {selectedDevice.relatedEntities.map((rel) => {
                const rEnt = entities[rel.entityId];
                const rawVal = rEnt ? rEnt.state : '—';
                const numVal = Number(rawVal);
                const isNum = rawVal !== '—' && rawVal !== '' && Number.isFinite(numVal);
                let displayVal = `${rawVal}${rawVal !== '—' && rawVal !== 'unknown' && rawVal !== 'unavailable' ? rel.unit || '' : ''}`;
                if (rel.entityId === 'binary_sensor.garage_dehumidifier_running') {
                  displayVal = rawVal === 'on' ? 'Running' : rawVal === 'off' ? 'Idle' : rawVal;
                } else if (isNum && rel.unit === 'h') {
                  displayVal =
                    numVal < 1
                      ? `${Math.max(0, Math.round(numVal * 60))}m`
                      : `${numVal.toFixed(1)}h`;
                } else if (isNum && rel.unit === 'kWh') {
                  displayVal = `${numVal.toFixed(2)} kWh`;
                } else if (isNum && rel.unit === 'W') {
                  displayVal = `${numVal >= 10 ? Math.round(numVal) : numVal.toFixed(1)}W`;
                }
                const hot = rawVal === 'on';
                return (
                  <div
                    key={rel.entityId}
                    className={`px-2.5 py-1.5 rounded-lg border border-[#2b221c] flex items-center justify-between ${
                      hot
                        ? rel.entityId === 'binary_sensor.garage_dehumidifier_running'
                          ? 'bg-[#d9f3f8] font-bold'
                          : 'bg-[#ffe2d9] font-bold'
                        : 'bg-[#f8f0df]'
                    }`}
                  >
                    <span className="text-[#6e5d4f] truncate">{rel.label}</span>
                    <span className="font-mono-tech font-semibold">{displayVal}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between px-2.5 sm:px-4"
      style={{
        paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* ================= DESKTOP / TABLET (>= md) TOP STORYBOOK EDITORIAL MASTHEAD ================= */}
      <div className="hidden md:flex relative z-40 flex-wrap items-start justify-between gap-2.5">
        {/* Title & Live House Vitals */}
        <div className="pointer-events-auto storybook-card rounded-2xl px-3 sm:px-4 py-1.5 sm:py-2.5 flex flex-wrap items-center gap-2.5 sm:gap-3.5">
          <div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleSecretHouseIconTap}
                className="cursor-pointer p-0.5 -m-0.5 rounded-md hover:bg-[#efe3ca]/60 transition"
                title="480 Sierra Point (Triple-tap for Inspo / Future Lab)"
              >
                <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d9653b]" />
              </button>
              <h1 className="font-serif-display text-sm sm:text-lg font-bold tracking-tight leading-none">
                480 Sierra Point
              </h1>
              <button
                onClick={() => setHaModalOpen(true)}
                className="text-[11px] px-2 py-0.5 rounded-full bg-[#efe3ca] hover:bg-[#e5d5b5] border border-[#2b221c] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                title={
                  connectionMode === 'live'
                    ? 'Connected live to Home Assistant WebSocket (click for connection settings)'
                    : 'Click to configure Home Assistant connection'
                }
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    connectionMode === 'live'
                      ? 'bg-[#4f8f5f]'
                      : connectionMode === 'connecting'
                      ? 'bg-[#e68a2e] animate-pulse'
                      : 'bg-[#9c8f80]'
                  }`}
                />
                <span>{connectionMode === 'live' ? 'Live HA' : 'Preview'}</span>
              </button>
            </div>
            <div className="hidden sm:flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#6e5d4f] mt-1 font-medium">
              <span>
                <strong className="text-[#2b221c]">{activeLightsCount}</strong> lamps lit
              </span>
              <span>•</span>
              <span>
                Front Lock:{' '}
                <strong className={lockState === 'locked' ? 'text-[#5b9269]' : 'text-[#d9482b]'}>
                  {lockState}
                </strong>
              </span>
              <span>•</span>
              <span>
                Garage:{' '}
                <strong className={garageState === 'closed' ? 'text-[#5b9269]' : 'text-[#d9482b]'}>
                  {garageState}
                </strong>
              </span>
              <span className="hidden md:inline">•</span>
              <span className="hidden md:inline font-mono-tech text-[11px]">
                Living Draw: {donutWatts}W
              </span>
              {(() => {
                const wm = resolveWeatherMood(entities, false, hourlyForecast);
                return (
                  <>
                    <span className="hidden lg:inline">•</span>
                    <span
                      className="hidden lg:inline-flex items-center gap-1 font-mono-tech text-[11px] text-[#52606d]"
                      title={`Live wind: ${wm.windSpeedMph} mph from ${wm.windCardinal} (${Math.round(wm.windBearingDeg)}°)`}
                    >
                      <Wind className="w-3 h-3 text-[#4b79a1]" />
                      {wm.windSpeedMph}mph {wm.windCardinal}
                    </span>
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Quick Story Scenes + Edit Rooms + Live HA Connection Button */}
        {/* 2C: Calm Consolidated Top-Right Bar (Weather, Cars, Layers & Tools Menu, Edit Rooms) */}
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5">
          {(() => {
            const wm = resolveWeatherMood(entities, false, hourlyForecast);
            const pillText = `${wm.shortLabel} • ${wm.temperatureF}°F`;
            const WeatherIcon =
              wm.rawState === 'lightning' || wm.rawState === 'lightning-rainy'
                ? CloudLightning
                : wm.isFoggy
                ? CloudFog
                : wm.precipLevel === 'heavy' || wm.precipLevel === 'moderate'
                ? CloudRain
                : wm.isRaining
                ? CloudDrizzle
                : wm.timePhase === 'night'
                ? Moon
                : wm.timePhase === 'golden'
                ? Sunset
                : wm.isDreary
                ? Cloud
                : Sun;
            const iconColor =
              wm.rawState === 'lightning' || wm.rawState === 'lightning-rainy'
                ? 'text-[#5b4d96]'
                : wm.precipLevel === 'heavy' || wm.precipLevel === 'moderate'
                ? 'text-[#235487]'
                : wm.isRaining
                ? 'text-[#3b76a3]'
                : wm.timePhase === 'night'
                ? 'text-[#4c628a]'
                : wm.timePhase === 'golden'
                ? 'text-[#d9653b]'
                : wm.isDreary
                ? 'text-[#64748b]'
                : 'text-[#e68a2e]';

            return (
              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setWeatherModalOpen(true, {
                    left: r.left,
                    top: r.top,
                    width: r.width,
                    height: r.height,
                  });
                }}
                className="storybook-pill rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ring-1 ring-[#4b79a1]/45 hover:ring-[#2b221c]"
                title={`${wm.conditionLabel}${wm.isRaining ? ` (${wm.precipRateInHr.toFixed(2)}"/hr)` : ''} • ${wm.temperatureF}°F • Wind ${wm.windSpeedMph} mph ${wm.windCardinal} • Clouds ${wm.cloudCoverPct}% • Click for 6-hour & 5-day forecast`}
              >
                <WeatherIcon className={`w-3.5 h-3.5 ${iconColor}`} />
                <span className="sm:hidden">{wm.temperatureF}°</span>
                <span className="hidden sm:inline">{pillText}</span>
              </button>
            );
          })()}

          {(() => {
            const liveFleet = formatLiveDrivewayLabel(
              entities['input_text.driveway_cars_state']?.state
            );
            const scansToday = entities['counter.driveway_scans_today']?.state || '0';
            return (
              <button
                onClick={cycleDrivewayLineup}
                className={`storybook-pill rounded-full px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  drivewayLineup === 'live_ha' ? 'ring-1 ring-[#5b9269]/60' : ''
                }`}
                title={`${liveFleet.detail} • Scans today: ${scansToday}/100 • Click to cycle manual 3D previews`}
              >
                <Car className="w-3.5 h-3.5 text-[#2d4d3a]" />
                <span className="hidden sm:inline">
                  {drivewayLineup === 'live_ha'
                    ? liveFleet.pill
                    : DRIVEWAY_LINEUP_LABELS[drivewayLineup]}
                </span>
              </button>
            );
          })()}

          <div className="relative">
            <button
              onClick={() => setToolsMenuOpen((o) => !o)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                toolsMenuOpen ? 'storybook-pill-active' : 'storybook-pill'
              }`}
              title="Signal layers, label visibility, driveway AI scan, scenes & Home Assistant settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Layers &amp; Tools</span>
            </button>

            {toolsMenuOpen && (
              <div className="storybook-card rounded-2xl p-3 w-72 max-h-[calc(100dvh-5.5rem)] overflow-y-auto absolute right-0 mt-2 z-50 space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                      3D Signal Layers
                    </span>
                    <button
                      onClick={toggleShowAllPins}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#2b221c] cursor-pointer ${
                        showAllPins
                          ? 'bg-[#2b221c] text-[#fffdf7]'
                          : 'bg-[#efe3ca] text-[#2b221c]'
                      }`}
                    >
                      {showAllPins ? 'Text Labels: ALL' : 'Badges: Compact'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {CATEGORY_META.map((cat) => {
                      const on = activeCategories[cat.id];
                      return (
                        <button
                          key={cat.id}
                          onClick={() => toggleCategory(cat.id)}
                          className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center justify-between cursor-pointer border transition ${
                            on
                              ? 'bg-[#f8f0df] border-[#2b221c] text-[#2b221c]'
                              : 'bg-transparent border-transparent text-[#6e5d4f] opacity-65 hover:opacity-100'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            {cat.icon}
                            <span>{cat.label}</span>
                          </span>
                          <span className="font-mono-tech text-[10px]">{on ? 'ON' : 'HIDE'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[#2b221c]/20 pt-2.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                    Quick Tools &amp; Scenes
                  </div>
                  <button
                    onClick={() => {
                      scanDrivewayNow();
                      setToolsMenuOpen(false);
                    }}
                    disabled={
                      scanningDriveway || entities['script.scan_driveway_fleet']?.state === 'on'
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] font-semibold flex items-center justify-between cursor-pointer disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#5b9269] ${
                          scanningDriveway ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Scan Driveway Camera</span>
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#6e5d4f]">
                      {entities['counter.driveway_scans_today']?.state || '0'}/100
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      replayDrivewayArrival();
                      setToolsMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Car className="w-3.5 h-3.5 text-[#2d4d3a]" />
                      <span>Replay Cars Pulling In</span>
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#6e5d4f]">3D</span>
                  </button>

                  <button
                    onClick={() => {
                      setToolsMenuOpen(false);
                      useLayoutStore.getState().setEditMode(true);
                    }}
                    className="sm:hidden w-full px-2.5 py-1.5 rounded-xl bg-[#d9653b] text-white border border-[#2b221c] font-bold flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <PencilRuler className="w-3.5 h-3.5" />
                      <span>Edit Rooms &amp; Furniture</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => {
                        triggerScenario('bistro');
                        setToolsMenuOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#d9653b]" />
                      <span>Bistro Night</span>
                    </button>
                    <button
                      onClick={() => {
                        triggerScenario('visitor');
                        setToolsMenuOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5 text-[#d9653b]" />
                      <span>Test Doorbell</span>
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      setHaModalOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#fffdf7] hover:bg-[#efe3ca] border border-[#2b221c] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Wifi className="w-3.5 h-3.5 text-[#5b9269]" />
                      <span>Home Assistant Link</span>
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#5b9269] uppercase">
                      {connectionMode}
                    </span>
                  </button>

                  {/* Secret Options Entry: Inspo / Future Remodel Lab */}
                  <div className="pt-1.5 mt-1 border-t border-dashed border-[#2b221c]/25">
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setInspoModalOpen(true);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl border font-semibold flex items-center justify-between cursor-pointer transition ${
                        inspoActive
                          ? 'bg-[#2b221c] text-[#fffdf7] border-[#2b221c] shadow-[1.5px_1.5px_0px_#d9653b]'
                          : 'bg-[#f8f0df]/70 hover:bg-[#efe3ca] border-[#2b221c]/45 text-[#4e3f33]'
                      }`}
                      title="Secret Architectural Concept Lab: Preview Forever Home 4BR/3BA + Bay-View Rooftop Deck"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles
                          className={`w-3.5 h-3.5 ${
                            inspoActive ? 'text-[#f4b942]' : 'text-[#3b5d78]'
                          }`}
                        />
                        <span>Inspo / Future</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full font-mono-tech text-[9.5px] font-bold ${
                          inspoActive
                            ? 'bg-[#d9653b] text-white'
                            : 'bg-[#efe3ca] text-[#6e5d4f]'
                        }`}
                      >
                        {inspoActive ? 'ACTIVE' : 'LAB'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => useLayoutStore.getState().setEditMode(true)}
            className="hidden sm:flex rounded-full px-3.5 py-1.5 text-xs font-bold bg-[#d9653b] text-white border-[1.75px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] items-center gap-1.5 cursor-pointer hover:brightness-105 transition"
            title="Edit rooms one at a time: add doors, counters, floor-to-ceiling furniture & privacy dividers"
          >
            <PencilRuler className="w-3.5 h-3.5" />
            <span>Edit Rooms</span>
          </button>
        </div>
      </div>

      {/* ================= DESKTOP / TABLET (>= md) MIDDLE ROW: LEFT FLOOR BOOKMARKS & RIGHT INSPECTOR ================= */}
      <div className="hidden md:flex flex-1 items-center justify-between my-3 min-h-0 relative">
        {/* Left Floating Floor Scrubber + Exterior Angles & Cutaway Controls (Desktop/Tablet >= md) */}
        <div className="pointer-events-auto hidden md:flex items-center gap-2">
          {renderFloorScrubberPill('left')}

          <div className="flex flex-col gap-1.5">
            <div className="storybook-card rounded-2xl p-2 flex flex-col gap-1 w-42">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f] px-1.5 pb-0.5">
                Exterior Angles
              </div>
              {FLOOR_PRESETS.filter(
                (fp) =>
                  fp.id === 'front' ||
                  fp.id === 'decks' ||
                  (fp.id === 'skydeck' && inspoToggles.skyDeckOnL3) ||
                  (fp.id === 'roofdeck' && inspoToggles.steppedL3AndRoofDeck)
              ).map((fp) => {
                const active = focusPreset === fp.id;
                return (
                  <button
                    key={fp.id}
                    onClick={() => setFocusPreset(fp.id)}
                    className={`text-left px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                      active
                        ? 'bg-[#2b221c] text-[#fffdf7] font-bold'
                        : 'hover:bg-[#efe3ca] text-[#2b221c] font-semibold'
                    }`}
                  >
                    <div>{fp.label}</div>
                    <div className={`text-[10px] ${active ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'}`}>
                      {fp.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="storybook-card rounded-2xl p-2 flex flex-col gap-1.5 w-42 text-xs">
              <button
                onClick={toggleDollhouse}
                className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center justify-between cursor-pointer border ${
                  dollhouse
                    ? 'bg-[#efe3ca] border-[#2b221c] text-[#2b221c]'
                    : 'bg-transparent border-transparent hover:bg-[#efe3ca]'
                }`}
              >
                <span>Dollhouse Cutaway</span>
                <span className="font-mono-tech text-[10px]">{dollhouse ? 'ON' : 'OFF'}</span>
              </button>
              <button
                onClick={toggleExploded}
                className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center justify-between cursor-pointer border ${
                  exploded
                    ? 'bg-[#efe3ca] border-[#2b221c] text-[#2b221c]'
                    : 'bg-transparent border-transparent hover:bg-[#efe3ca]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" /> Explode Floors
                </span>
                <span className="font-mono-tech text-[10px]">{exploded ? 'ON' : 'OFF'}</span>
              </button>
              <button
                onClick={toggleShowAllPins}
                className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center justify-between cursor-pointer border ${
                  showAllPins
                    ? 'bg-[#efe3ca] border-[#2b221c] text-[#2b221c]'
                    : 'bg-transparent border-transparent hover:bg-[#efe3ca]'
                }`}
                title="Toggle between compact icon dots and full expanded text pills across all 22 devices"
              >
                <span className="flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" /> Expand Labels
                </span>
                <span className="font-mono-tech text-[10px]">{showAllPins ? 'ALL' : 'DOTS'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Storybook Inspector & Directory Card */}
        {!drawerOpen ? (
          <button
            onClick={() => setDrawerOpen(true)}
            className="pointer-events-auto storybook-pill rounded-full px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            Open Inspector ({SMART_DEVICES.length})
          </button>
        ) : (
          <div className="pointer-events-auto storybook-card rounded-2xl w-full md:w-80 lg:w-88 max-h-[52dvh] md:max-h-[calc(100dvh-170px)] flex flex-col overflow-hidden">
            {/* Drawer Tabs */}
            <div className="flex items-center justify-between px-3 py-2 border-b-[1.5px] border-[#2b221c] bg-[#f7edd9]">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setRightTab('inspector')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    rightTab === 'inspector'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#6e5d4f] hover:text-[#2b221c]'
                  }`}
                >
                  Device Detail
                </button>
                <button
                  onClick={() => setRightTab('directory')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    rightTab === 'directory'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#6e5d4f] hover:text-[#2b221c]'
                  }`}
                >
                  All Rooms ({SMART_DEVICES.length})
                </button>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded-lg hover:bg-[#efe3ca] cursor-pointer"
                title="Minimize panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Content */}
            <div className="p-3.5 overflow-y-auto space-y-3.5 text-xs">
              {rightTab === 'inspector' ? (
                selectedDevice && selectedEntity ? (
                  renderSelectedDeviceDetail()
                ) : (
                  <div className="py-4 text-center text-[#6e5d4f]">
                    Click any floating callout pill in the 3D house to inspect or toggle it.
                  </div>
                )
              ) : (
                /* All Rooms & Devices Directory */
                <div className="space-y-3">
                  {([3, 2, 1] as const).map((fl) => (
                    <div key={fl} className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                        {fl === 3
                          ? 'Level 3 • Upstairs (Bedroom, Office & Bath)'
                          : fl === 2
                          ? 'Level 2 • Main Living & Rear Deck'
                          : 'Level 1 • Street, Driveway & Garage'}
                      </div>
                      {SMART_DEVICES.filter((d) => d.floor === fl).map((dev) => {
                        const st = entities[dev.id]?.state || 'off';
                        const isDehum = dev.id === GARAGE_DEHUMIDIFIER_ID;
                        const dehumW = Number(entities['sensor.dehumidifier_garage_power']?.state);
                        const dehumRun =
                          isDehum &&
                          st === 'on' &&
                          (entities['binary_sensor.garage_dehumidifier_running']?.state === 'on' ||
                            (Number.isFinite(dehumW) && dehumW > 150));
                        const active =
                          st === 'on' || st === 'playing' || st === 'open' || st === 'unlocked';
                        const badgeText = isDehum
                          ? st !== 'on'
                            ? 'off'
                            : dehumRun && Number.isFinite(dehumW)
                            ? `${Math.round(dehumW)}W`
                            : dehumRun
                            ? 'running'
                            : 'standby'
                          : st;
                        return (
                          <button
                            key={dev.id}
                            onClick={() => {
                              selectDevice(dev.id);
                              setRightTab('inspector');
                            }}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] flex items-center justify-between text-left cursor-pointer"
                          >
                            <div>
                              <div className="font-bold">{dev.name}</div>
                              <div className="text-[10px] text-[#6e5d4f]">{dev.room}</div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full font-mono-tech text-[10px] font-bold ${
                                  dehumRun
                                    ? 'bg-[#d9f3f8] text-[#1c6475]'
                                    : active
                                    ? 'bg-[#f4b942] text-[#2b221c]'
                                    : 'bg-[#fffdf7] text-[#6e5d4f]'
                                }`}
                              >
                                {badgeText}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#6e5d4f]" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}

              {/* Live Signal Event Ticker */}
              <div className="pt-2 border-t border-[#2b221c]/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                    Signal Log
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => triggerScenario('all_lights_on')}
                      className="text-[10px] underline font-semibold cursor-pointer hover:text-[#d9653b]"
                    >
                      All On
                    </button>
                    <span>•</span>
                    <button
                      onClick={() => triggerScenario('goodnight')}
                      className="text-[10px] underline font-semibold cursor-pointer hover:text-[#d9653b]"
                    >
                      Goodnight
                    </button>
                  </div>
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                  {events.slice(0, 5).map((ev) => (
                    <div
                      key={ev.id}
                      className="px-2 py-1 rounded-lg bg-[#f8f0df] border border-[#2b221c]/25 text-[11px]"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span
                          className={
                            ev.tone === 'alert'
                              ? 'text-[#d9482b]'
                              : ev.tone === 'warm'
                              ? 'text-[#b86318]'
                              : 'text-[#2b221c]'
                          }
                        >
                          {ev.title}
                        </span>
                        <span className="font-mono-tech text-[9px] text-[#6e5d4f]">{ev.time}</span>
                      </div>
                      <div className="text-[10px] text-[#6e5d4f] truncate">{ev.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================= 3: DESKTOP PREDICTIVE SUGGESTED ACTIONS BOTTOM-CENTER DOCK ================= */}
      {(() => {
        const wm = resolveWeatherMood(entities, false, hourlyForecast);
        const suggestions = computeSuggestedActions(entities, wm, scanningDriveway);
        if (suggestions.length === 0) return <div className="hidden md:block" />;

        if (suggestionsCollapsed) {
          return (
            <div className="hidden md:flex items-center justify-center">
              <button
                onClick={() => setSuggestionsCollapsed(false)}
                className="pointer-events-auto storybook-pill rounded-full px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Show context-aware suggested actions"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#d9653b]" />
                <span>Suggested ({suggestions.length})</span>
              </button>
            </div>
          );
        }

        return (
          <div className="hidden md:flex items-center justify-center">
            <div className="pointer-events-auto storybook-card rounded-2xl px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 max-w-full">
              <div className="flex items-center gap-1 px-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                <Sparkles className="w-3 h-3 text-[#d9653b]" />
                <span className="hidden sm:inline">Suggested</span>
              </div>

              {suggestions.map((sug) => (
                <button
                  key={`${sug.id}-${sug.targetEntityId || ''}`}
                  onClick={() => runSuggestedAction(sug)}
                  className={`rounded-xl px-2.5 py-1 text-left flex items-center gap-2 cursor-pointer border-[1.4px] transition hover:-translate-y-0.5 ${
                    sug.tone === 'alert'
                      ? 'bg-[#ffe9e2] border-[#d9482b] text-[#2b221c] shadow-[1.5px_1.5px_0px_#d9482b]'
                      : 'bg-[#f8f0df] hover:bg-[#efe3ca] border-[#2b221c] text-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c]'
                  }`}
                  title={sug.reason}
                >
                  {renderSuggestedIcon(sug.iconKind)}
                  <div className="leading-tight">
                    <div className="text-[11px] font-bold whitespace-nowrap">{sug.label}</div>
                    <div className="hidden md:block text-[9.5px] text-[#6e5d4f] whitespace-nowrap">
                      {sug.reason}
                    </div>
                  </div>
                </button>
              ))}

              <button
                onClick={() => setSuggestionsCollapsed(true)}
                className="p-1 rounded-lg text-[#6e5d4f] hover:text-[#2b221c] hover:bg-[#efe3ca] cursor-pointer"
                title="Minimize Suggested Actions"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* ================= MOBILE / IPHONE (< md) ONE-HANDED THUMB-ZONE UI ================= */}
      {(() => {
        const wm = resolveWeatherMood(entities, false, hourlyForecast);
        const suggestions = computeSuggestedActions(entities, wm, scanningDriveway);
        const hasAlertSuggestion = suggestions.some((s) => s.tone === 'alert');
        const securityAlert = lockState !== 'locked' || garageState !== 'closed';
        const liveFleet = formatLiveDrivewayLabel(entities['input_text.driveway_cars_state']?.state);

        const WeatherIcon =
          wm.rawState === 'lightning' || wm.rawState === 'lightning-rainy'
            ? CloudLightning
            : wm.isFoggy
            ? CloudFog
            : wm.precipLevel === 'heavy' || wm.precipLevel === 'moderate'
            ? CloudRain
            : wm.isRaining
            ? CloudDrizzle
            : wm.timePhase === 'night'
            ? Moon
            : wm.timePhase === 'golden'
            ? Sunset
            : wm.isDreary
            ? Cloud
            : Sun;
        const weatherIconColor =
          wm.rawState === 'lightning' || wm.rawState === 'lightning-rainy'
            ? 'text-[#5b4d96]'
            : wm.precipLevel === 'heavy' || wm.precipLevel === 'moderate'
            ? 'text-[#235487]'
            : wm.isRaining
            ? 'text-[#3b76a3]'
            : wm.timePhase === 'night'
            ? 'text-[#4c628a]'
            : wm.timePhase === 'golden'
            ? 'text-[#d9653b]'
            : wm.isDreary
            ? 'text-[#64748b]'
            : 'text-[#e68a2e]';

        const filteredControlDevices =
          mobileControlGroup === 'lights'
            ? SMART_DEVICES.filter(
                (d) =>
                  d.domain === 'light' ||
                  (d.domain === 'switch' && d.category === 'lighting')
              )
            : mobileControlGroup === 'security'
            ? SMART_DEVICES.filter((d) => d.domain === 'lock' || d.domain === 'cover')
            : mobileControlGroup === 'cameras'
            ? [
                ...SMART_DEVICES.filter((d) => d.id === RIVIAN_DEVICE_ID),
                ...SMART_DEVICES.filter((d) => d.domain === 'camera'),
              ]
            : mobileControlGroup === 'vac_media'
            ? [
                ...SMART_DEVICES.filter(
                  (d) => d.domain === 'switch' && d.category !== 'lighting'
                ),
                ...SMART_DEVICES.filter((d) => d.domain === 'vacuum'),
                ...SMART_DEVICES.filter((d) => d.domain === 'media_player'),
                ...SMART_DEVICES.filter(
                  (d) =>
                    (d.domain === 'sensor' || d.domain === 'binary_sensor') &&
                    d.id !== RIVIAN_DEVICE_ID
                ),
              ]
            : [];

        const controlGroupTitle: Record<MobileControlGroup, string> = {
          lights: 'Lights & Bistro',
          security: 'Lock & Garage',
          cameras: 'Cameras & Cars',
          vac_media: 'Vacuums, TV & Hub',
        };

        const moreGroupTitle: Record<MobileMoreGroup, string> = {
          cars: 'Driveway Cars',
          life: '3D Pin Layers',
          system: 'Edit & System',
          inspo: 'Inspo / Future Lab',
        };

        return (
          <div className="flex md:hidden flex-1 flex-col justify-between min-h-0">
            {/* Top Slim Read-Only Vitals Capsule (out of thumb zone, zero clutter) */}
            <div className="flex items-center justify-center">
              <div className="pointer-events-auto storybook-card rounded-full px-3 py-1.5 flex items-center justify-between gap-2.5 w-full max-w-md text-xs">
                <button
                  onClick={() => setHaModalOpen(true)}
                  className="flex items-center gap-1.5 font-serif-display font-bold text-sm tracking-tight text-left cursor-pointer min-w-0"
                  title="Home Assistant connection settings"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      connectionMode === 'live'
                        ? 'bg-[#4f8f5f]'
                        : connectionMode === 'connecting'
                        ? 'bg-[#e68a2e] animate-pulse'
                        : 'bg-[#9c8f80]'
                    }`}
                  />
                  <span className="truncate">480 Sierra Point</span>
                </button>

                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#5b4c40] shrink-0">
                  <button
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      selectDevice(null);
                      setMobileTab(null);
                      setWeatherModalOpen(true, {
                        left: r.left,
                        top: r.top,
                        width: r.width,
                        height: r.height,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full hover:bg-[#efe3ca] active:bg-[#e5d5b6] cursor-pointer"
                    title="Open live weather forecast"
                  >
                    <WeatherIcon className={`w-3.5 h-3.5 ${weatherIconColor}`} />
                    <span>{wm.temperatureF}°</span>
                  </button>
                  <span className="text-[#c5b59e]">•</span>
                  <span className="inline-flex items-center gap-1">
                    <Lightbulb
                      className={`w-3.5 h-3.5 ${
                        activeLightsCount > 0 ? 'text-[#e08b26]' : 'text-[#8c7b6b]'
                      }`}
                    />
                    <span>{activeLightsCount}</span>
                  </span>
                  <span className="text-[#c5b59e]">•</span>
                  <button
                    onClick={() => {
                      selectDevice(null);
                      setMobileControlGroup('security');
                      setMobileTab('control');
                    }}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border cursor-pointer ${
                      securityAlert
                        ? 'bg-[#ffe2d9] border-[#d9482b] text-[#9e2c13] font-bold'
                        : 'bg-[#e5f0e7] border-[#4f8f5f]/50 text-[#225432]'
                    }`}
                  >
                    {securityAlert ? (
                      <Unlock className="w-3 h-3" />
                    ) : (
                      <Lock className="w-3 h-3" />
                    )}
                    <span>
                      {lockState !== 'locked'
                        ? 'Unlocked'
                        : garageState !== 'closed'
                        ? 'Garage Open'
                        : 'Secure'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Thumb Zone: Right-Edge Floor Scrubber Pill + Progressive Sub-Sheet + 4-Button Dock */}
            <div className="mt-auto flex flex-col gap-2 w-full max-w-md mx-auto">
              {/* Apple Maps-style Vertical Floor Scrubber Pill (All • 3 • 2 • 1) along lower-right thumb edge */}
              {mobileTab === null && (
                <div className="pr-0.5 pb-0.5">{renderFloorScrubberPill('right')}</div>
              )}

              {/* Progressive-Disclosure Sub-Sheet (directly above the 4-button dock) */}
              {mobileTab !== null && (
                <div className="pointer-events-auto storybook-card rounded-2xl p-3 max-h-[54dvh] flex flex-col overflow-hidden text-xs">
                  {/* Compact Sheet Header */}
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#2b221c]/20 shrink-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                      {mobileTab === 'views'
                        ? 'Camera Angles & Cutaway'
                        : mobileTab === 'control'
                        ? selectedDevice
                          ? 'Device Control'
                          : mobileControlGroup
                          ? controlGroupTitle[mobileControlGroup]
                          : 'Control • Pick a Category'
                        : mobileTab === 'scenes'
                        ? 'Quick Scenes & Suggestions'
                        : mobileMoreGroup
                        ? moreGroupTitle[mobileMoreGroup]
                        : 'More • Pick a Menu'}
                    </span>
                    <button
                      onClick={() => {
                        setMobileTab(null);
                        selectDevice(null);
                      }}
                      className="p-1 -mr-1 rounded-lg hover:bg-[#efe3ca] text-[#6e5d4f] hover:text-[#2b221c] cursor-pointer"
                      aria-label="Close menu"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Scrollable Sheet Body */}
                  <div className="overflow-y-auto space-y-2.5 pr-0.5">
                    {/* -------- TAB 1: ANGLES / VIEWS (4 clean 2×2 Camera & Cutaway tiles; floors live on the thumb scrubber!) -------- */}
                    {mobileTab === 'views' && (
                      <>
                        {inspoToggles.skyDeckOnL3 && (
                          <button
                            onClick={() => {
                              setFocusPreset('skydeck');
                              setMobileTab(null);
                            }}
                            className={`w-full p-2.5 rounded-xl border-[1.5px] border-[#2b221c] text-left flex items-center justify-between cursor-pointer transition ${
                              focusPreset === 'skydeck'
                                ? 'bg-[#2b221c] text-[#fffdf7] shadow-[2px_2px_0px_#d9653b]'
                                : 'bg-[#fdf3dc] active:bg-[#efe3ca] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Sparkles
                                className={`w-4 h-4 ${
                                  focusPreset === 'skydeck' ? 'text-[#f4b942]' : 'text-[#d9653b]'
                                }`}
                              />
                              <div>
                                <div className="font-bold text-[12.5px] leading-tight">
                                  L4 Sky Roof Deck
                                </div>
                                <div
                                  className={`text-[10px] ${
                                    focusPreset === 'skydeck' ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'
                                  }`}
                                >
                                  Louvered Pergola, Wet Bar &amp; 2-Story Spiral
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 shrink-0" />
                          </button>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => {
                              setFocusPreset('front');
                              setMobileTab(null);
                            }}
                            className={`min-h-[68px] p-3 rounded-xl border-[1.5px] border-[#2b221c] text-left flex flex-col justify-between cursor-pointer transition ${
                              focusPreset === 'front'
                                ? 'bg-[#2b221c] text-[#fffdf7] shadow-[2px_2px_0px_#d9653b]'
                                : 'bg-[#f8f0df] active:bg-[#efe3ca] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                            }`}
                          >
                            <Car
                              className={`w-4 h-4 ${
                                focusPreset === 'front' ? 'text-[#f4b942]' : 'text-[#2d4d3a]'
                              }`}
                            />
                            <div>
                              <div className="font-bold text-[13px] leading-tight">
                                Front &amp; Cars
                              </div>
                              <div
                                className={`text-[10px] ${
                                  focusPreset === 'front' ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'
                                }`}
                              >
                                Driveway &amp; Pergola
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={() => {
                              setFocusPreset('decks');
                              setMobileTab(null);
                            }}
                            className={`min-h-[68px] p-3 rounded-xl border-[1.5px] border-[#2b221c] text-left flex flex-col justify-between cursor-pointer transition ${
                              focusPreset === 'decks'
                                ? 'bg-[#2b221c] text-[#fffdf7] shadow-[2px_2px_0px_#d9653b]'
                                : 'bg-[#f8f0df] active:bg-[#efe3ca] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                            }`}
                          >
                            <Sparkles
                              className={`w-4 h-4 ${
                                focusPreset === 'decks' ? 'text-[#f4b942]' : 'text-[#d9653b]'
                              }`}
                            />
                            <div>
                              <div className="font-bold text-[13px] leading-tight">
                                Yard &amp; Patio
                              </div>
                              <div
                                className={`text-[10px] ${
                                  focusPreset === 'decks' ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'
                                }`}
                              >
                                Hot Tub &amp; Backyard
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={toggleDollhouse}
                            className={`min-h-[68px] p-3 rounded-xl border-[1.5px] border-[#2b221c] text-left flex flex-col justify-between cursor-pointer transition ${
                              dollhouse
                                ? 'bg-[#efe3ca] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                                : 'bg-[#fffdf7] text-[#6e5d4f] shadow-[2px_2px_0px_#2b221c]'
                            }`}
                          >
                            <div className="flex items-center justify-between w-full">
                              <Home className="w-4 h-4 text-[#d9653b]" />
                              <span className="px-1.5 py-0.5 rounded-full bg-[#fffdf7] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold text-[#2b221c]">
                                {dollhouse ? 'ON' : 'OFF'}
                              </span>
                            </div>
                            <div>
                              <div className="font-bold text-[13px] text-[#2b221c] leading-tight">
                                Cutaway Walls
                              </div>
                              <div className="text-[10px] text-[#6e5d4f]">
                                Auto-drop front walls
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={toggleExploded}
                            className={`min-h-[68px] p-3 rounded-xl border-[1.5px] border-[#2b221c] text-left flex flex-col justify-between cursor-pointer transition ${
                              exploded
                                ? 'bg-[#efe3ca] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                                : 'bg-[#fffdf7] text-[#6e5d4f] shadow-[2px_2px_0px_#2b221c]'
                            }`}
                          >
                            <div className="flex items-center justify-between w-full">
                              <Layers className="w-4 h-4 text-[#4b79a1]" />
                              <span className="px-1.5 py-0.5 rounded-full bg-[#fffdf7] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold text-[#2b221c]">
                                {exploded ? 'ON' : 'OFF'}
                              </span>
                            </div>
                            <div>
                              <div className="font-bold text-[13px] text-[#2b221c] leading-tight">
                                Explode Stack
                              </div>
                              <div className="text-[10px] text-[#6e5d4f]">
                                Separate all 3 floors
                              </div>
                            </div>
                          </button>
                        </div>

                        <button
                          onClick={() => {
                            setFocusPreset('all', { preserveOrbit: false });
                            setMobileTab(null);
                          }}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#fffdf7] active:bg-[#efe3ca] border border-[#2b221c] font-bold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#d9653b]" />
                          <span>Reset Home Isometric Angle</span>
                        </button>
                      </>
                    )}

                    {/* -------- TAB 2: CONTROL (4 Categories -> Submenu -> Device Detail) -------- */}
                    {mobileTab === 'control' && (
                      <>
                        {selectedDevice && selectedEntity ? (
                          renderSelectedDeviceDetail()
                        ) : mobileControlGroup === null ? (
                          /* Level 1: 4 Big Category Buttons */
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => setMobileControlGroup('lights')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <div className="flex items-center justify-between w-full">
                                <Lightbulb className="w-4 h-4 text-[#d97925]" />
                                <span className="px-1.5 py-0.5 rounded-full bg-[#efe3ca] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold">
                                  {activeLightsCount} on
                                </span>
                              </div>
                              <div>
                                <div className="font-bold text-[13px]">Lights &amp; Bistro</div>
                                <div className="text-[10px] text-[#6e5d4f]">Lamps &amp; strings</div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileControlGroup('security')}
                              className={`min-h-[72px] p-3 rounded-xl border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer ${
                                securityAlert
                                  ? 'bg-[#ffe9e2]'
                                  : 'bg-[#f8f0df] active:bg-[#efe3ca]'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <ShieldCheck
                                  className={`w-4 h-4 ${
                                    securityAlert ? 'text-[#d9482b]' : 'text-[#4f8f5f]'
                                  }`}
                                />
                                <span className="px-1.5 py-0.5 rounded-full bg-[#fffdf7] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold">
                                  {securityAlert ? 'alert' : 'ok'}
                                </span>
                              </div>
                              <div>
                                <div className="font-bold text-[13px]">Lock &amp; Garage</div>
                                <div className="text-[10px] text-[#6e5d4f]">
                                  {lockState} • {garageState}
                                </div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileControlGroup('cameras')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <div className="flex items-center justify-between w-full">
                                <Video className="w-4 h-4 text-[#3b76a3]" />
                                <span className="px-1.5 py-0.5 rounded-full bg-[#efe3ca] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold">
                                  3 cams
                                </span>
                              </div>
                              <div>
                                <div className="font-bold text-[13px]">Cameras &amp; Cars</div>
                                <div className="text-[10px] text-[#6e5d4f]">
                                  Slider{' '}
                                  {Number.isFinite(Number(entities[RIVIAN_DEVICE_ID]?.state))
                                    ? `${Math.round(Number(entities[RIVIAN_DEVICE_ID]?.state))}%`
                                    : ''}{' '}
                                  • 3 Cams
                                </div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileControlGroup('vac_media')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <div className="flex items-center justify-between w-full">
                                <Tv className="w-4 h-4 text-[#b85d19]" />
                                <span className="px-1.5 py-0.5 rounded-full bg-[#efe3ca] border border-[#2b221c]/40 font-mono-tech text-[10px] font-bold">
                                  2 vacs
                                </span>
                              </div>
                              <div>
                                <div className="font-bold text-[13px]">Vacs &amp; Media</div>
                                <div className="text-[10px] text-[#6e5d4f]">
                                  Cherie, Riley &amp; TV
                                </div>
                              </div>
                            </button>
                          </div>
                        ) : (
                          /* Level 2: Focused Submenu Devices */
                          <div className="space-y-1.5">
                            {mobileControlGroup === 'lights' && (
                              <>
                                <div className="grid grid-cols-2 gap-1.5 pb-0.5">
                                  <button
                                    onClick={() => triggerScenario('all_lights_on')}
                                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#f4b942] text-[#2b221c] border border-[#2b221c] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Sun className="w-3.5 h-3.5" />
                                    <span>All Lights On</span>
                                  </button>
                                  <button
                                    onClick={() => triggerScenario('goodnight')}
                                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#fffdf7] text-[#2b221c] border border-[#2b221c] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Moon className="w-3.5 h-3.5" />
                                    <span>All Off / Night</span>
                                  </button>
                                </div>
                                <div className="text-[10px] text-[#6e5d4f] px-0.5 pb-0.5">
                                  Tap a light to toggle • Press &amp; hold for brightness
                                </div>
                              </>
                            )}

                            {mobileControlGroup === 'cameras' && (
                              <button
                                onClick={() => scanDrivewayNow()}
                                disabled={scanningDriveway}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#fffdf7] active:bg-[#efe3ca] border border-[#2b221c] font-bold flex items-center justify-between cursor-pointer disabled:opacity-60"
                              >
                                <span className="flex items-center gap-2">
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 text-[#5b9269] ${
                                      scanningDriveway ? 'animate-spin' : ''
                                    }`}
                                  />
                                  <span>Scan Driveway Cars Now</span>
                                </span>
                                <span className="font-mono-tech text-[10px] text-[#6e5d4f]">
                                  {entities['counter.driveway_scans_today']?.state || '0'}/100
                                </span>
                              </button>
                            )}

                            {filteredControlDevices.map((dev) => {
                              const st = entities[dev.id]?.state || 'off';
                              const isLightOrSwitch =
                                !dev.guarded &&
                                (dev.domain === 'light' || dev.domain === 'switch');
                              const isToggleable =
                                isLightOrSwitch || dev.domain === 'media_player';
                              const isVac = dev.domain === 'vacuum';
                              const active =
                                st === 'on' ||
                                st === 'playing' ||
                                st === 'cleaning' ||
                                st === 'open' ||
                                st === 'unlocked';

                              if (isLightOrSwitch) {
                                return (
                                  <button
                                    key={dev.id}
                                    type="button"
                                    onPointerDown={(e) => {
                                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                                      if (e.clientX === 0 && e.clientY === 0) return;
                                      if (lightRowHoldRef.current.timer !== null) {
                                        window.clearTimeout(lightRowHoldRef.current.timer);
                                      }
                                      lightRowHoldRef.current = {
                                        timer: window.setTimeout(() => {
                                          if (
                                            !lightRowHoldRef.current.down ||
                                            lightRowHoldRef.current.moved
                                          ) {
                                            return;
                                          }
                                          lightRowHoldRef.current.longPressed = true;
                                          lightRowHoldRef.current.suppressClickUntil =
                                            performance.now() + 800;
                                          if (
                                            typeof navigator !== 'undefined' &&
                                            'vibrate' in navigator
                                          ) {
                                            navigator.vibrate?.(14);
                                          }
                                          selectDevice(dev.id);
                                        }, 420),
                                        down: true,
                                        sx: e.clientX,
                                        sy: e.clientY,
                                        moved: false,
                                        longPressed: false,
                                        suppressClickUntil: 0,
                                      };
                                    }}
                                    onPointerMove={(e) => {
                                      if (!lightRowHoldRef.current.down) return;
                                      if (
                                        Math.hypot(
                                          e.clientX - lightRowHoldRef.current.sx,
                                          e.clientY - lightRowHoldRef.current.sy
                                        ) > 10
                                      ) {
                                        lightRowHoldRef.current.moved = true;
                                        if (lightRowHoldRef.current.timer !== null) {
                                          window.clearTimeout(lightRowHoldRef.current.timer);
                                          lightRowHoldRef.current.timer = null;
                                        }
                                      }
                                    }}
                                    onPointerUp={() => {
                                      if (!lightRowHoldRef.current.down) return;
                                      if (lightRowHoldRef.current.timer !== null) {
                                        window.clearTimeout(lightRowHoldRef.current.timer);
                                        lightRowHoldRef.current.timer = null;
                                      }
                                      const sess = lightRowHoldRef.current;
                                      sess.down = false;
                                      sess.suppressClickUntil = performance.now() + 500;
                                      if (!sess.longPressed && !sess.moved) {
                                        toggleDevice(dev.id);
                                      }
                                    }}
                                    onPointerCancel={() => {
                                      if (lightRowHoldRef.current.timer !== null) {
                                        window.clearTimeout(lightRowHoldRef.current.timer);
                                        lightRowHoldRef.current.timer = null;
                                      }
                                      lightRowHoldRef.current.down = false;
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      if (lightRowHoldRef.current.timer !== null) {
                                        window.clearTimeout(lightRowHoldRef.current.timer);
                                        lightRowHoldRef.current.timer = null;
                                      }
                                      if (!lightRowHoldRef.current.longPressed) {
                                        lightRowHoldRef.current.longPressed = true;
                                        lightRowHoldRef.current.suppressClickUntil =
                                          performance.now() + 800;
                                        selectDevice(dev.id);
                                      }
                                    }}
                                    onClick={() => {
                                      if (
                                        lightRowHoldRef.current.longPressed ||
                                        performance.now() <
                                          lightRowHoldRef.current.suppressClickUntil
                                      ) {
                                        return;
                                      }
                                      toggleDevice(dev.id);
                                    }}
                                    style={{
                                      WebkitTouchCallout: 'none',
                                      WebkitUserSelect: 'none',
                                      userSelect: 'none',
                                    }}
                                    className={`w-full min-h-[48px] px-2.5 py-1.5 rounded-xl border border-[#2b221c] flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                                      active ? 'bg-[#fdf3dc]' : 'bg-[#f8f0df]'
                                    }`}
                                  >
                                    <div className="flex-1 min-w-0 py-0.5">
                                      <div className="font-bold text-[12.5px] truncate">
                                        {dev.name}
                                      </div>
                                      <div className="text-[10px] text-[#6e5d4f] truncate">
                                        L{dev.floor} • {dev.room}
                                      </div>
                                    </div>
                                    <span
                                      className={`min-h-[32px] px-3 py-1 rounded-full font-bold text-[11px] border border-[#2b221c] inline-flex items-center shrink-0 ${
                                        active
                                          ? 'bg-[#f4b942] text-[#2b221c]'
                                          : 'bg-[#fffdf7] text-[#6e5d4f]'
                                      }`}
                                    >
                                      {active ? 'ON' : 'OFF'}
                                    </span>
                                  </button>
                                );
                              }

                              return (
                                <div
                                  key={dev.id}
                                  className="min-h-[48px] px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border border-[#2b221c] flex items-center justify-between gap-2"
                                >
                                  <button
                                    onClick={() => selectDevice(dev.id)}
                                    className="flex-1 text-left min-w-0 py-0.5 cursor-pointer"
                                  >
                                    <div className="font-bold text-[12.5px] truncate">
                                      {dev.name}
                                    </div>
                                    <div className="text-[10px] text-[#6e5d4f] truncate">
                                      L{dev.floor} • {dev.room}
                                    </div>
                                  </button>

                                  {isToggleable ? (
                                    <button
                                      onClick={() => toggleDevice(dev.id)}
                                      className={`min-h-[34px] px-3 py-1 rounded-full font-bold text-[11px] border border-[#2b221c] cursor-pointer shrink-0 ${
                                        active
                                          ? 'bg-[#f4b942] text-[#2b221c]'
                                          : 'bg-[#fffdf7] text-[#6e5d4f]'
                                      }`}
                                    >
                                      {dev.domain === 'media_player'
                                        ? st === 'playing'
                                          ? 'Pause'
                                          : 'Play'
                                        : active
                                        ? 'ON'
                                        : 'OFF'}
                                    </button>
                                  ) : isVac ? (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        onClick={() =>
                                          vacuumCommand(
                                            dev.id,
                                            st === 'cleaning' ? 'return_to_base' : 'start'
                                          )
                                        }
                                        className={`min-h-[34px] px-2.5 py-1 rounded-full font-bold text-[11px] border border-[#2b221c] cursor-pointer ${
                                          st === 'cleaning'
                                            ? 'bg-[#ffe49e] text-[#7a3d0a]'
                                            : 'bg-[#fffdf7] text-[#2b221c]'
                                        }`}
                                      >
                                        {st === 'cleaning' ? 'Dock' : 'Clean'}
                                      </button>
                                      <button
                                        onClick={() => selectDevice(dev.id)}
                                        className="min-h-[34px] px-2 py-1 rounded-full bg-[#efe3ca] border border-[#2b221c] cursor-pointer"
                                        aria-label="Inspect vacuum"
                                      >
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    (() => {
                                      const isDehum = dev.id === GARAGE_DEHUMIDIFIER_ID;
                                      const dehumW = Number(
                                        entities['sensor.dehumidifier_garage_power']?.state
                                      );
                                      const dehumRun =
                                        isDehum &&
                                        st === 'on' &&
                                        (entities['binary_sensor.garage_dehumidifier_running']
                                          ?.state === 'on' ||
                                          (Number.isFinite(dehumW) && dehumW > 150));
                                      const labelText = isDehum
                                        ? st !== 'on'
                                          ? 'OFF'
                                          : dehumRun && Number.isFinite(dehumW)
                                          ? `${Math.round(dehumW)}W`
                                          : dehumRun
                                          ? 'Running'
                                          : 'Standby'
                                        : dev.id === RIVIAN_DEVICE_ID && Number.isFinite(Number(st))
                                        ? `${Math.round(Number(st))}%${
                                            entities['binary_sensor.driveway_slider_charging_status']
                                              ?.state === 'on'
                                              ? ' ⚡'
                                              : ''
                                          }`
                                        : st;
                                      return (
                                        <button
                                          onClick={() => selectDevice(dev.id)}
                                          className={`min-h-[34px] px-2.5 py-1 rounded-full font-mono-tech font-bold text-[10.5px] border border-[#2b221c] flex items-center gap-1 cursor-pointer shrink-0 ${
                                            isDehum
                                              ? dehumRun
                                                ? 'bg-[#d9f3f8] text-[#1c6475]'
                                                : st === 'on'
                                                ? 'bg-[#edf5ee] text-[#3a6b48]'
                                                : 'bg-[#fffdf7] text-[#6e5d4f]'
                                              : active
                                              ? 'bg-[#ffe2d9] text-[#9e2c13]'
                                              : 'bg-[#fffdf7] text-[#2b221c]'
                                          }`}
                                        >
                                          <span>{labelText}</span>
                                          <ChevronRight className="w-3 h-3" />
                                        </button>
                                      );
                                    })()
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}

                    {/* -------- TAB 3: SCENES (4 Big Core Scenes + Smart Suggestions) -------- */}
                    {mobileTab === 'scenes' && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => {
                              triggerScenario('bistro');
                              setMobileTab(null);
                            }}
                            className="min-h-[64px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                          >
                            <Sparkles className="w-4 h-4 text-[#d9653b]" />
                            <div>
                              <div className="font-bold text-[13px]">Bistro Night</div>
                              <div className="text-[10px] text-[#6e5d4f]">
                                Warm lamps &amp; strings
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={() => {
                              triggerScenario('all_lights_on');
                              setMobileTab(null);
                            }}
                            className="min-h-[64px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                          >
                            <Sun className="w-4 h-4 text-[#e08b26]" />
                            <div>
                              <div className="font-bold text-[13px]">All Lights On</div>
                              <div className="text-[10px] text-[#6e5d4f]">Brighten every room</div>
                            </div>
                          </button>

                          <button
                            onClick={() => {
                              triggerScenario('goodnight');
                              setMobileTab(null);
                            }}
                            className="min-h-[64px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                          >
                            <Moon className="w-4 h-4 text-[#4c628a]" />
                            <div>
                              <div className="font-bold text-[13px]">Goodnight</div>
                              <div className="text-[10px] text-[#6e5d4f]">
                                Lights off &amp; lock up
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={() => {
                              scanDrivewayNow();
                              setMobileTab(null);
                            }}
                            className="min-h-[64px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                          >
                            <Car className="w-4 h-4 text-[#2d4d3a]" />
                            <div>
                              <div className="font-bold text-[13px]">Scan Driveway</div>
                              <div className="text-[10px] text-[#6e5d4f]">
                                Live AI fleet check
                              </div>
                            </div>
                          </button>
                        </div>

                        {suggestions.length > 0 && (
                          <div className="pt-1.5 border-t border-[#2b221c]/15 space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                              Suggested Right Now
                            </div>
                            {suggestions.map((sug) => (
                              <button
                                key={`${sug.id}-${sug.targetEntityId || ''}`}
                                onClick={() => {
                                  runSuggestedAction(sug);
                                  setMobileTab(null);
                                }}
                                className={`w-full min-h-[46px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer border-[1.4px] ${
                                  sug.tone === 'alert'
                                    ? 'bg-[#ffe9e2] border-[#d9482b] text-[#2b221c]'
                                    : 'bg-[#fffdf7] active:bg-[#efe3ca] border-[#2b221c] text-[#2b221c]'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {renderSuggestedIcon(sug.iconKind)}
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs truncate">{sug.label}</div>
                                    <div className="text-[10px] text-[#6e5d4f] truncate">
                                      {sug.reason}
                                    </div>
                                  </div>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-[#6e5d4f] shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {/* -------- TAB 4: MORE (4 Submenu Tiles -> Focused Submenu) -------- */}
                    {mobileTab === 'more' && (
                      <>
                        {mobileMoreGroup === null ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => {
                                setMobileTab(null);
                                setMobileMoreGroup(null);
                                setWeatherModalOpen(true);
                              }}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <WeatherIcon className={`w-4 h-4 ${weatherIconColor}`} />
                              <div>
                                <div className="font-bold text-[13px]">Weather Forecast</div>
                                <div className="text-[10px] text-[#6e5d4f] truncate">
                                  {wm.conditionLabel} • {wm.temperatureF}°F
                                </div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileMoreGroup('cars')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <Car className="w-4 h-4 text-[#2d4d3a]" />
                              <div>
                                <div className="font-bold text-[13px]">Driveway Cars</div>
                                <div className="text-[10px] text-[#6e5d4f] truncate">
                                  {drivewayLineup === 'live_ha'
                                    ? liveFleet.pill.replace(/^Cars:\s*/, '')
                                    : DRIVEWAY_LINEUP_LABELS[drivewayLineup].replace(
                                        /^Cars:\s*/,
                                        ''
                                      )}
                                </div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileMoreGroup('life')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <Eye className="w-4 h-4 text-[#d9653b]" />
                              <div>
                                <div className="font-bold text-[13px]">3D Pin Layers</div>
                                <div className="text-[10px] text-[#6e5d4f] truncate">
                                  {showAllPins ? 'Text Labels On' : 'Compact Badges'}
                                </div>
                              </div>
                            </button>

                            <button
                              onClick={() => setMobileMoreGroup('system')}
                              className="min-h-[72px] p-3 rounded-xl bg-[#f8f0df] active:bg-[#efe3ca] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] text-left flex flex-col justify-between cursor-pointer"
                            >
                              <PencilRuler className="w-4 h-4 text-[#d9653b]" />
                              <div>
                                <div className="font-bold text-[13px]">Edit &amp; System</div>
                                <div className="text-[10px] text-[#6e5d4f] truncate">
                                  Rooms, HA &amp; Inspo
                                </div>
                              </div>
                            </button>
                          </div>
                        ) : mobileMoreGroup === 'cars' ? (
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-1.5 pb-1">
                              <button
                                onClick={() => {
                                  replayDrivewayArrival();
                                  setMobileTab(null);
                                }}
                                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-[#2b221c] text-[#fffdf7] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Car className="w-3.5 h-3.5" />
                                <span>Replay Pull-In</span>
                              </button>
                              <button
                                onClick={() => scanDrivewayNow()}
                                disabled={scanningDriveway}
                                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-[#fffdf7] border border-[#2b221c] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 text-[#5b9269] ${
                                    scanningDriveway ? 'animate-spin' : ''
                                  }`}
                                />
                                <span>Scan Camera</span>
                              </button>
                            </div>
                            {(
                              [
                                { id: 'live_ha', label: liveFleet.pill.replace(/^Cars:\s*/, '') },
                                { id: 'street_3', label: '2 in Driveway + Street CX-9' },
                                { id: 'all_3', label: 'All 3 in Driveway (Block-In)' },
                                { id: 'miata_r2', label: 'Silver Miata + Green R2' },
                                { id: 'r2_cx9', label: 'Green R2 + Red CX-9' },
                                { id: 'empty', label: 'Empty Driveway' },
                              ] as { id: DrivewayLineup; label: string }[]
                            ).map((opt) => {
                              const active = drivewayLineup === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  onClick={() => {
                                    setDrivewayLineup(opt.id);
                                    setMobileTab(null);
                                  }}
                                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#2b221c] font-bold text-left flex items-center justify-between cursor-pointer ${
                                    active
                                      ? 'bg-[#2b221c] text-[#fffdf7]'
                                      : 'bg-[#f8f0df] active:bg-[#efe3ca] text-[#2b221c]'
                                  }`}
                                >
                                  <span className="truncate">{opt.label}</span>
                                  {active && <span className="text-[10px]">●</span>}
                                </button>
                              );
                            })}
                          </div>
                        ) : mobileMoreGroup === 'life' ? (
                          <div className="space-y-1.5">
                            <button
                              onClick={toggleShowAllPins}
                              className={`w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-[#2b221c] font-bold flex items-center justify-between cursor-pointer ${
                                showAllPins
                                  ? 'bg-[#2b221c] text-[#fffdf7]'
                                  : 'bg-[#fffdf7] text-[#2b221c]'
                              }`}
                            >
                              <span>Show All Pin Text Labels</span>
                              <span className="font-mono-tech text-[10px]">
                                {showAllPins ? 'ALL' : 'COMPACT'}
                              </span>
                            </button>

                            {CATEGORY_META.map((cat) => {
                              const on = activeCategories[cat.id];
                              return (
                                <button
                                  key={cat.id}
                                  onClick={() => toggleCategory(cat.id)}
                                  className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl border font-semibold flex items-center justify-between cursor-pointer ${
                                    on
                                      ? 'bg-[#f8f0df] border-[#2b221c] text-[#2b221c]'
                                      : 'bg-transparent border-transparent text-[#6e5d4f] opacity-65'
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    {cat.icon}
                                    <span>{cat.label}</span>
                                  </span>
                                  <span className="font-mono-tech text-[10px]">
                                    {on ? 'ON' : 'HIDE'}
                                  </span>
                                </button>
                              );
                            })}

                            {/* Also right inside Mobile "3D Pin Layers" (matching Desktop "Layers & Tools")! */}
                            <div className="pt-1.5 mt-1 border-t border-dashed border-[#2b221c]/25">
                              <button
                                type="button"
                                onClick={() => {
                                  inspoParentGroupRef.current = 'life';
                                  setMobileMoreGroup('inspo');
                                }}
                                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border-[1.5px] border-[#2b221c] font-bold flex items-center justify-between cursor-pointer ${
                                  inspoActive
                                    ? 'bg-[#2b221c] text-[#fffdf7] shadow-[1.5px_1.5px_0px_#d9653b]'
                                    : 'bg-[#eef4f8] text-[#2b221c]'
                                }`}
                              >
                                <span className="flex items-center gap-2">
                                  <Sparkles
                                    className={`w-4 h-4 ${
                                      inspoActive ? 'text-[#f4b942]' : 'text-[#3b5d78]'
                                    }`}
                                  />
                                  <span>Inspo / Future</span>
                                </span>
                                <span className="flex items-center gap-1">
                                  <span
                                    className={`px-1.5 py-0.5 rounded-full font-mono-tech text-[9.5px] font-bold ${
                                      inspoActive
                                        ? 'bg-[#d9653b] text-white'
                                        : 'bg-[#fffdf7] text-[#3b5d78] border border-[#2b221c]/30'
                                    }`}
                                  >
                                    {inspoActive ? 'ACTIVE' : 'LAB'}
                                  </span>
                                  <ChevronRight className="w-4 h-4" />
                                </span>
                              </button>
                            </div>
                          </div>
                        ) : mobileMoreGroup === 'inspo' ? (
                          renderInspoControlsBody(() => setMobileTab(null))
                        ) : (
                          /* mobileMoreGroup === 'system' */
                          <div className="space-y-2">
                            <button
                              onClick={() => {
                                setMobileTab(null);
                                useLayoutStore.getState().setEditMode(true);
                              }}
                              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#d9653b] text-white border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] font-bold flex items-center justify-between cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <PencilRuler className="w-4 h-4" />
                                <span>Edit Rooms &amp; Furniture</span>
                              </span>
                              <ChevronRight className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => {
                                setMobileTab(null);
                                setHaModalOpen(true);
                              }}
                              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-[#fffdf7] border border-[#2b221c] font-bold flex items-center justify-between cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <Wifi className="w-4 h-4 text-[#5b9269]" />
                                <span>Home Assistant Connection</span>
                              </span>
                              <span className="font-mono-tech text-[10px] text-[#5b9269] uppercase">
                                {connectionMode}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                inspoParentGroupRef.current = 'system';
                                setMobileMoreGroup('inspo');
                              }}
                              className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border-[1.5px] border-[#2b221c] font-bold flex items-center justify-between cursor-pointer ${
                                inspoActive
                                  ? 'bg-[#2b221c] text-[#fffdf7] shadow-[2px_2px_0px_#d9653b]'
                                  : 'bg-[#eef4f8] text-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <Sparkles
                                  className={`w-4 h-4 ${
                                    inspoActive ? 'text-[#f4b942]' : 'text-[#3b5d78]'
                                  }`}
                                />
                                <span className="text-left">
                                  <span className="block leading-tight">Inspo / Future</span>
                                  <span
                                    className={`block text-[10px] font-normal ${
                                      inspoActive ? 'text-[#e6cfb0]' : 'text-[#52606d]'
                                    }`}
                                  >
                                    4BR/3BA + Bay Roof Terrace Lab
                                  </span>
                                </span>
                              </span>
                              <span className="flex items-center gap-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded-full font-mono-tech text-[9.5px] font-bold ${
                                    inspoActive
                                      ? 'bg-[#d9653b] text-white'
                                      : 'bg-[#fffdf7] text-[#3b5d78] border border-[#2b221c]/30'
                                  }`}
                                >
                                  {inspoActive ? 'ACTIVE' : 'SECRET'}
                                </span>
                                <ChevronRight className="w-4 h-4" />
                              </span>
                            </button>

                            <div className="pt-1.5 border-t border-[#2b221c]/15 space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                                Recent Signal Log
                              </div>
                              {events.slice(0, 3).map((ev) => (
                                <div
                                  key={ev.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#f8f0df] border border-[#2b221c]/25 text-[11px]"
                                >
                                  <div className="flex items-center justify-between font-bold">
                                    <span>{ev.title}</span>
                                    <span className="font-mono-tech text-[9px] text-[#6e5d4f]">
                                      {ev.time}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-[#6e5d4f] truncate">
                                    {ev.detail}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Bottom-Anchored Thumb Back Bar whenever inside a 2nd/3rd level submenu! */}
                  {((mobileTab === 'control' &&
                    (Boolean(selectedDevice) || mobileControlGroup !== null)) ||
                    (mobileTab === 'more' && mobileMoreGroup !== null)) && (
                    <div className="pt-2 mt-2 border-t border-[#2b221c]/20 shrink-0">
                      <button
                        onClick={() => {
                          if (mobileTab === 'control') {
                            if (selectedDevice) selectDevice(null);
                            else setMobileControlGroup(null);
                          } else if (mobileTab === 'more') {
                            setMobileMoreGroup(
                              mobileMoreGroup === 'inspo' ? inspoParentGroupRef.current : null
                            );
                          }
                        }}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#efe3ca] active:bg-[#e5d5b5] border border-[#2b221c] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>
                          {mobileTab === 'control'
                            ? selectedDevice
                              ? mobileControlGroup
                                ? `Back to ${controlGroupTitle[mobileControlGroup]}`
                                : 'Back to Categories'
                              : 'Back to 4 Categories'
                            : mobileMoreGroup === 'inspo'
                            ? inspoParentGroupRef.current === 'life'
                              ? 'Back to 3D Pin Layers'
                              : 'Back to Edit & System'
                            : 'Back to 4 Menus'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 4-Button Bottom Thumb Dock */}
              <div className="pointer-events-auto storybook-card rounded-2xl p-1.5 grid grid-cols-4 gap-1.5">
                <button
                  onClick={() =>
                    setMobileTab((cur) => (cur === 'views' ? null : 'views'))
                  }
                  className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 font-bold text-[11px] cursor-pointer transition ${
                    mobileTab === 'views'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#2b221c] active:bg-[#efe3ca]'
                  }`}
                >
                  <Compass className="w-4 h-4" />
                  <span>Angles</span>
                </button>

                <button
                  onClick={() => {
                    if (mobileTab === 'control') {
                      setMobileTab(null);
                      selectDevice(null);
                      setMobileControlGroup(null);
                    } else {
                      selectDevice(null);
                      setMobileControlGroup(null);
                      setMobileTab('control');
                    }
                  }}
                  className={`relative min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 font-bold text-[11px] cursor-pointer transition ${
                    mobileTab === 'control'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#2b221c] active:bg-[#efe3ca]'
                  }`}
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>Control</span>
                  {activeLightsCount > 0 && (
                    <span
                      className={`absolute top-1.5 right-2 px-1.5 rounded-full font-mono-tech text-[9.5px] font-bold border ${
                        mobileTab === 'control'
                          ? 'bg-[#f4b942] text-[#2b221c] border-[#fffdf7]/40'
                          : 'bg-[#f4b942] text-[#2b221c] border-[#2b221c]'
                      }`}
                    >
                      {activeLightsCount}
                    </span>
                  )}
                </button>

                <button
                  onClick={() =>
                    setMobileTab((cur) => (cur === 'scenes' ? null : 'scenes'))
                  }
                  className={`relative min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 font-bold text-[11px] cursor-pointer transition ${
                    mobileTab === 'scenes'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#2b221c] active:bg-[#efe3ca]'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Scenes</span>
                  {hasAlertSuggestion && (
                    <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-[#d9482b]" />
                  )}
                </button>

                <button
                  onClick={() => {
                    if (mobileTab === 'more') {
                      setMobileTab(null);
                      setMobileMoreGroup(null);
                    } else {
                      setMobileMoreGroup(null);
                      setMobileTab('more');
                    }
                  }}
                  className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 font-bold text-[11px] cursor-pointer transition ${
                    mobileTab === 'more'
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'text-[#2b221c] active:bg-[#efe3ca]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>More</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MANDATORY BLURRED LOGIN GATE WHEN IN PREVIEW MODE ================= */}
      {connectionMode !== 'live' && !haModalOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-[#2b221c]/55 backdrop-blur-md flex items-center justify-center p-5">
          {!autoConnectDone || connectionMode === 'connecting' ? (
            <div className="storybook-card rounded-2xl px-5 py-4 flex items-center gap-3 max-w-xs w-full justify-center">
              <RefreshCw className="w-4 h-4 text-[#d9653b] animate-spin shrink-0" />
              <span className="font-serif-display font-bold text-sm text-[#2b221c]">
                Connecting to 480 Sierra Point…
              </span>
            </div>
          ) : (
            <div className="storybook-card rounded-3xl max-w-sm w-full p-6 space-y-4 text-center shadow-[4px_4px_0px_#2b221c]">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ffe2d9] border-[1.5px] border-[#d9482b] text-[#9e2c13] text-[11px] font-bold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-[#d9482b] animate-pulse" />
                <span>Preview Mode • Not Connected</span>
              </div>

              <div className="space-y-1.5">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#d9653b] border-2 border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center justify-center text-[#fffdf7]">
                  <Home className="w-6 h-6" />
                </div>
                <h2 className="font-serif-display text-xl font-bold text-[#2b221c] pt-1">
                  Sign in to Control Home
                </h2>
                <p className="text-xs text-[#6e5d4f] leading-relaxed">
                  You&apos;re in offline preview mode, so switches, cameras, and live Rivian stats
                  are disabled. Sign in to Home Assistant to go live.
                </p>
              </div>

              {connectionError && (
                <div className="p-2.5 rounded-xl bg-[#ffe2d9] border border-[#d9482b] text-[#9e2c13] text-xs font-medium text-left">
                  {connectionError}
                </div>
              )}

              <button
                type="button"
                onClick={() => signInWithHomeAssistant()}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#d9653b] text-white font-bold text-sm border-2 border-[#2b221c] shadow-[3px_3px_0px_#2b221c] flex items-center justify-center gap-2 cursor-pointer hover:brightness-105 active:translate-y-[1px]"
              >
                <Home className="w-4 h-4" />
                <span>Sign in with Home Assistant</span>
              </button>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowTokenGateForm((v) => !v)}
                  className="text-[11px] font-semibold text-[#6e5d4f] underline cursor-pointer"
                >
                  {showTokenGateForm ? 'Hide token login' : 'Or use a Long-Lived Access Token'}
                </button>

                {showTokenGateForm && (
                  <div className="mt-3 space-y-2 text-left text-xs">
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder={window.location.origin}
                      className="w-full px-3 py-2 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-mono-tech"
                    />
                    <input
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="Paste Long-Lived Access Token..."
                      className="w-full px-3 py-2 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-mono-tech"
                    />
                    <button
                      type="button"
                      onClick={() => connectLiveHA(urlInput, tokenInput)}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#2b221c] text-[#fffdf7] font-bold border-[1.5px] border-[#2b221c] cursor-pointer"
                    >
                      Connect with Token
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= HOME ASSISTANT LIVE WEBSOCKET MODAL ================= */}
      {haModalOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="storybook-card rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">
                Connect Live Home Assistant
              </h3>
              <button
                onClick={() => setHaModalOpen(false)}
                className="p-1 rounded-lg hover:bg-[#efe3ca] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6e5d4f] leading-relaxed">
              Your real entity IDs (<code className="font-mono-tech">light.lamp_donut_living</code>,{' '}
              <code className="font-mono-tech">lock.entry_way_encode_plus</code>,{' '}
              <code className="font-mono-tech">cover.garage_door</code>, Reolink cameras, and string
              lights) are already mapped into the 3D rooms. Paste a{' '}
              <strong>Long-Lived Access Token</strong> from your Home Assistant Profile → Security
              tab to stream live WebSocket states and control your house directly.
            </p>
            <div className="space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => signInWithHomeAssistant()}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#d9653b] text-white font-bold border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center justify-center gap-2 cursor-pointer hover:brightness-105"
              >
                <Home className="w-4 h-4" />
                <span>Sign in with Home Assistant (No Token Needed)</span>
              </button>
              <div className="text-center text-[10px] uppercase tracking-wider font-bold text-[#9c8f80]">
                — or use a Long-Lived Access Token —
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold">Home Assistant Endpoint</label>
                  <div className="flex gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setUrlInput(`${window.location.origin}/ha-api`)}
                      className="underline text-[#d9653b] font-semibold cursor-pointer"
                    >
                      Use Mac mini Proxy
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => setUrlInput('http://homeassistant.local:8123')}
                      className="underline text-[#6e5d4f] font-semibold cursor-pointer"
                    >
                      Direct LAN
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={`${window.location.origin}/ha-api`}
                  className="w-full px-3 py-2 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-mono-tech"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Long-Lived Access Token</label>
                <input
                  type="password"
                  autoFocus
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      await connectLiveHA(urlInput, tokenInput);
                      if (useHomeStore.getState().connectionMode === 'live') {
                        setHaModalOpen(false);
                      }
                    }
                  }}
                  placeholder="Paste your Home Assistant token here..."
                  className="w-full px-3 py-2 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-mono-tech"
                />
              </div>
              {connectionError && (
                <div className="p-2.5 rounded-xl bg-[#ffe2d9] border border-[#d9482b] text-[#9e2c13] font-medium">
                  {connectionError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              {connectionMode === 'live' && (
                <button
                  onClick={() => {
                    disconnectHA();
                    setHaModalOpen(false);
                  }}
                  className="storybook-pill rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  Switch to Preview Mode
                </button>
              )}
              <button
                onClick={async () => {
                  await connectLiveHA(urlInput, tokenInput);
                  if (useHomeStore.getState().connectionMode === 'live') {
                    setHaModalOpen(false);
                  }
                }}
                className="rounded-xl px-4 py-2 text-xs font-bold bg-[#2b221c] text-[#fffdf7] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#d9653b] cursor-pointer"
              >
                {connectionMode === 'connecting' ? 'Connecting...' : 'Connect WebSocket'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= FLOATING INSPO / FUTURE ACTIVE CONCEPT PILL ================= */}
      {inspoActive && !inspoModalOpen && (
        <div className="pointer-events-auto fixed top-14 md:top-16 left-1/2 -translate-x-1/2 z-40 max-w-[94vw]">
          <div className="storybook-card rounded-full px-2.5 sm:px-3.5 py-1.5 flex items-center gap-2 bg-[#2b221c] text-[#fffdf7] border-[1.75px] border-[#2b221c] shadow-[2.5px_2.5px_0px_#d9653b] text-xs">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMobileMoreGroup('inspo');
                  setMobileTab('more');
                } else {
                  setInspoModalOpen(true);
                }
              }}
              className="flex items-center gap-1.5 font-bold cursor-pointer truncate"
              title="Customize Inspo / Future architectural modules"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f4b942] shrink-0" />
              <span className="truncate">
                Inspo:{' '}
                {inspoPreset === 'forever'
                  ? 'Phase 3 • Forever Home (+ L4 Sky Deck)'
                  : inspoPreset === 'phase2'
                  ? 'Phase 2 (4BR Upstairs + Spa Master)'
                  : inspoPreset === 'phase1'
                  ? 'Phase 1 (Finish Refresh + Garage Stair)'
                  : 'Custom Concept'}
              </span>
            </button>

            {(inspoToggles.skyDeckOnL3 || inspoToggles.steppedL3AndRoofDeck) && (
              <button
                type="button"
                onClick={() => {
                  const targetDeck: CameraFocusPreset = inspoToggles.skyDeckOnL3
                    ? 'skydeck'
                    : 'roofdeck';
                  setFocusPreset(focusPreset === targetDeck ? 'all' : targetDeck);
                }}
                className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[#3b5d78] hover:brightness-110 text-white font-bold text-[10.5px] cursor-pointer shrink-0"
              >
                {focusPreset === 'skydeck' || focusPreset === 'roofdeck'
                  ? 'Whole House'
                  : inspoToggles.skyDeckOnL3
                  ? 'L4 Sky Deck'
                  : 'Roof Deck'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMobileMoreGroup('inspo');
                  setMobileTab('more');
                } else {
                  setInspoModalOpen(true);
                }
              }}
              className="px-2 py-0.5 rounded-full bg-[#efe3ca] text-[#2b221c] font-bold text-[10.5px] cursor-pointer shrink-0"
            >
              Modules
            </button>

            <button
              type="button"
              onClick={() => {
                setInspoPreset('off');
                if (focusPreset === 'roofdeck' || focusPreset === 'skydeck') {
                  setFocusPreset('all', { preserveOrbit: true });
                }
              }}
              className="px-2 py-0.5 rounded-full bg-[#d9653b] hover:brightness-105 text-white font-bold text-[10.5px] cursor-pointer shrink-0"
              title="Exit Inspo preview and return to your real saved house"
            >
              Real House ✕
            </button>
          </div>
        </div>
      )}

      {/* ================= SECRET INSPO / FUTURE ARCHITECTURAL STUDIO MODAL (DESKTOP / TABLET) ================= */}
      {inspoModalOpen && (
        <div
          onClick={() => setInspoModalOpen(false)}
          className="pointer-events-auto fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="storybook-card rounded-3xl max-w-lg w-full max-h-[86dvh] flex flex-col overflow-hidden shadow-[4px_4px_0px_#2b221c]"
          >
            <div className="px-4 py-3 bg-[#2b221c] text-[#fffdf7] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-[#d9653b] border border-[#fffdf7]/30 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-white" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif-display text-base font-bold leading-none">
                      Inspo / Future • 480 Sierra Point
                    </h3>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#3b5d78] font-mono-tech text-[9.5px] font-bold">
                      SECRET LAB
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#e6cfb0] mt-0.5">
                    Live 3D architectural concepts • Your real house layout stays 100% untouched
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspoModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/15 text-[#fffdf7] cursor-pointer"
                aria-label="Close Inspo Lab"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto">{renderInspoControlsBody(() => setInspoModalOpen(false))}</div>

            <div className="px-4 py-2.5 bg-[#f7edd9] border-t-[1.5px] border-[#2b221c] flex items-center justify-between gap-2 text-xs">
              {inspoActive ? (
                <button
                  type="button"
                  onClick={() => {
                    setInspoPreset('off');
                    if (focusPreset === 'roofdeck') {
                      setFocusPreset('all', { preserveOrbit: true });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#fffdf7] hover:bg-[#efe3ca] border border-[#2b221c] font-bold cursor-pointer"
                >
                  Reset to Real House
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setInspoPreset('forever');
                    setFocusPreset('all', { preserveOrbit: true });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#d9653b] text-white border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] font-bold cursor-pointer"
                >
                  ✦ Launch Forever Home + Roof Deck
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspoModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-[#2b221c] text-[#fffdf7] font-bold cursor-pointer"
              >
                Explore in 3D
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Weather Forecast Sheet / Modal */}
      <WeatherForecastModal />
      {/* Full-Size Front Doorbell Snapshot Lightbox */}
      <DoorbellSnapshotModal
        open={doorbellModalOpen}
        onClose={() => setDoorbellModalOpen(false)}
        preferredFrame={doorbellPreferredFrame}
      />
    </div>
  );
};
