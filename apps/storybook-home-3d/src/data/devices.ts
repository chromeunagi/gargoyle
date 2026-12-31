export type DeviceCategory = 'lighting' | 'cameras' | 'security' | 'media' | 'sensors';
export type FloorLevel = 1 | 2 | 3;

export const RIVIAN_DEVICE_ID = 'sensor.driveway_slider_battery_state_of_charge';
export const BEDROOM_BLINDS_ID = 'cover.ble_roller_v2_curtain';

export interface SmartDeviceConfig {
  id: string; // Primary Home Assistant entity_id
  name: string;
  shortLabel: string;
  room: string;
  floor: FloorLevel;
  category: DeviceCategory;
  domain: 'light' | 'switch' | 'lock' | 'cover' | 'camera' | 'media_player' | 'sensor' | 'binary_sensor' | 'vacuum';
  /** Local 3D coordinates relative to floor base [x, localY, z] in feet.
   *  Facing house from Sierra Point Rd (+Z = North/Front, -Z = South/Rear):
   *    -X = Left/East (Entry stairs, Kitchen, L3 Bedroom, Spiral Stair)
   *    +X = Right/West (Driveway, Garage, Dining, L3 Sam's Office, L3 Rear Bath)
   */
  localPos: [number, number, number];
  /** Optional 3D offset [dx, dy, dz] for the floating Storybook callout pill + leader line */
  pinOffset?: [number, number, number];
  /** Optional distinct 3D offset [dx, dy, dz] for the compact 26px circular icon badge */
  compactPinOffset?: [number, number, number];
  /** Optional target [x, localY, z] for camera FOV cones */
  fovTarget?: [number, number, number];
  fovRadius?: number;
  lightColor?: string;
  lightIntensity?: number;
  guarded?: boolean; // Requires hold/confirm before toggling (locks, garage)
  relatedEntities?: {
    label: string;
    entityId: string;
    unit?: string;
  }[];
  floodlightEntityId?: string;
  showPinByDefault?: boolean;
}

export interface RoomZone {
  id: string;
  name: string;
  floor: FloorLevel;
  center: [number, number, number]; // [x, localY, z]
  bounds: [number, number, number, number]; // [x0, x1, z0, z1]
  description: string;
}

