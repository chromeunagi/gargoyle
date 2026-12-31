import type { EntityRecord } from '../store/useHomeStore';

export type TimePhase = 'day' | 'golden' | 'night';
export type PrecipLevel = 'none' | 'drizzle' | 'light' | 'moderate' | 'heavy';

export interface WeatherForecastPoint {
  datetime: string;
  condition: string;
  temperature: number;
  templow?: number;
  precipitation?: number;
  precipitation_probability?: number;
  cloud_coverage?: number;
  wind_speed?: number;
  wind_bearing?: number;
  humidity?: number;
  uv_index?: number;
}

export interface ResolvedWeatherMood {
  rawState: string;
  conditionLabel: string;
  shortLabel: string;
  temperatureF: number;
  windSpeedMph: number;
  /** Compass bearing in degrees (0 = North/+Z, 90 = East/-X, 180 = South/-Z, 270 = West/+X) */
  windBearingDeg: number;
  windCardinal: string;
  cloudCoverPct: number;
  humidityPct: number | null;
  dewPointF: number | null;
  pressureInHg: number | null;
  uvIndex: number | null;
  /** Current hourly precipitation rate in inches/hour */
  precipRateInHr: number;
  timePhase: TimePhase;
  isDreary: boolean;
  isFoggy: boolean;
  isRaining: boolean;
  isStormy: boolean;
  precipLevel: PrecipLevel;
  /** Background CSS radial-gradient behind the floating diorama plinth */
  skyBackground: string;
  /** Main sun / moon directional light world position */
  sunLightPos: [number, number, number];
  sunLightColor: string;
  sunLightIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  fillLightColor: string;
  fillLightIntensity: number;
  /** Gentle interior bounce light so cutaway rooms stay legible at night & in storms */
  interiorBounceIntensity: number;
}

export interface WeatherInsight {
  focusMode: 'rain' | 'clouds' | 'clear';
  headline: string;
  subline: string;
  accentBadge: string;
}

export type StoryMilestoneKind =
  | 'drizzle'
  | 'rain_heavy'
  | 'cloud_dry'
  | 'sun_break'
  | 'clear_night'
  | 'sunrise'
  | 'sunset';

export interface WeatherStoryMilestone {
  id: string;
  kind: StoryMilestoneKind;
  timeLabel: string;
  title: string;
  sublabel: string;
  /** Index into upcoming hourly array to center the 6h strip on when tapped (null = Now) */
  focusHourIso: string | null;
  /** Prefer golden sun-clearance bars when this milestone is selected */
  preferSunBars?: boolean;
  bg: string;
  border: string;
  accent: string;
  stopColor: string;
}

export function bearingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Converts solar azimuth (0°=North/+Z, 90°=East/-X, 180°=South/-Z, 270°=West/+X)
 * and elevation (degrees) into a flattering 3D directionalLight position.
 */
function computeSunPosition(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const clampedEl = Math.max(
    16,
    Math.min(72, Math.abs(elevationDeg) < 12 ? 20 : Math.abs(elevationDeg))
  );
  const elRad = (clampedEl * Math.PI) / 180;
  const azRad = (azimuthDeg * Math.PI) / 180;
  const radius = 74;
  const horiz = radius * Math.cos(elRad);
  // +Z = North (0°), -X = East (90°), -Z = South (180°), +X = West (270°)
  const x = -horiz * Math.sin(azRad);
  const z = horiz * Math.cos(azRad);
  const y = radius * Math.sin(elRad);
  return [Number(x.toFixed(2)), Number(y.toFixed(2)), Number(z.toFixed(2))];
}

export const FRIENDLY_WEATHER_STATES: Record<string, string> = {
  sunny: 'Sunny',
  'clear-night': 'Clear Night',
  partlycloudy: 'Partly Cloudy',
  cloudy: 'Cloudy',
  fog: 'Foggy',
  rainy: 'Rain',
  pouring: 'Heavy Rain',
  lightning: 'Thunder',
  'lightning-rainy': 'Thunderstorm',
  windy: 'Windy',
  'windy-variant': 'Breezy',
  snowy: 'Snowy',
  'snowy-rainy': 'Sleet',
  hail: 'Hail',
  exceptional: 'Advisory',
};

/** Classify an hourly precipitation rate (in/hr) + condition string into a 5-tier PrecipLevel */
export function classifyPrecipLevel(rawCondition: string, rateInHr: number): PrecipLevel {
  const st = (rawCondition || '').toLowerCase();
  if (st === 'lightning-rainy' || st === 'hail' || st === 'pouring' || rateInHr >= 0.2) {
    return 'heavy';
  }
  if (rateInHr >= 0.09) return 'moderate';
  if (rateInHr >= 0.03) return 'light';
  if (st === 'rainy' || st === 'snowy-rainy' || rateInHr > 0.002) {
    return 'drizzle';
  }
  return 'none';
}

