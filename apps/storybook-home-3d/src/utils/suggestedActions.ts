import type { EntityRecord } from '../store/useHomeStore';
import type { ResolvedWeatherMood } from './weatherMood';

export type SuggestedActionId =
  | 'lock_front_door'
  | 'close_garage'
  | 'inspect_alert_camera'
  | 'soften_indoor_lamps'
  | 'cozy_dreary_glow'
  | 'sunny_exterior_off'
  | 'evening_bistro_star'
  | 'movie_dim'
  | 'office_soft_focus'
  | 'goodnight'
  | 'rescan_driveway';

export interface SuggestedActionItem {
  id: SuggestedActionId;
  label: string;
  reason: string;
  tone: 'alert' | 'warm' | 'sage' | 'neutral';
  iconKind: 'lock' | 'garage' | 'camera' | 'lamp' | 'sun' | 'sparkles' | 'tv' | 'moon' | 'car';
  targetEntityId?: string;
}

const DIMMABLE_INDOOR_LAMPS = [
  'light.lamp_orb_living',
  'light.lamp_round_bedroom',
  'light.lamp_orb_office',
  'light.lamp_donut_office',
];

const ALL_INDOOR_LAMPS = [
  'light.lamp_donut_living',
  'light.lamp_orb_living',
  'light.lamp_round_bedroom',
  'light.lamp_woven',
  'light.lamp_orb_office',
  'light.lamp_mushroom_office',
  'light.lamp_donut_office',
];

const EXTERIOR_AMBIANCE_SWITCHES = [
  'switch.tp_link_smart_plug_0d7a_plug_2',
  'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
];