export const ROOM_ZONES: RoomZone[] = [
  // Level 1 (Street / Driveway grade)
  {
    id: 'driveway',
    name: 'Driveway & Street',
    floor: 1,
    center: [2.0, 0.5, 34.5],
    bounds: [-10.0, 15.0, 23.0, 49.0],
    description: 'Full 2-car concrete driveway, angled Sierra Point Rd sidewalk & street tree',
  },
  {
    id: 'garage',
    name: 'Garage',
    floor: 1,
    center: [1.8, 3.5, 11],
    bounds: [-8.5, 12, -2, 23],
    description: 'Street-level podium garage beneath Living Room',
  },
  // Level 2 (Main Living Floor — HA "Downstairs")
  {
    id: 'entry_way',
    name: 'Entryway & Front Stairs',
    floor: 2,
    center: [-11.5, 3, 25],
    bounds: [-15, -8, 19, 48],
    description: 'Two-stage stone & wood staircase, white retaining wall & cedar entry pergola',
  },
  {
    id: 'living_room',
    name: 'Living Room',
    floor: 2,
    center: [1, 3, 15.5],
    bounds: [-11.6, 11.6, 8.4, 22.6],
    description: 'Front full-width living space with wide street-facing picture window',
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    floor: 2,
    center: [-6.2, 3, 2.6],
    bounds: [-11.6, -0.6, -3.0, 8.2],
    description: 'Mid-East U-counter kitchen with stove peninsula & side door',
  },
  {
    id: 'dining_room',
    name: 'Dining Room',
    floor: 2,
    center: [5.8, 3, 2.6],
    bounds: [-0.4, 11.6, -3.0, 8.2],
    description: 'Mid-West dining space beside kitchen peninsula',
  },
  {
    id: 'guest_room',
    name: 'Rear-Left Room (Guest)',
    floor: 2,
    center: [-6.8, 3, -16],
    bounds: [-11.6, -2.0, -22.6, -9.7],
    description: 'East rear room opening toward lower wood deck',
  },
  {
    id: 'dog_room',
    name: 'Dog Room',
    floor: 2,
    center: [6.8, 3, -15],
    bounds: [2.0, 11.6, -22.6, -7.5],
    description: 'Cozy West rear room & Zigbee2MQTT coordinator hub',
  },
  {
    id: 'backyard',
    name: 'Backyard & Patio (30\' × 25\')',
    floor: 2,
    center: [0, 2, -35.5],
    bounds: [-15, 15, -48, -23],
    description: 'Under-balcony flagstone firepit lounge, hot tub, turf lawn, gravel corner & Snow Peak teak table',
  },
  // Level 3 (Set-Back Upper Floor — HA "Upstairs")
  {
    id: 'bedroom',
    name: 'Bedroom',
    floor: 3,
    center: [-6.8, 3, -10.5],
    bounds: [-11.6, -1.9, -19.5, -0.4],
    description: 'Full-depth East upstairs bedroom (entryway side) with front view window',
  },
  {
    id: 'sam_s_office',
    name: "Sam's Office",
    floor: 3,
    center: [5.4, 3, -5.5],
    bounds: [-1.9, 11.6, -11.4, -0.4],
    description: 'L-shaped upstairs office expanding in front of the stairwell with leather sectional, mirrored closet & dual desks',
  },
  {
    id: 'upstairs_bath',
    name: 'Upstairs Bathroom',
    floor: 3,
    center: [8.2, 3, -18.1],
    bounds: [4.8, 11.6, -22.6, -13.6],
    description: "Full upstairs bathroom directly behind Sam's Office mirrored closet",
  },
  {
    id: 'upper_deck',
    name: 'Upper New Deck',
    floor: 3,
    center: [2.5, 2, -26.0],
    bounds: [-7.0, 12.0, -29.2, -23.0],
    description: "19' × 6' upper rear deck connected via East-corner spiral staircase",
  },
];