export function describePrecipRate(level: PrecipLevel, rateInHr: number, rawState = ''): string {
  const st = rawState.toLowerCase();
  if (st === 'lightning-rainy') return 'Thunderstorm';
  if (st === 'hail') return 'Hailstorm';
  if (st === 'snowy-rainy') return 'Sleet';
  if (level === 'heavy') return rateInHr >= 0.3 ? 'Downpour' : 'Heavy Rain';
  if (level === 'moderate') return 'Steady Rain';
  if (level === 'light') return 'Light Rain';
  if (level === 'drizzle') return 'Light Drizzle';
  return FRIENDLY_WEATHER_STATES[st] || 'Clear';
}

export function formatPrecipInches(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0"';
  if (val < 0.01) return '<0.01"';
  return `${val.toFixed(2)}"`;
}

/** Pick the hourly forecast point closest to the current hour (for live rain rate nuance) */
export function findCurrentForecastHour(
  hourlyForecast: WeatherForecastPoint[]
): WeatherForecastPoint | null {
  if (!hourlyForecast || hourlyForecast.length === 0) return null;
  const nowMs = Date.now();
  let best = hourlyForecast[0];
  let bestDiff = Math.abs(Date.parse(best.datetime) - nowMs);
  for (let i = 1; i < Math.min(hourlyForecast.length, 4); i++) {
    const diff = Math.abs(Date.parse(hourlyForecast[i].datetime) - nowMs);
    if (diff < bestDiff) {
      best = hourlyForecast[i];
      bestDiff = diff;
    }
  }
  // Only trust it as "current" if it's within ~90 minutes of now
  return bestDiff <= 95 * 60 * 1000 ? best : hourlyForecast[0];
}

