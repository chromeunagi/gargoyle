import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Sun,
  Moon,
  Cloud,
  CloudSun,
  CloudRain,
  CloudDrizzle,
  CloudLightning,
  CloudFog,
  CloudSnow,
  Wind,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { useHomeStore } from '../store/useHomeStore';
import {
  classifyPrecipLevel,
  computeWeatherStoryMilestones,
  resolveWeatherMood,
  type PrecipLevel,
  type StoryMilestoneKind,
} from '../utils/weatherMood';

function ConditionIcon({
  condition,
  precipLevel,
  isNight,
  className = 'w-4 h-4',
}: {
  condition: string;
  precipLevel?: PrecipLevel;
  isNight?: boolean;
  className?: string;
}) {
  const st = (condition || '').toLowerCase();
  if (st === 'lightning' || st === 'lightning-rainy') {
    return <CloudLightning className={`${className} text-[#5b4d96]`} />;
  }
  if (st === 'snowy' || st === 'snowy-rainy' || st === 'hail') {
    return <CloudSnow className={`${className} text-[#5282ad]`} />;
  }
  if (st === 'fog') {
    return <CloudFog className={`${className} text-[#7a8794]`} />;
  }
  if (precipLevel === 'heavy' || precipLevel === 'moderate' || st === 'pouring') {
    return <CloudRain className={`${className} text-[#235487]`} />;
  }
  if (precipLevel === 'light' || precipLevel === 'drizzle' || st === 'rainy') {
    return <CloudDrizzle className={`${className} text-[#457fb3]`} />;
  }
  if (st === 'partlycloudy') {
    return isNight ? (
      <Cloud className={`${className} text-[#5b6f94]`} />
    ) : (
      <CloudSun className={`${className} text-[#d4842a]`} />
    );
  }
  if (st === 'cloudy') {
    return <Cloud className={`${className} text-[#64748b]`} />;
  }
  if (st === 'clear-night' || isNight) {
    return <Moon className={`${className} text-[#4c628a]`} />;
  }
  return <Sun className={`${className} text-[#e68a2e]`} />;
}

/**
 * Custom inset Storybook weather emblems for the circular Story Rail nodes.
 * Every path is generously inset inside the 24x24 viewBox (4..20) so nothing touches the circle rim.
 */