export const SMART_DEVICES: SmartDeviceConfig[] = [
  // ================= LEVEL 1: DRIVEWAY & GARAGE =================
  {
    id: RIVIAN_DEVICE_ID,
    name: 'Slider (Rivian R2)',
    shortLabel: 'Slider R2',
    room: 'Driveway & Street',
    floor: 1,
    category: 'sensors',
    domain: 'sensor',
    localPos: [4.8, 5.8, 33.4],
    showPinByDefault: false,
    relatedEntities: [
      { label: 'Est. Range', entityId: 'sensor.driveway_slider_estimated_vehicle_range', unit: 'mi' },
      { label: 'Charge Limit', entityId: 'sensor.driveway_slider_battery_state_of_charge_limit', unit: '%' },
      { label: 'Charging', entityId: 'binary_sensor.driveway_slider_charging_status' },
      { label: 'Plugged In', entityId: 'binary_sensor.driveway_slider_charger_connection' },
      { label: 'Cabin Temp', entityId: 'sensor.driveway_slider_cabin_temperature', unit: '°F' },
      { label: 'Preconditioning', entityId: 'binary_sensor.driveway_slider_cabin_climate_preconditioning' },
      { label: 'Power State', entityId: 'sensor.driveway_slider_power_state' },
      { label: 'Location', entityId: 'device_tracker.driveway_slider' },
    ],
  },
  {
    id: 'cover.garage_door',
    name: 'Garage Door',
    shortLabel: 'Garage',
    room: 'Garage',
    floor: 1,
    category: 'security',
    domain: 'cover',
    localPos: [1.8, 3.0, 23.3],
    pinOffset: [1.5, 0.2, 2.2],
    guarded: true,
    showPinByDefault: true,
  },
  {
    id: 'camera.rlc_833a_fluent',
    name: 'Driveway Cam (RLC-833A)',
    shortLabel: 'Driveway Cam',
    room: 'Driveway & Street',
    floor: 1,
    category: 'cameras',
    domain: 'camera',
    // Physically re-mounted on the top-right (+X / West) stucco pier of the garage door
    localPos: [10.75, 6.95, 23.2],
    pinOffset: [2.4, 1.3, 1.6],
    compactPinOffset: [1.1, 0.95, 0.8],
    fovTarget: [1.5, 0.15, 36.0],
    fovRadius: 7.5,
    floodlightEntityId: 'light.rlc_833a_floodlight',
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Person AI', entityId: 'binary_sensor.rlc_833a_person' },
      { label: 'Vehicle AI', entityId: 'binary_sensor.rlc_833a_vehicle' },
      { label: 'Scans Today', entityId: 'counter.driveway_scans_today' },
      { label: 'AI Cooldown', entityId: 'timer.driveway_ai_cooldown' },
      { label: 'Day/Night', entityId: 'sensor.rlc_833a_day_night_state' },
    ],
  },
  {
    id: 'light.rlc_833a_floodlight',
    name: 'Driveway Floodlight',
    shortLabel: 'Driveway Flood',
    room: 'Driveway & Street',
    floor: 1,
    category: 'lighting',
    domain: 'light',
    localPos: [10.75, 7.55, 23.3],
    lightColor: '#fff2cc',
    lightIntensity: 2.2,
    showPinByDefault: false,
  },
  {
    id: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
    name: 'Entry Pergola & Driveway String Lights',
    shortLabel: 'Driveway Strings',
    room: 'Driveway & Street',
    floor: 1,
    category: 'lighting',
    domain: 'switch',
    localPos: [-8.6, 15.2, 25.8],
    pinOffset: [-6.4, 2.3, 1.4],
    lightColor: '#ffd27d',
    lightIntensity: 1.6,
    showPinByDefault: false,
  },

  // ================= LEVEL 2: ENTRY, LIVING, KITCHEN, REAR, DECK =================
  {
    id: 'lock.entry_way_encode_plus',
    name: 'Schlage Encode Plus',
    shortLabel: 'Front Lock',
    room: 'Entryway & Front Stairs',
    floor: 2,
    category: 'security',
    domain: 'lock',
    localPos: [-8.45, 3.25, 23.12],
    compactPinOffset: [-2.65, -0.35, 1.65],
    pinOffset: [-3.4, -0.45, 1.9],
    guarded: true,
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Battery', entityId: 'sensor.entry_way_encode_plus_battery', unit: '%' },
      { label: '1-Touch Lock', entityId: 'switch.entry_way_encode_plus_1_touch_locking' },
    ],
  },
  {
    id: 'camera.reolink_video_doorbell_poe_fluent',
    name: 'Reolink Video Doorbell PoE',
    shortLabel: 'Doorbell Cam',
    room: 'Entryway & Front Stairs',
    floor: 2,
    category: 'cameras',
    domain: 'camera',
    // Mounted on the right (+X) side of the front entry door, closer to the Living Room window!
    localPos: [-7.75, 4.05, 23.12],
    compactPinOffset: [1.85, 1.55, 0.75],
    pinOffset: [2.45, 1.75, 0.9],
    fovTarget: [-10.2, 4.4, 34.5],
    fovRadius: 4.2,
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Visitor', entityId: 'binary_sensor.reolink_video_doorbell_poe_visitor' },
      { label: 'Person AI', entityId: 'binary_sensor.reolink_video_doorbell_poe_person' },
      { label: 'Pet AI', entityId: 'binary_sensor.reolink_video_doorbell_poe_pet' },
      { label: 'Motion', entityId: 'binary_sensor.reolink_video_doorbell_poe_motion' },
    ],
  },
  {
    id: 'switch.tp_link_smart_plug_0d7a_plug_2',
    name: 'Front Facade Star Light',
    shortLabel: 'Front Star',
    room: 'Living Room',
    floor: 2,
    category: 'lighting',
    domain: 'switch',
    localPos: [7.6, 4.3, 23.22],
    pinOffset: [4.2, 2.2, 1.6],
    lightColor: '#ffd88a',
    lightIntensity: 2.0,
    showPinByDefault: true,
    relatedEntities: [
      {
        label: 'Driveway Strings',
        entityId: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
      },
    ],
  },
  {
    id: 'light.lamp_donut_living',
    name: 'Living Donut Lamp',
    shortLabel: 'Donut Lamp',
    room: 'Living Room',
    floor: 2,
    category: 'lighting',
    domain: 'light',
    localPos: [-5.8, 2.4, 15.8],
    lightColor: '#ffb347',
    lightIntensity: 2.0,
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Live Power', entityId: 'sensor.lamp_donut_living_power', unit: 'W' },
      { label: 'Total Energy', entityId: 'sensor.lamp_donut_living_energy', unit: 'kWh' },
      { label: 'Voltage', entityId: 'sensor.lamp_donut_living_voltage', unit: 'V' },
    ],
  },
  {
    id: 'light.lamp_orb_living',
    name: 'Living Orb Floor Lamp',
    shortLabel: 'Living Orb',
    room: 'Living Room',
    floor: 2,
    category: 'lighting',
    domain: 'light',
    localPos: [8.6, 3.6, 19.2],
    pinOffset: [-1.8, 1.1, 2.8],
    lightColor: '#ffd88a',
    lightIntensity: 1.9,
    showPinByDefault: true,
  },
  {
    id: 'media_player.living_room_living_room_tv',
    name: 'LG OLED65C4 Living Room TV',
    shortLabel: 'Living Room TV',
    room: 'Living Room',
    floor: 2,
    category: 'media',
    domain: 'media_player',
    localPos: [9.8, 3.2, 14.5],
    pinOffset: [2.6, 2.4, -1.6],
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Soundbar', entityId: 'media_player.magnifi_mini_ax_1688' },
      { label: 'Apple TV 4K', entityId: 'media_player.living_room_4k_2' },
    ],
  },
  {
    id: 'media_player.home_assistant_voice_0a10a4_media_player',
    name: 'Home Assistant Voice Satellite',
    shortLabel: 'HA Voice',
    room: 'Living Room',
    floor: 2,
    category: 'media',
    domain: 'media_player',
    localPos: [-0.8, 2.9, 8.8],
    showPinByDefault: false,
  },
  {
    id: 'sensor.controller_cube_side',
    name: 'Aqara Controller Cube',
    shortLabel: 'Smart Cube',
    room: 'Living Room',
    floor: 2,
    category: 'sensors',
    domain: 'sensor',
    localPos: [1.5, 1.8, 15.2],
    showPinByDefault: false,
    relatedEntities: [
      { label: 'Battery', entityId: 'sensor.controller_cube_battery', unit: '%' },
      { label: 'SOMRIG 1 Batt', entityId: 'sensor.remote_somrig_1_battery', unit: '%' },
      { label: 'SOMRIG 2 Batt', entityId: 'sensor.remote_somrig_2_battery', unit: '%' },
    ],
  },
  {
    id: 'media_player.guest_room_display',
    name: 'Guest Room Display',
    shortLabel: 'Guest Display',
    room: 'Rear-Left Room (Guest)',
    floor: 2,
    category: 'media',
    domain: 'media_player',
    localPos: [-8.5, 2.6, -15.5],
    showPinByDefault: false,
  },
  {
    id: 'binary_sensor.zigbee2mqtt_bridge_connection_state',
    name: 'Zigbee2MQTT Mesh Bridge',
    shortLabel: 'Zigbee Hub',
    room: 'Dog Room',
    floor: 2,
    category: 'sensors',
    domain: 'binary_sensor',
    localPos: [8.2, 2.4, -14.5],
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Z2M Version', entityId: 'sensor.zigbee2mqtt_bridge_version' },
      { label: 'SOMRIG 3 Batt', entityId: 'sensor.remote_somrig_3_battery', unit: '%' },
      { label: 'SOMRIG 4 Batt', entityId: 'sensor.remote_somrig_4_battery', unit: '%' },
    ],
  },
  {
    id: 'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
    name: 'Backyard Hanging Bistro Lights',
    shortLabel: 'Backyard Bistro',
    room: "Backyard & Patio (30' × 25')",
    floor: 2,
    category: 'lighting',
    domain: 'switch',
    localPos: [0.5, 7.6, -37.5],
    pinOffset: [3.8, 1.6, -3.0],
    lightColor: '#ffd27d',
    lightIntensity: 1.9,
    showPinByDefault: true,
  },
  {
    id: 'camera.rlc_833a_fluent_2',
    name: 'Backyard Cam (RLC-833A)',
    shortLabel: 'Backyard Cam',
    room: "Backyard & Patio (30' × 25')",
    floor: 2,
    category: 'cameras',
    domain: 'camera',
    // Wall-mounted at the top-left of the sliding door (as seen from the backyard looking at the house)
    localPos: [10.25, 7.25, -23.2],
    pinOffset: [2.2, 1.3, -2.0],
    compactPinOffset: [0.95, 0.95, -0.85],
    fovTarget: [-1.0, 0.12, -36.0],
    fovRadius: 6.8,
    floodlightEntityId: 'light.rlc_833a_floodlight_2',
    showPinByDefault: true,
    relatedEntities: [
      { label: 'Person AI', entityId: 'binary_sensor.rlc_833a_person_2' },
      { label: 'Animal AI', entityId: 'binary_sensor.rlc_833a_animal_2' },
      { label: 'Motion', entityId: 'binary_sensor.rlc_833a_motion_2' },
    ],
  },

  // ================= ROBOT VACUUMS (Roborock — auto-wires to the first two vacuum.* entities in HA; position comes from placed docks) =================
  {
    id: 'vacuum.roborock_1',
    name: 'Cherie',
    shortLabel: 'Cherie',
    room: 'Living Room',
    floor: 2,
    category: 'sensors',
    domain: 'vacuum',
    localPos: [0, 0, 0],
    showPinByDefault: false,
  },
  {
    id: 'vacuum.roborock_2',
    name: 'Riley',
    shortLabel: 'Riley',
    room: 'Dog Room',
    floor: 2,
    category: 'sensors',
    domain: 'vacuum',
    localPos: [0, 0, 0],
    showPinByDefault: false,
  },

  // ================= LEVEL 3: BEDROOM (LEFT/EAST) & SAM'S OFFICE (RIGHT/WEST) =================
  {
    id: BEDROOM_BLINDS_ID,
    name: 'Bedroom Blinds',
    shortLabel: 'Blinds',
    room: 'Bedroom',
    floor: 3,
    category: 'lighting',
    domain: 'cover',
    localPos: [-6.8, 3.8, -0.55],
    pinOffset: [0, 1.8, 1.2],
    guarded: false,
    showPinByDefault: true,
  },
  {
    id: 'light.lamp_round_bedroom',
    name: 'Bedroom Lamp',
    shortLabel: 'Bedroom Lamp',
    room: 'Bedroom',
    floor: 3,
    category: 'lighting',
    domain: 'light',
    localPos: [-2.95, 2.9, -1.45],
    pinOffset: [-1.4, 1.4, 0.8],
    lightColor: '#ffd485',
    lightIntensity: 1.9,
    showPinByDefault: true,
  },
  {
    id: 'light.lamp_woven',
    name: 'Bedroom Dresser Lamp',
    shortLabel: 'Dresser Lamp',
    room: 'Bedroom',
    floor: 3,
    category: 'lighting',
    domain: 'light',
    localPos: [-10.55, 3.1, -18.0],
    lightColor: '#ffc978',
    lightIntensity: 1.5,
    showPinByDefault: false,
  },
  {
    id: 'media_player.bedroom_speaker',
    name: 'Bedroom Speaker',
    shortLabel: 'Bedroom Speaker',
    room: 'Bedroom',
    floor: 3,
    category: 'media',
    domain: 'media_player',
    localPos: [-9.8, 2.5, -7.8],
    showPinByDefault: false,
  },
  {
    id: 'light.lamp_orb_office',
    name: 'Office Orb Lamp',
    shortLabel: 'Office Orb',
    room: "Sam's Office",
    floor: 3,
    category: 'lighting',
    domain: 'light',
    localPos: [10.3, 3.9, -1.6],
    lightColor: '#ffe09e',
    lightIntensity: 1.9,
    showPinByDefault: true,
  },
  {
    id: 'light.lamp_mushroom_office',
    name: 'Office Alcove Table Lamp',
    shortLabel: 'Alcove Lamp',
    room: "Sam's Office",
    floor: 3,
    category: 'lighting',
    domain: 'light',
    localPos: [-0.85, 3.1, -9.65],
    lightColor: '#ffb85c',
    lightIntensity: 1.8,
    showPinByDefault: true,
  },
  {
    id: 'light.lamp_donut_office',
    name: 'Office Donut Wall Lamp',
    shortLabel: 'Office Donut',
    room: "Sam's Office",
    floor: 3,
    category: 'lighting',
    domain: 'light',
    localPos: [10.9, 3.3, -5.8],
    lightColor: '#ffa94d',
    lightIntensity: 1.5,
    showPinByDefault: false,
  },
];