export function resolveWeatherMood(
  entities: Record<string, EntityRecord>,
  editMode: boolean,
  hourlyForecast: WeatherForecastPoint[] = []
): ResolvedWeatherMood {
  // In Edit Rooms mode, pause weather particles and provide crisp, neutral studio daylight
  if (editMode) {
    return {
      rawState: 'sunny',
      conditionLabel: 'Studio Light',
      shortLabel: 'Studio',
      temperatureF: 68,
      windSpeedMph: 0,
      windBearingDeg: 180,
      windCardinal: 'S',
      cloudCoverPct: 0,
      humidityPct: null,
      dewPointF: null,
      pressureInHg: null,
      uvIndex: null,
      precipRateInHr: 0,
      timePhase: 'day',
      isDreary: false,
      isFoggy: false,
      isRaining: false,
      isStormy: false,
      precipLevel: 'none',
      skyBackground: 'radial-gradient(circle at 50% 32%, #fdf7ea 0%, #efe1c4 100%)',
      sunLightPos: [38, 56, 36],
      sunLightColor: '#fff1d0',
      sunLightIntensity: 1.55,
      hemiSkyColor: '#fffaf0',
      hemiGroundColor: '#d8c19e',
      hemiIntensity: 1.18,
      fillLightColor: '#ffe6c2',
      fillLightIntensity: 0.45,
      interiorBounceIntensity: 0,
    };
  }

  let rawState = 'sunny';
  let temp = 64;
  let windSpeed = 8;
  let windBearing = 210;
  let clouds = 20;
  let humidityPct: number | null = null;
  let dewPointF: number | null = null;
  let pressureInHg: number | null = null;
  let uvIndex: number | null = null;
  let sunEl = 32;
  let sunAz = 185;

  const w = entities['weather.forecast_home'];
  const sun = entities['sun.sun'];

  if (w) {
    rawState = (w.state || 'sunny').toLowerCase();
    if (typeof w.attributes.temperature === 'number') temp = Math.round(w.attributes.temperature);
    if (typeof w.attributes.wind_speed === 'number') windSpeed = Number(w.attributes.wind_speed);
    if (typeof w.attributes.wind_bearing === 'number') windBearing = Number(w.attributes.wind_bearing);
    if (typeof w.attributes.humidity === 'number') humidityPct = Math.round(w.attributes.humidity);
    if (typeof w.attributes.dew_point === 'number') dewPointF = Math.round(w.attributes.dew_point);
    if (typeof w.attributes.pressure === 'number') pressureInHg = Number(w.attributes.pressure);
    if (typeof w.attributes.uv_index === 'number') uvIndex = Number(w.attributes.uv_index);
    if (typeof w.attributes.cloud_coverage === 'number') {
      clouds = Number(w.attributes.cloud_coverage);
    } else if (
      rawState.includes('rain') ||
      rawState === 'pouring' ||
      rawState === 'cloudy' ||
      rawState === 'fog'
    ) {
      clouds = 95;
    } else if (rawState === 'partlycloudy') {
      clouds = 48;
    }
  }

  if (sun) {
    if (typeof sun.attributes.elevation === 'number') {
      sunEl = Number(sun.attributes.elevation);
    } else if (sun.state === 'below_horizon') {
      sunEl = -15;
    }
    if (typeof sun.attributes.azimuth === 'number') {
      sunAz = Number(sun.attributes.azimuth);
    }
  }

  const currentHour = findCurrentForecastHour(hourlyForecast);
  const precipRateInHr =
    typeof currentHour?.precipitation === 'number'
      ? Math.max(0, Number(currentHour.precipitation))
      : rawState === 'pouring' || rawState === 'lightning-rainy'
      ? 0.24
      : rawState === 'rainy'
      ? 0.04
      : 0;

  const precipLevel = classifyPrecipLevel(rawState, precipRateInHr);
  const isRaining = precipLevel !== 'none';
  const isFoggy = rawState === 'fog';
  const isStormy =
    rawState === 'lightning' ||
    rawState === 'lightning-rainy' ||
    rawState === 'hail' ||
    precipLevel === 'heavy';

  let conditionLabel: string;
  if (isRaining) {
    conditionLabel = describePrecipRate(precipLevel, precipRateInHr, rawState);
  } else if (rawState === 'cloudy' && clouds >= 88) {
    conditionLabel = 'Overcast';
  } else {
    conditionLabel = FRIENDLY_WEATHER_STATES[rawState] || w?.state || 'Clear';
  }

  const shortLabel =
    isRaining && precipRateInHr >= 0.08
      ? `${conditionLabel} (${precipRateInHr.toFixed(2)}"/hr)`
      : conditionLabel;

  const timePhase: TimePhase =
    sunEl < -2 || rawState === 'clear-night'
      ? 'night'
      : sunEl <= 10
      ? 'golden'
      : 'day';

  const isDreary =
    isRaining ||
    isFoggy ||
    rawState === 'cloudy' ||
    rawState === 'lightning' ||
    clouds >= 75;

  const sunLightPos =
    timePhase === 'night'
      ? ([34, 52, 34] as [number, number, number])
      : computeSunPosition(sunAz, sunEl);

  // Distinct, readable Storybook sky backdrops & balanced lighting with multi-tier rain nuance
  let skyBackground = 'radial-gradient(circle at 50% 32%, #fdf7ea 0%, #ead6b0 100%)';
  let sunLightColor = '#fff1cf';
  let sunLightIntensity = 1.58;
  let hemiSkyColor = '#fffaf0';
  let hemiGroundColor = '#d8c19e';
  let hemiIntensity = 1.16;
  let fillLightColor = '#ffe6c2';
  let fillLightIntensity = 0.44;
  let interiorBounceIntensity = 0;

  if (timePhase === 'night') {
    if (precipLevel === 'heavy' || precipLevel === 'moderate') {
      skyBackground = 'radial-gradient(circle at 50% 34%, #202939 0%, #101520 100%)';
      sunLightColor = '#8aa2cc';
      sunLightIntensity = 0.36;
      hemiSkyColor = '#6f87b0';
      hemiGroundColor = '#3a312a';
      hemiIntensity = 0.56;
      fillLightColor = '#849dc9';
      fillLightIntensity = 0.2;
      interiorBounceIntensity = 4.6;
    } else if (isRaining) {
      skyBackground = 'radial-gradient(circle at 50% 34%, #2c3647 0%, #19202c 100%)';
      sunLightColor = '#a8c0f0';
      sunLightIntensity = 0.46;
      hemiSkyColor = '#8aa3cf';
      hemiGroundColor = '#463b33';
      hemiIntensity = 0.64;
      fillLightColor = '#9cb4de';
      fillLightIntensity = 0.24;
      interiorBounceIntensity = 4.2;
    } else {
      skyBackground = 'radial-gradient(circle at 50% 34%, #35425d 0%, #1f2738 100%)';
      sunLightColor = '#a8c0f0';
      sunLightIntensity = 0.46;
      hemiSkyColor = '#8aa3cf';
      hemiGroundColor = '#463b33';
      hemiIntensity = 0.64;
      fillLightColor = '#9cb4de';
      fillLightIntensity = 0.24;
      interiorBounceIntensity = 4.2;
    }
  } else if (precipLevel === 'heavy') {
    // Dramatic brooding downpour sky so heavy rain is immediately unmistakable
    skyBackground = 'radial-gradient(circle at 50% 28%, #9aa9b8 0%, #68798a 100%)';
    sunLightColor = '#cad8e6';
    sunLightIntensity = 0.52;
    hemiSkyColor = '#cfdbe6';
    hemiGroundColor = '#a89f8f';
    hemiIntensity = 1.05;
    fillLightColor = '#bccad8';
    fillLightIntensity = 0.44;
    interiorBounceIntensity = 2.4;
  } else if (precipLevel === 'moderate') {
    skyBackground = 'radial-gradient(circle at 50% 28%, #b9c6d1 0%, #8698a8 100%)';
    sunLightColor = '#dbe5ef';
    sunLightIntensity = 0.64;
    hemiSkyColor = '#e0e8f0';
    hemiGroundColor = '#b7ae9c';
    hemiIntensity = 1.15;
    fillLightColor = '#cdd9e5';
    fillLightIntensity = 0.48;
    interiorBounceIntensity = 1.9;
  } else if (isDreary) {
    skyBackground = isRaining
      ? 'radial-gradient(circle at 50% 30%, #d4dde4 0%, #a6b4c0 100%)'
      : isFoggy
      ? 'radial-gradient(circle at 50% 35%, #eaeeef 0%, #c8d1d6 100%)'
      : 'radial-gradient(circle at 50% 30%, #e1e6ea 0%, #bcc6cf 100%)';
    sunLightColor = '#e6eef5';
    sunLightIntensity = isRaining ? 0.78 : 0.9;
    hemiSkyColor = '#edf2f7';
    hemiGroundColor = '#c5bca9';
    hemiIntensity = 1.24;
    fillLightColor = '#dce5ee';
    fillLightIntensity = 0.52;
    interiorBounceIntensity = 1.3;
  } else if (timePhase === 'golden') {
    skyBackground = 'radial-gradient(circle at 50% 32%, #fce6cb 0%, #d8a98c 100%)';
    sunLightColor = '#ffc88a';
    sunLightIntensity = 1.48;
    hemiSkyColor = '#ffe8cc';
    hemiGroundColor = '#c9a684';
    hemiIntensity = 1.02;
    fillLightColor = '#ffd4aa';
    fillLightIntensity = 0.4;
    interiorBounceIntensity = 1.0;
  }

  return {
    rawState,
    conditionLabel,
    shortLabel,
    temperatureF: temp,
    windSpeedMph: Math.round(windSpeed),
    windBearingDeg: windBearing,
    windCardinal: bearingToCardinal(windBearing),
    cloudCoverPct: Math.round(clouds),
    humidityPct,
    dewPointF,
    pressureInHg,
    uvIndex,
    precipRateInHr,
    timePhase,
    isDreary,
    isFoggy,
    isRaining,
    isStormy,
    precipLevel,
    skyBackground,
    sunLightPos,
    sunLightColor,
    sunLightIntensity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    fillLightColor,
    fillLightIntensity,
    interiorBounceIntensity,
  };
}