function StoryEmblem({ kind }: { kind: StoryMilestoneKind }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  if (kind === 'drizzle') {
    return (
      <svg {...common}>
        <path
          d="M7.2 14h9.8a3 3 0 0 0 .45-5.96A4.7 4.7 0 0 0 8.2 7.2a3.6 3.6 0 0 0-1 6.8Z"
          fill="#e6f0f8"
          stroke="#3b6e9c"
        />
        <path d="M9.4 17v1.3M12.2 17.8v1.3M15 17v1.3" stroke="#4b86b8" strokeWidth="1.9" />
      </svg>
    );
  }

  if (kind === 'rain_heavy') {
    return (
      <svg {...common}>
        <path
          d="M7 13.4h10.2a2.9 2.9 0 0 0 .42-5.76A4.6 4.6 0 0 0 8.3 6.8a3.5 3.5 0 0 0-1.3 6.6Z"
          fill="#bed6ea"
          stroke="#1e3a6d"
        />
        <path
          d="M9.2 16.2l-1 2.8M12.4 16l-1 3.1M15.6 16.2l-1 2.8"
          stroke="#1e3a6d"
          strokeWidth="1.9"
        />
      </svg>
    );
  }

  if (kind === 'cloud_dry') {
    return (
      <svg {...common}>
        <path
          d="M7.2 16.2h9.8a3.1 3.1 0 0 0 .42-6.16A4.9 4.9 0 0 0 8.1 9.1a3.7 3.7 0 0 0-.9 7.1Z"
          fill="#dce4ec"
          stroke="#52606d"
        />
      </svg>
    );
  }

  if (kind === 'sun_break') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="3.8" fill="#f7cb6a" stroke="#b86411" />
        <path
          d="M12 4.6v1.8M12 17.6v1.8M6.8 6.8l1.2 1.2M16 16l1.2 1.2M4.6 12h1.8M17.6 12h1.8M6.8 17.2L8 16M16 8l1.2-1.2"
          stroke="#d9822b"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (kind === 'clear_night') {
    return (
      <svg {...common}>
        <path
          d="M15.8 14.8a5.6 5.6 0 0 1-6.6-6.6 5.8 5.8 0 1 0 6.6 6.6Z"
          fill="#c8d6ee"
          stroke="#3b5078"
        />
        <path d="M16.4 6.5v1.8M15.5 7.4h1.8" stroke="#5c74a3" strokeWidth="1.6" />
      </svg>
    );
  }

  if (kind === 'sunrise') {
    return (
      <svg {...common}>
        <path d="M8.2 15.8a3.8 3.8 0 0 1 7.6 0" fill="#fde096" stroke="#c47318" />
        <path
          d="M12 6.5v2.8M7.6 9.8l1.2 1.2M16.4 9.8L15.2 11M5 15.8h14M7.5 18.6h9"
          stroke="#e08b26"
        />
      </svg>
    );
  }

  // sunset
  return (
    <svg {...common}>
      <path d="M8.2 15.8a3.8 3.8 0 0 1 7.6 0" fill="#f7b279" stroke="#b54922" />
      <path
        d="M12 6.5v2.8M7.6 9.8l1.2 1.2M16.4 9.8L15.2 11M5 15.8h14M7.5 18.6h9"
        stroke="#d9653b"
      />
    </svg>
  );
}

function rainBarColor(level: PrecipLevel): string {
  switch (level) {
    case 'heavy':
      return '#1e3a6d';
    case 'moderate':
      return '#2c5d8f';
    case 'light':
      return '#4b86b8';
    case 'drizzle':
      return '#96bad9';
    default:
      return '#d9d2c4';
  }
}