/** Initial entity snapshot seeded directly from Sam's connected Home Assistant instance */
export const INITIAL_HA_SNAPSHOT: Record<
  string,
  { state: string; attributes: Record<string, unknown> }
> = {
  'cover.garage_door': { state: 'closed', attributes: { friendly_name: 'Garage Door' } },
  'cover.ble_roller_v2_curtain': {
    state: 'open',
    attributes: { friendly_name: 'Bedroom Blinds', current_position: 100, device_class: 'shade' },
  },
  'input_number.bedroom_blinds_low_stop': {
    state: '3',
    attributes: { friendly_name: 'Bedroom Blinds Low Stop', min: 0, max: 50, step: 1, unit_of_measurement: '%' },
  },
  'input_number.bedroom_blinds_open_stop': {
    state: '100',
    attributes: { friendly_name: 'Bedroom Blinds Open Stop', min: 50, max: 100, step: 1, unit_of_measurement: '%' },
  },
  'input_boolean.bedroom_blinds_morning_schedule': {
    state: 'off',
    attributes: { friendly_name: 'Bedroom Blinds Morning Schedule' },
  },
  'input_datetime.bedroom_blinds_open_time': {
    state: '08:00:00',
    attributes: { friendly_name: 'Bedroom Blinds Open Time', has_date: false, has_time: true },
  },
  'input_boolean.bedroom_blinds_evening_schedule': {
    state: 'off',
    attributes: { friendly_name: 'Bedroom Blinds Evening Schedule' },
  },
  'input_datetime.bedroom_blinds_close_time': {
    state: '21:30:00',
    attributes: { friendly_name: 'Bedroom Blinds Close Time', has_date: false, has_time: true },
  },
  'lock.entry_way_encode_plus': { state: 'locked', attributes: { friendly_name: 'Encode Plus' } },
  'sensor.entry_way_encode_plus_battery': { state: '93', attributes: { unit_of_measurement: '%' } },
  'switch.entry_way_encode_plus_1_touch_locking': { state: 'on', attributes: {} },

  'light.lamp_donut_living': { state: 'on', attributes: { friendly_name: 'LAMP_DONUT_LIVING', brightness: 230 } },
  'sensor.lamp_donut_living_power': { state: '1.5', attributes: { unit_of_measurement: 'W' } },
  'sensor.lamp_donut_living_energy': { state: '4.45', attributes: { unit_of_measurement: 'kWh' } },
  'sensor.lamp_donut_living_voltage': { state: '121', attributes: { unit_of_measurement: 'V' } },
  'light.lamp_orb_living': { state: 'on', attributes: { friendly_name: 'LAMP_ORB_LIVING', brightness: 215 } },

  'light.lamp_round_bedroom': { state: 'on', attributes: { friendly_name: 'LAMP_ROUND_BEDROOM', brightness: 200 } },
  'light.lamp_woven': { state: 'off', attributes: { friendly_name: 'LAMP_WOVEN', brightness: 180 } },

  'light.lamp_orb_office': { state: 'on', attributes: { friendly_name: 'LAMP_ORB_OFFICE', brightness: 220 } },
  'light.lamp_mushroom_office': { state: 'off', attributes: { friendly_name: 'LAMP_MUSHROOM_OFFICE', brightness: 210 } },
  'light.lamp_donut_office': { state: 'off', attributes: { friendly_name: 'LAMP_DONUT_OFFICE', brightness: 190 } },

  'light.rlc_833a_floodlight': { state: 'off', attributes: { friendly_name: 'Driveway Floodlight' } },
  'light.rlc_833a_floodlight_2': { state: 'off', attributes: { friendly_name: 'Backyard Floodlight' } },
  'switch.tp_link_smart_plug_0d7a_driveway_string_lights': {
    state: 'on',
    attributes: { friendly_name: 'Driveway String Lights' },
  },
  'switch.tp_link_smart_plug_0d7a_plug_2': {
    state: 'on',
    attributes: { friendly_name: 'Front Facade Star Light' },
  },
  'switch.tp_link_smart_plug_2089_backyard_hanging_lights': {
    state: 'on',
    attributes: { friendly_name: 'Backyard Hanging Lights' },
  },

  'camera.reolink_video_doorbell_poe_fluent': {
    state: 'idle',
    attributes: { friendly_name: 'Reolink Video Doorbell PoE' },
  },
  'binary_sensor.reolink_video_doorbell_poe_visitor': { state: 'off', attributes: {} },
  'binary_sensor.reolink_video_doorbell_poe_person': { state: 'off', attributes: {} },
  'binary_sensor.reolink_video_doorbell_poe_pet': { state: 'off', attributes: {} },
  'binary_sensor.reolink_video_doorbell_poe_motion': { state: 'off', attributes: {} },

  'camera.rlc_833a_fluent': { state: 'idle', attributes: { friendly_name: 'Driveway RLC-833A' } },
  'binary_sensor.rlc_833a_person': { state: 'off', attributes: {} },
  'binary_sensor.rlc_833a_vehicle': { state: 'off', attributes: {} },
  'binary_sensor.rlc_833a_animal': { state: 'off', attributes: {} },
  'binary_sensor.rlc_833a_motion': { state: 'off', attributes: {} },
  'sensor.rlc_833a_day_night_state': { state: 'day', attributes: {} },
  'input_text.driveway_cars_state': {
    state: '{"fl":"miata","fl_dir":"in","fr":"rivian_r2","fr_dir":"in","rb":"none","rb_dir":"in","st":"cx9","st_dir":"left","src":"live","updated":"16:34"}',
    attributes: { friendly_name: 'Driveway Cars State' },
  },
  'counter.driveway_scans_today': {
    state: '3',
    attributes: { friendly_name: 'Driveway Scans Today', maximum: 100 },
  },
  'timer.driveway_ai_cooldown': {
    state: 'idle',
    attributes: { friendly_name: 'Driveway AI Cooldown' },
  },
  'script.scan_driveway_fleet': {
    state: 'off',
    attributes: { friendly_name: 'Scan Driveway Fleet' },
  },

  'sensor.driveway_slider_battery_state_of_charge': {
    state: '45.8',
    attributes: { friendly_name: 'Slider Battery state of charge', unit_of_measurement: '%' },
  },
  'sensor.driveway_slider_battery_state_of_charge_limit': {
    state: '90',
    attributes: { friendly_name: 'Slider Battery state of charge limit', unit_of_measurement: '%' },
  },
  'sensor.driveway_slider_estimated_vehicle_range': {
    state: '148',
    attributes: { friendly_name: 'Slider Estimated vehicle range', unit_of_measurement: 'mi' },
  },
  'binary_sensor.driveway_slider_charging_status': {
    state: 'off',
    attributes: { friendly_name: 'Slider Charging status' },
  },
  'binary_sensor.driveway_slider_charger_connection': {
    state: 'off',
    attributes: { friendly_name: 'Slider Charger connection' },
  },
  'sensor.driveway_slider_charging_rate': {
    state: '0.0',
    attributes: { friendly_name: 'Slider Charging rate', unit_of_measurement: 'mph' },
  },
  'sensor.driveway_slider_charging_time_remaining': {
    state: '0',
    attributes: { friendly_name: 'Slider Charging time remaining', unit_of_measurement: 'min' },
  },
  'sensor.driveway_slider_cabin_temperature': {
    state: '65.3',
    attributes: { friendly_name: 'Slider Cabin temperature', unit_of_measurement: '°F' },
  },
  'binary_sensor.driveway_slider_cabin_climate_preconditioning': {
    state: 'off',
    attributes: { friendly_name: 'Slider Cabin climate preconditioning' },
  },
  'binary_sensor.driveway_slider_locked_state': {
    state: 'on',
    attributes: { friendly_name: 'Slider Locked state', device_class: 'lock' },
  },
  'sensor.driveway_slider_power_state': {
    state: 'sleep',
    attributes: { friendly_name: 'Slider Power state' },
  },
  'device_tracker.driveway_slider': {
    state: 'home',
    attributes: { friendly_name: 'Slider' },
  },

  'camera.rlc_833a_fluent_2': { state: 'idle', attributes: { friendly_name: 'Backyard RLC-833A' } },
  'binary_sensor.rlc_833a_person_2': { state: 'off', attributes: {} },
  'binary_sensor.rlc_833a_animal_2': { state: 'off', attributes: {} },
  'binary_sensor.rlc_833a_motion_2': { state: 'off', attributes: {} },

  'vacuum.roborock_1': {
    state: 'unpaired',
    attributes: { friendly_name: 'Cherie', _unpaired: true },
  },
  'vacuum.roborock_2': {
    state: 'unpaired',
    attributes: { friendly_name: 'Riley', _unpaired: true },
  },

  'media_player.living_room_living_room_tv': {
    state: 'off',
    attributes: { friendly_name: 'Living Room TV', media_title: 'Idle' },
  },
  'media_player.magnifi_mini_ax_1688': { state: 'off', attributes: { friendly_name: 'MagniFi Mini' } },
  'media_player.living_room_4k_2': { state: 'off', attributes: { friendly_name: 'Living Room 4K' } },
  'media_player.home_assistant_voice_0a10a4_media_player': {
    state: 'idle',
    attributes: { friendly_name: 'Home Assistant Voice' },
  },
  'media_player.guest_room_display': { state: 'off', attributes: { friendly_name: 'Guest Room Display' } },
  'media_player.bedroom_speaker': { state: 'idle', attributes: { friendly_name: 'Bedroom Speaker' } },

  'sensor.controller_cube_side': { state: '2', attributes: { friendly_name: 'Controller Cube Side' } },
  'sensor.controller_cube_battery': { state: '100', attributes: { unit_of_measurement: '%' } },
  'sensor.remote_somrig_1_battery': { state: '100', attributes: { unit_of_measurement: '%' } },
  'sensor.remote_somrig_2_battery': { state: '62', attributes: { unit_of_measurement: '%' } },
  'sensor.remote_somrig_3_battery': { state: '61', attributes: { unit_of_measurement: '%' } },
  'sensor.remote_somrig_4_battery': { state: '66', attributes: { unit_of_measurement: '%' } },

  'binary_sensor.zigbee2mqtt_bridge_connection_state': { state: 'on', attributes: {} },
  'sensor.zigbee2mqtt_bridge_version': { state: '2.14.4', attributes: {} },
  'person.sam_gamer': { state: 'home', attributes: { friendly_name: 'Sam' } },
  'sensor.sams_iphone_16_pro_battery_level': { state: '70', attributes: { unit_of_measurement: '%' } },
  'weather.forecast_home': {
    state: 'rainy',
    attributes: {
      temperature: 57,
      wind_speed: 24,
      wind_bearing: 186,
      cloud_coverage: 100,
    },
  },
  'sun.sun': { state: 'above_horizon', attributes: { elevation: 29, azimuth: 173 } },
};