function formatShortHour(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isTomorrow =
    d.getDate() !== now.getDate() && d.getTime() - now.getTime() > 6 * 3600 * 1000;
  const h = d.toLocaleTimeString([], { hour: 'numeric' });
  return isTomorrow ? `${h} tomorrow` : h;
}

function isWetPoint(pt: WeatherForecastPoint): boolean {
  const rate = pt.precipitation ?? 0;
  const st = (pt.condition || '').toLowerCase();
  return rate >= 0.005 || st.includes('rain') || st === 'pouring' || st === 'hail';
}

function isSunnyBreakPoint(pt: WeatherForecastPoint): boolean {
  const d = new Date(pt.datetime);
  const hr = d.getHours();
  if (hr < 7 || hr > 19) return false;
  if (isWetPoint(pt)) return false;
  const st = (pt.condition || '').toLowerCase();
  const clouds = pt.cloud_coverage ?? 50;
  return st === 'sunny' || (st === 'partlycloudy' && clouds <= 45) || clouds <= 35;
}

/**
 * Generates a high-signal contextual headline answering what a homeowner actually wonders:
 * - When raining: exact rate in"/hr, whether it peaks harder, and when it lets up.
 * - When dry & grey: when the sun actually breaks through (or if it stays cloudy).
 * - When rain is incoming soon: when it starts and how hard it gets.
 * - When clear: sunrise/sunset & when weather next shifts.
 */