function formatHourCompact(iso: string, isNowHour: boolean): string {
  if (isNowHour) return 'Now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

function formatDayName(iso: string, idx: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (
    idx === 0 &&
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'Today';
  }
  return d.toLocaleDateString([], { weekday: 'short' });
}

function isNightHour(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const hr = d.getHours();
  return hr < 7 || hr >= 18;
}

export const WeatherForecastModal: React.FC = () => {
  const weatherModalOpen = useHomeStore((s) => s.weatherModalOpen);
  const weatherAnchorRect = useHomeStore((s) => s.weatherAnchorRect);
  const setWeatherModalOpen = useHomeStore((s) => s.setWeatherModalOpen);
  const entities = useHomeStore((s) => s.entities);
  const hourlyForecast = useHomeStore((s) => s.hourlyForecast);
  const dailyForecast = useHomeStore((s) => s.dailyForecast);
  const refreshWeatherForecast = useHomeStore((s) => s.refreshWeatherForecast);
  const connectionMode = useHomeStore((s) => s.connectionMode);

  // Selected milestone ID for tap-to-scrub (null = default "Now" 6h window)
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string | null>(null);
  // Keep mounted briefly during exit so it zips smoothly back into the pill
  const [isMounted, setIsMounted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [originStyle, setOriginStyle] = useState<{
    transformOrigin: string;
    collapsedTransform: string;
  }>({
    transformOrigin: '50% 0%',
    collapsedTransform: 'translate3d(0px, -24px, 0px) scale(0.92)',
  });
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (weatherModalOpen) {
      setIsMounted(true);
      if (hourlyForecast.length === 0 && connectionMode === 'live') {
        void refreshWeatherForecast();
      }
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setWeatherModalOpen(false);
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }

    setIsExpanded(false);
    const t = setTimeout(() => {
      setIsMounted(false);
      setSelectedMilestoneId(null);
    }, 220);
    return () => clearTimeout(t);
  }, [
    weatherModalOpen,
    hourlyForecast.length,
    connectionMode,
    refreshWeatherForecast,
    setWeatherModalOpen,
  ]);

  // Measure the rendered card and compute the exact FLIP transform back to the tapped pill
  useLayoutEffect(() => {
    if (!isMounted || !weatherModalOpen) return;
    const card = cardRef.current;
    if (!card) return;

    if (weatherAnchorRect) {
      const cardLeft = card.offsetLeft;
      const cardTop = card.offsetTop;
      const cardWidth = card.offsetWidth || 360;
      const pillCx = weatherAnchorRect.left + weatherAnchorRect.width / 2;
      const pillCy = weatherAnchorRect.top + weatherAnchorRect.height / 2;
      const originX = Math.max(20, Math.min(cardWidth - 20, pillCx - cardLeft));
      const dx = pillCx - (cardLeft + originX);
      const dy = pillCy - cardTop;
      setOriginStyle({
        transformOrigin: `${originX.toFixed(1)}px 0px`,
        collapsedTransform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) scale(0.18)`,
      });
    } else {
      setOriginStyle({
        transformOrigin: '50% 0%',
        collapsedTransform: 'translate3d(0px, -22px, 0px) scale(0.92)',
      });
    }

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setIsExpanded(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [isMounted, weatherModalOpen, weatherAnchorRect]);

  const mood = useMemo(
    () => resolveWeatherMood(entities, false, hourlyForecast),
    [entities, hourlyForecast]
  );

  const sunEntity = entities['sun.sun'];

  const milestones = useMemo(
    () => computeWeatherStoryMilestones(mood, hourlyForecast, dailyForecast, sunEntity),
    [mood, hourlyForecast, dailyForecast, sunEntity]
  );

  const upcomingAll = useMemo(() => {
    const nowMs = Date.now();
    const filtered = hourlyForecast.filter(
      (p) => Date.parse(p.datetime) >= nowMs - 55 * 60 * 1000
    );
    return filtered.length > 0 ? filtered : hourlyForecast;
  }, [hourlyForecast]);

  const activeMilestone = useMemo(
    () => milestones.find((m) => m.id === selectedMilestoneId) || null,
    [milestones, selectedMilestoneId]
  );

  // Compute the 6-hour slice: defaults to [0..6], or centers on the tapped milestone!
  const { visibleHours, highlightedHourIdx, isScrubbed } = useMemo(() => {
    if (upcomingAll.length === 0) {
      return { visibleHours: [], highlightedHourIdx: 0, isScrubbed: false };
    }
    if (!activeMilestone || !activeMilestone.focusHourIso) {
      return {
        visibleHours: upcomingAll.slice(0, 6),
        highlightedHourIdx: 0,
        isScrubbed: false,
      };
    }
    const targetMs = Date.parse(activeMilestone.focusHourIso);
    let closestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < upcomingAll.length; i++) {
      const diff = Math.abs(Date.parse(upcomingAll[i].datetime) - targetMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        closestIdx = i;
      }
    }
    const maxStart = Math.max(0, upcomingAll.length - 6);
    const start = Math.max(0, Math.min(maxStart, closestIdx - 2));
    return {
      visibleHours: upcomingAll.slice(start, start + 6),
      highlightedHourIdx: closestIdx - start,
      isScrubbed: start > 0,
    };
  }, [upcomingAll, activeMilestone]);

  const showRainBars = useMemo(() => {
    if (activeMilestone?.preferSunBars) return false;
    const anyWetInSlice = visibleHours.some(
      (p) =>
        (p.precipitation ?? 0) >= 0.005 ||
        (p.condition || '').toLowerCase().includes('rain') ||
        (p.condition || '').toLowerCase() === 'pouring'
    );
    if (isScrubbed) return anyWetInSlice;
    return mood.isRaining || anyWetInSlice;
  }, [activeMilestone, visibleHours, isScrubbed, mood.isRaining]);

  const maxRainRate = useMemo(() => {
    const peak = visibleHours.reduce((m, p) => Math.max(m, p.precipitation ?? 0), 0);
    if (peak <= 0.14) return 0.15;
    if (peak <= 0.28) return 0.3;
    return Math.ceil(peak * 10) / 10 + 0.05;
  }, [visibleHours]);

  const upcomingDays = useMemo(() => dailyForecast.slice(0, 5), [dailyForecast]);

  const dailyTempSpan = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const d of upcomingDays) {
      const hi = typeof d.temperature === 'number' ? d.temperature : 60;
      const lo = typeof d.templow === 'number' ? d.templow : hi - 8;
      min = Math.min(min, lo);
      max = Math.max(max, hi);
    }
    if (!Number.isFinite(min) || max <= min) return { min: 45, max: 65 };
    return { min, max };
  }, [upcomingDays]);

  const nextSunClock = useMemo(() => {
    const isNight = mood.timePhase === 'night';
    const iso = isNight
      ? (sunEntity?.attributes?.next_rising as string | undefined)
      : (sunEntity?.attributes?.next_setting as string | undefined);
    if (!iso) return null;
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return null;
    return {
      isRise: isNight,
      time: dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
  }, [mood.timePhase, sunEntity]);

  const railGradient = useMemo(() => {
    if (milestones.length < 3) return 'linear-gradient(90deg, #94a3b8, #e6922e)';
    return `linear-gradient(90deg, ${milestones[0].stopColor} 0%, ${milestones[1].stopColor} 52%, ${milestones[2].stopColor} 100%)`;
  }, [milestones]);

  if (!isMounted) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-start justify-center sm:justify-end px-3 sm:pr-4 pb-6 transition-colors duration-200"
      style={{
        paddingTop: weatherAnchorRect
          ? `${Math.max(54, Math.round(weatherAnchorRect.top + weatherAnchorRect.height + 10))}px`
          : 'max(60px, calc(env(safe-area-inset-top) + 54px))',
        backgroundColor: isExpanded ? 'rgba(43, 34, 28, 0.30)' : 'rgba(43, 34, 28, 0)',
        backdropFilter: isExpanded ? 'blur(2px)' : 'blur(0px)',
      }}
      onClick={() => setWeatherModalOpen(false)}
    >
      <div
        ref={cardRef}
        className="storybook-card rounded-2xl w-full max-w-sm bg-[#fffdf7] text-[#2b221c] p-5 space-y-4 max-h-[82dvh] overflow-y-auto will-change-transform"
        style={{
          transformOrigin: originStyle.transformOrigin,
          transform: isExpanded
            ? 'translate3d(0px, 0px, 0px) scale(1)'
            : originStyle.collapsedTransform,
          opacity: isExpanded ? 1 : 0,
          transition: isExpanded
            ? 'transform 320ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 190ms ease-out'
            : 'transform 200ms cubic-bezier(0.4, 0, 0.85, 0.6), opacity 160ms ease-in',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Airy Editorial Header (1E) */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="font-serif-display text-[34px] font-bold leading-none text-[#2b221c]">
                {mood.temperatureF}°
              </span>
              <span className="font-serif-display text-lg font-bold text-[#2b221c]">
                {mood.conditionLabel}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#8a7a6a] font-medium mt-1.5">
              <span className="inline-flex items-center gap-1">
                <Wind className="w-3 h-3 text-[#4b79a1]" />
                {mood.windSpeedMph} {mood.windCardinal}
              </span>
              {mood.humidityPct !== null && <span>{mood.humidityPct}% humid</span>}
              {nextSunClock && (
                <span className="inline-flex items-center gap-1">
                  {nextSunClock.isRise ? (
                    <Sunrise className="w-3 h-3 text-[#e08b26]" />
                  ) : (
                    <Sunset className="w-3 h-3 text-[#d9653b]" />
                  )}
                  {nextSunClock.time}
                </span>
              )}
            </div>
          </div>

          <button
            onClick={() => setWeatherModalOpen(false)}
            className="w-7 h-7 -mr-1 -mt-0.5 rounded-full hover:bg-[#efe3ca] active:bg-[#e5d5b6] flex items-center justify-center text-[#7a6959] hover:text-[#2b221c] cursor-pointer shrink-0"
            aria-label="Close weather forecast"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Mood-Gradient Story Rail (1A + 1D + 1E) */}
        <div className="relative pt-1">
          <div
            className="absolute top-[25px] left-[16%] right-[16%] h-1 rounded-full opacity-65 pointer-events-none"
            style={{ background: railGradient }}
          />
          <div className="grid grid-cols-3 gap-1.5 relative z-10">
            {milestones.map((m) => {
              const isActive = selectedMilestoneId === m.id;
              const canScrub = Boolean(m.focusHourIso);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (!canScrub) {
                      setSelectedMilestoneId(null);
                      return;
                    }
                    setSelectedMilestoneId(isActive ? null : m.id);
                  }}
                  className="flex flex-col items-center text-center group cursor-pointer focus:outline-none"
                  title={
                    canScrub
                      ? isActive
                        ? 'Tap to return to Now'
                        : `Tap to inspect hours around ${m.timeLabel}`
                      : 'Return to Now'
                  }
                >
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition-transform duration-150 ${
                      isActive
                        ? 'scale-110 ring-2 ring-[#2b221c] ring-offset-2 ring-offset-[#fffdf7]'
                        : 'group-hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: m.bg,
                      border: `1.5px solid ${m.border}`,
                    }}
                  >
                    <StoryEmblem kind={m.kind} />
                  </div>
                  <span
                    className="text-xs font-bold mt-1.5 leading-none"
                    style={{ color: m.accent }}
                  >
                    {m.timeLabel}
                  </span>
                  <span className="text-[11px] font-medium text-[#5b4c40] mt-0.5 leading-tight">
                    {m.title}
                  </span>
                  <span className="font-mono-tech text-[10px] text-[#8a7a6a] leading-tight">
                    {m.sublabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6-Hour Strip (automatically centered on tapped milestone, or Now by default) */}
        <div className="pt-3 border-t border-[#2b221c]/12">
          {isScrubbed && activeMilestone && (
            <div className="flex items-center justify-between text-[11px] mb-2 px-0.5">
              <span className="font-semibold text-[#5b4c40]">
                Around {activeMilestone.timeLabel} · {activeMilestone.title}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMilestoneId(null)}
                className="font-semibold text-[#2c5d8f] hover:underline cursor-pointer"
              >
                Back to Now
              </button>
            </div>
          )}

          {visibleHours.length === 0 ? (
            <p className="text-xs text-[#7a6959] text-center py-3">
              {connectionMode === 'live'
                ? 'Loading hourly forecast…'
                : 'Connect to live Home Assistant to view forecast.'}
            </p>
          ) : (
            <div className="grid grid-cols-6 gap-1">
              {visibleHours.map((pt, idx) => {
                const rate = Math.max(0, pt.precipitation ?? 0);
                const level = classifyPrecipLevel(pt.condition, rate);
                const clouds = Math.max(0, Math.min(100, Math.round(pt.cloud_coverage ?? 50)));
                const clearPct = 100 - clouds;
                const night = isNightHour(pt.datetime);
                const isNowCell = !isScrubbed && idx === 0;
                const isFocused = idx === highlightedHourIdx;

                const barPct = showRainBars
                  ? rate <= 0
                    ? 0
                    : Math.max(12, Math.min(100, Math.round((rate / maxRainRate) * 100)))
                  : Math.max(8, clearPct);

                const barBg = showRainBars
                  ? rainBarColor(level)
                  : !night && clearPct >= 50
                  ? 'linear-gradient(to top, #e6922e, #f7ca62)'
                  : night
                  ? '#7d92b3'
                  : '#bcc7d1';

                const bottomReadout = showRainBars
                  ? rate >= 0.005
                    ? `${rate.toFixed(2)}"`
                    : ''
                  : !night && clearPct >= 50
                  ? `${clearPct}%`
                  : '';

                return (
                  <div
                    key={pt.datetime}
                    className={`flex flex-col items-center gap-1.5 py-2 rounded-xl transition-colors ${
                      isFocused ? 'bg-[#f4ebd9]' : ''
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold leading-none ${
                        isFocused ? 'text-[#2b221c]' : 'text-[#7a6959]'
                      }`}
                    >
                      {formatHourCompact(pt.datetime, isNowCell)}
                    </span>

                    <ConditionIcon
                      condition={pt.condition}
                      precipLevel={level}
                      isNight={night}
                      className="w-4 h-4"
                    />

                    <span className="font-mono-tech text-xs font-bold leading-none text-[#2b221c]">
                      {Math.round(pt.temperature ?? mood.temperatureF)}°
                    </span>

                    <div className="w-3.5 h-10 rounded-full bg-[#ede4d2] flex items-end overflow-hidden mt-0.5">
                      {barPct > 0 && (
                        <div
                          className="w-full rounded-full transition-all duration-300"
                          style={{
                            height: `${barPct}%`,
                            background: barBg,
                          }}
                        />
                      )}
                    </div>

                    <span
                      className={`font-mono-tech text-[10px] font-semibold h-3.5 leading-none ${
                        showRainBars ? 'text-[#2c5d8f]' : 'text-[#c47318]'
                      }`}
                    >
                      {bottomReadout}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Next 5 Days — Clean Borderless Rows */}
        {upcomingDays.length > 0 && (
          <div className="pt-2.5 border-t border-[#2b221c]/12 divide-y divide-[#2b221c]/8">
            {upcomingDays.map((day, idx) => {
              const hi = Math.round(day.temperature ?? 60);
              const lo = Math.round(day.templow ?? hi - 8);
              const precip = Math.max(0, day.precipitation ?? 0);
              const dayLevel: PrecipLevel =
                precip >= 0.7
                  ? 'heavy'
                  : precip >= 0.3
                  ? 'moderate'
                  : precip >= 0.08
                  ? 'light'
                  : precip > 0.005
                  ? 'drizzle'
                  : 'none';

              const span = Math.max(1, dailyTempSpan.max - dailyTempSpan.min);
              const leftPct = Math.max(
                0,
                Math.min(100, ((lo - dailyTempSpan.min) / span) * 100)
              );
              const widthPct = Math.max(
                12,
                Math.min(100 - leftPct, ((hi - lo) / span) * 100)
              );

              return (
                <div
                  key={day.datetime}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <span className="w-11 shrink-0 font-bold text-[#2b221c]">
                    {formatDayName(day.datetime, idx)}
                  </span>

                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <ConditionIcon
                      condition={day.condition}
                      precipLevel={dayLevel}
                      className="w-4 h-4 shrink-0"
                    />
                    {precip >= 0.01 ? (
                      <span className="font-mono-tech text-[11px] font-semibold text-[#2c5d8f]">
                        {precip.toFixed(2)}"
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#a89989]">Dry</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-1 max-w-[148px]">
                    <span className="font-mono-tech text-[11px] text-[#7a6959] w-6 text-right">
                      {lo}°
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-[#ebe2cf] relative overflow-hidden">
                      <div
                        className="absolute top-0 bottom-0 rounded-full"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          background: 'linear-gradient(90deg, #5d8fb8 0%, #e08b38 100%)',
                        }}
                      />
                    </div>
                    <span className="font-mono-tech text-[11px] font-bold text-[#2b221c] w-6">
                      {hi}°
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