export function computeSuggestedActions(
  entities: Record<string, EntityRecord>,
  mood: ResolvedWeatherMood,
  scanningDriveway: boolean
): SuggestedActionItem[] {
  const suggestions: SuggestedActionItem[] = [];
  const hour = new Date().getHours();

  // 1. SECURITY & ACTIVE CAMERA ALERTS (Top Priority)
  const lockState = entities['lock.entry_way_encode_plus']?.state;
  if (lockState && lockState !== 'locked') {
    suggestions.push({
      id: 'lock_front_door',
      label: 'Lock Front Door',
      reason: 'Entryway Encode Plus is unlocked',
      tone: 'alert',
      iconKind: 'lock',
    });
  }

  const garageState = entities['cover.garage_door']?.state;
  if (garageState === 'open') {
    suggestions.push({
      id: 'close_garage',
      label: 'Close Garage Door',
      reason: 'Roll-up garage door is open',
      tone: 'alert',
      iconKind: 'garage',
    });
  }

  const doorbellAlert =
    entities['binary_sensor.reolink_video_doorbell_poe_visitor']?.state === 'on' ||
    entities['binary_sensor.reolink_video_doorbell_poe_person']?.state === 'on';
  const drivewayAlert =
    entities['binary_sensor.rlc_833a_person']?.state === 'on' ||
    entities['binary_sensor.rlc_833a_vehicle']?.state === 'on';
  const backyardAlert = entities['binary_sensor.rlc_833a_person_2']?.state === 'on';

  if (doorbellAlert) {
    suggestions.push({
      id: 'inspect_alert_camera',
      label: 'View Front Doorbell',
      reason: 'Person / visitor detected at stairs',
      tone: 'alert',
      iconKind: 'camera',
      targetEntityId: 'camera.reolink_video_doorbell_poe_fluent',
    });
  } else if (backyardAlert) {
    suggestions.push({
      id: 'inspect_alert_camera',
      label: 'View Backyard Cam',
      reason: 'Person motion in backyard',
      tone: 'alert',
      iconKind: 'camera',
      targetEntityId: 'camera.rlc_833a_fluent_2',
    });
  } else if (drivewayAlert) {
    suggestions.push({
      id: 'inspect_alert_camera',
      label: 'View Driveway Cam',
      reason: 'Live motion on driveway feed',
      tone: 'alert',
      iconKind: 'camera',
      targetEntityId: 'camera.rlc_833a_fluent',
    });
  }

  // 2. TV / MOVIE GLARE CONTEXT
  const tvPlaying =
    entities['media_player.living_room_living_room_tv']?.state === 'playing' ||
    entities['media_player.living_room_4k_2']?.state === 'playing';
  const livingDonutOn = entities['light.lamp_donut_living']?.state === 'on';
  const livingOrbRec = entities['light.lamp_orb_living'];
  const livingOrbPct =
    livingOrbRec?.state === 'on'
      ? Math.round(((Number(livingOrbRec.attributes.brightness) || 255) / 255) * 100)
      : 0;

  if (tvPlaying && (livingDonutOn || livingOrbPct > 28)) {
    suggestions.push({
      id: 'movie_dim',
      label: 'Movie Soft Dim',
      reason: 'TV playing • soften living glare to 20%',
      tone: 'warm',
      iconKind: 'tv',
    });
  }

  // 3. NORTH-FACING WEATHER, SOFT INDOOR LIGHTING & TIME-OF-DAY CONTEXT
  const indoorOnCount = ALL_INDOOR_LAMPS.filter((id) => entities[id]?.state === 'on').length;
  const exteriorOnCount = EXTERIOR_AMBIANCE_SWITCHES.filter(
    (id) => entities[id]?.state === 'on'
  ).length;
  const anyBrightDimmable = DIMMABLE_INDOOR_LAMPS.some((id) => {
    const rec = entities[id];
    if (!rec || rec.state !== 'on') return false;
    const pct = Math.round(((Number(rec.attributes.brightness) || 255) / 255) * 100);
    return pct > 48;
  });

  if (mood.timePhase === 'golden' || mood.timePhase === 'night') {
    if (exteriorOnCount < EXTERIOR_AMBIANCE_SWITCHES.length) {
      suggestions.push({
        id: 'evening_bistro_star',
        label: 'Light Star & Bistro',
        reason:
          mood.timePhase === 'golden'
            ? 'Golden hour • warm up exterior lights'
            : 'Nightfall • turn on Star & string lights',
        tone: 'warm',
        iconKind: 'sparkles',
      });
    }
    if ((mood.timePhase === 'night' || hour >= 21) && indoorOnCount + exteriorOnCount > 0) {
      suggestions.push({
        id: 'goodnight',
        label: 'Goodnight House',
        reason: `${indoorOnCount + exteriorOnCount} lights on • lock & power down`,
        tone: 'neutral',
        iconKind: 'moon',
      });
    }
  } else if (mood.isDreary) {
    // North-facing house on dreary / cloudy / rainy days: NEVER nag to turn lights off;
    // instead offer soft cozy indoor glow (~42%)!
    if (indoorOnCount < 3) {
      suggestions.push({
        id: 'cozy_dreary_glow',
        label: 'Cozy Rainy-Day Lamps',
        reason: `${mood.conditionLabel} • soft 45% North-facing glow`,
        tone: 'warm',
        iconKind: 'lamp',
      });
    } else if (anyBrightDimmable) {
      suggestions.push({
        id: 'soften_indoor_lamps',
        label: 'Soften Indoor Glow (42%)',
        reason: `${mood.conditionLabel} • gentler North-facing lamps`,
        tone: 'warm',
        iconKind: 'lamp',
      });
    }
  } else if (mood.cloudCoverPct < 45 && exteriorOnCount > 0) {
    // Genuinely bright, clear sunny day with exterior string/star lights left on
    suggestions.push({
      id: 'sunny_exterior_off',
      label: 'Daytime Strings Off',
      reason: `Clear sunny sky • ${exteriorOnCount} outdoor lights on`,
      tone: 'sage',
      iconKind: 'sun',
    });
  }

  // 4. WORKDAY OFFICE SOFT LIGHT OR DRIVEWAY AI REFRESH
  const officeOn =
    entities['light.lamp_orb_office']?.state === 'on' ||
    entities['light.lamp_mushroom_office']?.state === 'on';
  if (suggestions.length < 3 && mood.timePhase === 'day' && hour >= 8 && hour <= 18 && !officeOn) {
    suggestions.push({
      id: 'office_soft_focus',
      label: "Warm Sam's Office",
      reason: 'Soft 45% desk & orb glow',
      tone: 'warm',
      iconKind: 'lamp',
    });
  }

  if (suggestions.length < 3 && !scanningDriveway) {
    let fleetText = 'Check RLC-833A camera';
    const raw = entities['input_text.driveway_cars_state']?.state;
    if (raw && raw.startsWith('{')) {
      try {
        const p = JSON.parse(raw) as Record<string, string>;
        const names: Record<string, string> = {
          miata: 'Miata',
          rivian_r2: 'R2',
          cx9: 'CX-9',
          guest: 'Guest',
        };
        const list = [
          ...[p.fl, p.fr, p.rb].filter((c) => c && c !== 'none').map((c) => names[c] || c),
          ...(p.st && p.st !== 'none' ? [`${names[p.st] || p.st} (St)`] : []),
        ];
        fleetText = `${list.length ? list.join(' + ') : 'Empty'} • scanned ${p.updated || 'recently'}`;
      } catch {
        // ignore
      }
    }
    suggestions.push({
      id: 'rescan_driveway',
      label: 'Scan Driveway Fleet',
      reason: fleetText,
      tone: 'sage',
      iconKind: 'car',
    });
  }

  return suggestions.slice(0, 3);
}