export function computeWeatherInsight(
  mood: ResolvedWeatherMood,
  hourly: WeatherForecastPoint[],
  daily: WeatherForecastPoint[],
  sunEntity?: EntityRecord
): WeatherInsight {
  const nowMs = Date.now();
  const upcoming = hourly.filter((p) => Date.parse(p.datetime) >= nowMs - 45 * 60 * 1000);
  const next24 = upcoming.slice(0, 24);
  const next6 = upcoming.slice(0, 6);

  const total24In = next24.reduce((acc, p) => acc + (p.precipitation ?? 0), 0);
  const peakNext12 = upcoming.slice(0, 12).reduce<{ rate: number; pt: WeatherForecastPoint | null }>(
    (best, pt) => {
      const r = pt.precipitation ?? 0;
      return r > best.rate ? { rate: r, pt } : best;
    },
    { rate: 0, pt: null }
  );

  // 1. Currently raining (or rain in the very first upcoming hour)
  if (mood.isRaining || (next6[0] && isWetPoint(next6[0]))) {
    const rateStr = `${mood.precipRateInHr.toFixed(2)}"/hr`;
    const firstDryIdx = upcoming.findIndex((p, idx) => idx > 0 && !isWetPoint(p));
    const dryPt = firstDryIdx > 0 ? upcoming[firstDryIdx] : null;
    const sunAfterRain = upcoming.find((p) => isSunnyBreakPoint(p));

    let headline = `${mood.conditionLabel} now (${rateStr})`;
    if (peakNext12.pt && peakNext12.rate >= mood.precipRateInHr + 0.04) {
      const peakDesc = describePrecipRate(
        classifyPrecipLevel(peakNext12.pt.condition, peakNext12.rate),
        peakNext12.rate,
        peakNext12.pt.condition
      ).toLowerCase();
      headline = `${mood.conditionLabel} (${rateStr}) — building to ${peakDesc} (${peakNext12.rate.toFixed(
        2
      )}"/hr) around ${formatShortHour(peakNext12.pt.datetime)}`;
    } else if (dryPt) {
      headline = `${mood.conditionLabel} (${rateStr}) — eases up around ${formatShortHour(
        dryPt.datetime
      )}`;
    }

    const parts: string[] = [];
    if (dryPt && !headline.includes('eases up')) {
      parts.push(`Dry window around ${formatShortHour(dryPt.datetime)}`);
    } else if (!dryPt && upcoming.length >= 12) {
      parts.push('Wet through the next 24h');
    }
    if (total24In >= 0.02) {
      parts.push(`${total24In.toFixed(2)}" expected next 24h`);
    }
    if (sunAfterRain) {
      parts.push(`Sun breaks ~${formatShortHour(sunAfterRain.datetime)}`);
    }

    return {
      focusMode: 'rain',
      headline,
      subline: parts.join(' • ') || `Wind ${mood.windSpeedMph} mph ${mood.windCardinal}`,
      accentBadge: rateStr,
    };
  }

  // 2. Dry right now, but rain arrives within the next 12 hours
  const nextRain = upcoming.slice(0, 12).find((p) => isWetPoint(p));
  if (nextRain) {
    const startStr = formatShortHour(nextRain.datetime);
    const peakStr =
      peakNext12.rate >= 0.02 ? `peaking at ${peakNext12.rate.toFixed(2)}"/hr` : 'light showers';
    return {
      focusMode: 'rain',
      headline: `Dry for now — rain starts around ${startStr}`,
      subline: `Expected ${peakStr}${total24In >= 0.02 ? ` • ${total24In.toFixed(2)}" over 24h` : ''}`,
      accentBadge: `Rain ~${new Date(nextRain.datetime).toLocaleTimeString([], { hour: 'numeric' })}`,
    };
  }

  // 3. Grey / overcast / foggy & dry -> Answer "When does it get sunny?"
  if (mood.isDreary || mood.cloudCoverPct >= 65) {
    const firstSunny = upcoming.find((p) => isSunnyBreakPoint(p));
    const nextSunnyDay = daily.find((d, i) => {
      if (i === 0) return false;
      const st = (d.condition || '').toLowerCase();
      return st === 'sunny' || st === 'partlycloudy';
    });

    if (firstSunny) {
      const sunLabel = formatShortHour(firstSunny.datetime);
      return {
        focusMode: 'clouds',
        headline: `${mood.conditionLabel} (${mood.cloudCoverPct}% clouds) — sun breaks out around ${sunLabel}`,
        subline: `Dry for the next 12h+ • High ${daily[0]?.temperature ?? mood.temperatureF}°F`,
        accentBadge: `Sun ~${new Date(firstSunny.datetime).toLocaleTimeString([], { hour: 'numeric' })}`,
      };
    }

    if (nextSunnyDay) {
      const dayName = new Date(nextSunnyDay.datetime).toLocaleDateString([], { weekday: 'short' });
      return {
        focusMode: 'clouds',
        headline: `Staying grey (${mood.cloudCoverPct}% clouds) — brighter skies by ${dayName}`,
        subline: `Dry stretch through tomorrow • ${mood.windSpeedMph} mph ${mood.windCardinal}`,
        accentBadge: `${mood.cloudCoverPct}% Clouds`,
      };
    }

    return {
      focusMode: 'clouds',
      headline: `${mood.conditionLabel} (${mood.cloudCoverPct}% clouds) — overcast holds through tomorrow`,
      subline: `No rain in the next 12h • Wind ${mood.windSpeedMph} mph ${mood.windCardinal}`,
      accentBadge: `${mood.cloudCoverPct}% Clouds`,
    };
  }

  // 4. Clear / sunny / partly cloudy
  const sunParts: string[] = [];
  if (mood.timePhase === 'night' && typeof sunEntity?.attributes?.next_rising === 'string') {
    const rise = new Date(sunEntity.attributes.next_rising);
    if (!Number.isNaN(rise.getTime())) {
      sunParts.push(`Sunrise ${rise.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    }
  } else if (typeof sunEntity?.attributes?.next_setting === 'string') {
    const setTime = new Date(sunEntity.attributes.next_setting);
    if (!Number.isNaN(setTime.getTime())) {
      sunParts.push(`Sunset ${setTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    }
  }

  const nextRainDay = daily.find((d, i) => i > 0 && (d.precipitation ?? 0) >= 0.05);
  if (nextRainDay) {
    const dayName = new Date(nextRainDay.datetime).toLocaleDateString([], { weekday: 'short' });
    sunParts.push(`Next rain ${dayName} (${formatPrecipInches(nextRainDay.precipitation ?? 0)})`);
  } else {
    sunParts.push('Dry stretch ahead');
  }

  return {
    focusMode: 'clear',
    headline: `${mood.conditionLabel} & ${mood.temperatureF}°F — ${mood.cloudCoverPct}% cloud cover`,
    subline: sunParts.join(' • '),
    accentBadge: `${mood.cloudCoverPct}% Clouds`,
  };
}

function formatCompactMilestoneTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric' });
}

function formatExactClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Computes 3 clean, scannable visual milestones for the horizontal Story Rail.
 * Every milestone carries a focusHourIso so tapping it smoothly scrubs the 6-hour strip.
 */
export function computeWeatherStoryMilestones(
  mood: ResolvedWeatherMood,
  hourly: WeatherForecastPoint[],
  daily: WeatherForecastPoint[],
  sunEntity?: EntityRecord
): WeatherStoryMilestone[] {
  const nowMs = Date.now();
  const upcoming = hourly.filter((p) => Date.parse(p.datetime) >= nowMs - 55 * 60 * 1000);
  const next24 = upcoming.slice(0, 24);
  const total24In = next24.reduce((acc, p) => acc + (p.precipitation ?? 0), 0);

  const nextSunIso =
    mood.timePhase === 'night'
      ? (sunEntity?.attributes?.next_rising as string | undefined)
      : (sunEntity?.attributes?.next_setting as string | undefined);
  const sunMilestone = (): WeatherStoryMilestone => ({
    id: 'sun-event',
    kind: mood.timePhase === 'night' ? 'sunrise' : 'sunset',
    timeLabel: nextSunIso ? formatExactClock(nextSunIso) : mood.timePhase === 'night' ? 'Morning' : 'Evening',
    title: mood.timePhase === 'night' ? 'Sunrise' : 'Sunset',
    sublabel: total24In < 0.02 ? 'Dry stretch' : `${total24In.toFixed(2)}" 24h`,
    focusHourIso: nextSunIso || null,
    preferSunBars: true,
    bg: mood.timePhase === 'night' ? '#fcecc8' : '#fae2d2',
    border: mood.timePhase === 'night' ? '#d9822b' : '#d9653b',
    accent: mood.timePhase === 'night' ? '#b86411' : '#b54922',
    stopColor: mood.timePhase === 'night' ? '#e6922e' : '#d9653b',
  });

  // 1. CURRENTLY RAINING
  if (mood.isRaining || (upcoming[0] && isWetPoint(upcoming[0]))) {
    const peakNext18 = upcoming.slice(0, 18).reduce<{ rate: number; pt: WeatherForecastPoint | null }>(
      (best, pt) => {
        const r = pt.precipitation ?? 0;
        return r > best.rate ? { rate: r, pt } : best;
      },
      { rate: 0, pt: null }
    );
    const firstDry = upcoming.find((p, idx) => idx > 0 && !isWetPoint(p));
    const sunAfterRain = upcoming.slice(0, 36).find((p) => isSunnyBreakPoint(p));

    const node1: WeatherStoryMilestone =
      peakNext18.pt && peakNext18.rate >= mood.precipRateInHr + 0.03
        ? {
            id: 'rain-peak',
            kind: 'rain_heavy',
            timeLabel: formatCompactMilestoneTime(peakNext18.pt.datetime),
            title: 'Peak Rain',
            sublabel: `${peakNext18.rate.toFixed(2)}"/hr`,
            focusHourIso: peakNext18.pt.datetime,
            bg: '#dceaf6',
            border: '#2c5d8f',
            accent: '#1f4b7a',
            stopColor: '#2c5d8f',
          }
        : {
            id: 'rain-now',
            kind: mood.precipLevel === 'heavy' || mood.precipLevel === 'moderate' ? 'rain_heavy' : 'drizzle',
            timeLabel: 'Now',
            title: mood.conditionLabel,
            sublabel: `${mood.precipRateInHr.toFixed(2)}"/hr`,
            focusHourIso: null,
            bg: '#dceaf6',
            border: '#3b6e9c',
            accent: '#1f4b7a',
            stopColor: '#3b6e9c',
          };

    const node2: WeatherStoryMilestone = firstDry
      ? {
          id: 'rain-stops',
          kind: 'cloud_dry',
          timeLabel: formatCompactMilestoneTime(firstDry.datetime),
          title: 'Rain Stops',
          sublabel: total24In >= 0.02 ? `${total24In.toFixed(2)}" 24h` : 'Clears up',
          focusHourIso: firstDry.datetime,
          bg: '#efe9dc',
          border: '#8c7e6d',
          accent: '#5b4c40',
          stopColor: '#94a3b8',
        }
      : {
          id: 'rain-24h',
          kind: 'rain_heavy',
          timeLabel: `${total24In.toFixed(2)}"`,
          title: 'Next 24h',
          sublabel: 'Wet stretch',
          focusHourIso: upcoming[Math.min(10, Math.max(0, upcoming.length - 1))]?.datetime || null,
          bg: '#e2ebf4',
          border: '#4b79a1',
          accent: '#235487',
          stopColor: '#4b79a1',
        };

    const node3: WeatherStoryMilestone = sunAfterRain
      ? {
          id: 'sun-break',
          kind: 'sun_break',
          timeLabel: formatCompactMilestoneTime(sunAfterRain.datetime),
          title: 'Sun Out',
          sublabel: `${Math.round(sunAfterRain.temperature)}° bright`,
          focusHourIso: sunAfterRain.datetime,
          preferSunBars: true,
          bg: '#fcecc8',
          border: '#d9822b',
          accent: '#b86411',
          stopColor: '#e6922e',
        }
      : sunMilestone();

    return [node1, node2, node3];
  }

  // 2. DRY NOW, RAIN COMING WITHIN 18 HOURS
  const rainStartIdx = upcoming.slice(0, 18).findIndex((p) => isWetPoint(p));
  if (rainStartIdx >= 0) {
    const startPt = upcoming[rainStartIdx];
    const peakRain = upcoming.slice(rainStartIdx, rainStartIdx + 14).reduce<WeatherForecastPoint>(
      (best, pt) => ((pt.precipitation ?? 0) > (best.precipitation ?? 0) ? pt : best),
      startPt
    );
    const rainEnd = upcoming.slice(rainStartIdx + 1).find((p) => !isWetPoint(p));

    const node1: WeatherStoryMilestone = {
      id: 'rain-starts',
      kind: 'drizzle',
      timeLabel: formatCompactMilestoneTime(startPt.datetime),
      title: 'Rain Starts',
      sublabel: `${(startPt.precipitation ?? 0.01).toFixed(2)}"/hr`,
      focusHourIso: startPt.datetime,
      bg: '#e6eff7',
      border: '#4b86b8',
      accent: '#235487',
      stopColor: '#4b86b8',
    };

    const node2: WeatherStoryMilestone = {
      id: 'rain-peak',
      kind: (peakRain.precipitation ?? 0) >= 0.08 ? 'rain_heavy' : 'drizzle',
      timeLabel: formatCompactMilestoneTime(peakRain.datetime),
      title: 'Peak Rain',
      sublabel: `${(peakRain.precipitation ?? 0.02).toFixed(2)}"/hr`,
      focusHourIso: peakRain.datetime,
      bg: '#dceaf6',
      border: '#2c5d8f',
      accent: '#1f4b7a',
      stopColor: '#2c5d8f',
    };

    const node3: WeatherStoryMilestone = rainEnd
      ? {
          id: 'rain-clears',
          kind: 'cloud_dry',
          timeLabel: formatCompactMilestoneTime(rainEnd.datetime),
          title: 'Clears Up',
          sublabel: total24In >= 0.02 ? `${total24In.toFixed(2)}" 24h` : 'Dry after',
          focusHourIso: rainEnd.datetime,
          bg: '#efe9dc',
          border: '#8c7e6d',
          accent: '#5b4c40',
          stopColor: '#94a3b8',
        }
      : sunMilestone();

    return [node1, node2, node3];
  }

  // 3. DRY & GREY / OVERCAST / FOGGY
  if (mood.isDreary || mood.cloudCoverPct >= 65) {
    const firstSunny = upcoming.slice(0, 36).find((p) => isSunnyBreakPoint(p));
    const daytimeHours = upcoming.slice(0, 24).filter((p) => {
      const hr = new Date(p.datetime).getHours();
      return hr >= 8 && hr <= 18;
    });
    const brightestHour = daytimeHours.reduce<WeatherForecastPoint | null>(
      (best, p) =>
        !best || (p.cloud_coverage ?? 100) < (best.cloud_coverage ?? 100) ? p : best,
      null
    );

    const node1: WeatherStoryMilestone = {
      id: 'grey-now',
      kind: 'cloud_dry',
      timeLabel: 'Now',
      title: mood.conditionLabel,
      sublabel: `${mood.cloudCoverPct}% clouds`,
      focusHourIso: null,
      preferSunBars: true,
      bg: '#e8edf2',
      border: '#64748b',
      accent: '#475569',
      stopColor: '#94a3b8',
    };

    const node2: WeatherStoryMilestone = firstSunny
      ? {
          id: 'sun-break',
          kind: 'sun_break',
          timeLabel: formatCompactMilestoneTime(firstSunny.datetime),
          title: 'Sun Out',
          sublabel: `${Math.round(firstSunny.temperature)}° bright`,
          focusHourIso: firstSunny.datetime,
          preferSunBars: true,
          bg: '#fcecc8',
          border: '#d9822b',
          accent: '#b86411',
          stopColor: '#e6922e',
        }
      : brightestHour
      ? {
          id: 'brightest',
          kind: 'cloud_dry',
          timeLabel: formatCompactMilestoneTime(brightestHour.datetime),
          title: 'Brightest',
          sublabel: `${Math.round(brightestHour.cloud_coverage ?? 75)}% clouds`,
          focusHourIso: brightestHour.datetime,
          preferSunBars: true,
          bg: '#f2ece0',
          border: '#8c7e6d',
          accent: '#5b4c40',
          stopColor: '#b5a897',
        }
      : sunMilestone();

    const nextRainDay = daily.find((d, i) => i > 0 && (d.precipitation ?? 0) >= 0.08);
    const node3: WeatherStoryMilestone =
      node2.id !== 'sun-event'
        ? sunMilestone()
        : nextRainDay
        ? {
            id: 'next-rain',
            kind: 'drizzle',
            timeLabel: new Date(nextRainDay.datetime).toLocaleDateString([], { weekday: 'short' }),
            title: 'Next Rain',
            sublabel: `${(nextRainDay.precipitation ?? 0).toFixed(2)}"`,
            focusHourIso: null,
            bg: '#e6eff7',
            border: '#4b86b8',
            accent: '#235487',
            stopColor: '#4b86b8',
          }
        : sunMilestone();

    return [node1, node2, node3];
  }

  // 4. CLEAR / SUNNY / CLEAR NIGHT
  const peakTempPt = next24.reduce<WeatherForecastPoint | null>(
    (best, p) => (!best || p.temperature > best.temperature ? p : best),
    null
  );
  const nextRainDay = daily.find((d, i) => i > 0 && (d.precipitation ?? 0) >= 0.08);

  const node1: WeatherStoryMilestone = {
    id: 'clear-now',
    kind: mood.timePhase === 'night' ? 'clear_night' : 'sun_break',
    timeLabel: 'Now',
    title: mood.conditionLabel,
    sublabel: `${mood.cloudCoverPct}% clouds`,
    focusHourIso: null,
    preferSunBars: true,
    bg: mood.timePhase === 'night' ? '#e6ecf6' : '#fcecc8',
    border: mood.timePhase === 'night' ? '#4c628a' : '#d9822b',
    accent: mood.timePhase === 'night' ? '#364a70' : '#b86411',
    stopColor: mood.timePhase === 'night' ? '#5c74a3' : '#e6922e',
  };

  const node2: WeatherStoryMilestone = peakTempPt
    ? {
        id: 'day-high',
        kind: 'sun_break',
        timeLabel: formatCompactMilestoneTime(peakTempPt.datetime),
        title: 'Warmest',
        sublabel: `${Math.round(peakTempPt.temperature)}° high`,
        focusHourIso: peakTempPt.datetime,
        preferSunBars: true,
        bg: '#fcecc8',
        border: '#d9822b',
        accent: '#b86411',
        stopColor: '#e6922e',
      }
    : sunMilestone();

  const node3: WeatherStoryMilestone = nextRainDay
    ? {
        id: 'next-rain-day',
        kind: 'drizzle',
        timeLabel: new Date(nextRainDay.datetime).toLocaleDateString([], { weekday: 'short' }),
        title: 'Next Rain',
        sublabel: `${(nextRainDay.precipitation ?? 0).toFixed(2)}"`,
        focusHourIso: null,
        bg: '#e6eff7',
        border: '#4b86b8',
        accent: '#235487',
        stopColor: '#4b86b8',
      }
    : sunMilestone();

  return [node1, node2, node3];
}
