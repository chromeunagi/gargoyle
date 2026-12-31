import { ROOM_ZONES, type FloorLevel, type RoomZone } from './devices';

export type ItemCategory =
  | 'doors_walls'
  | 'windows'
  | 'counters'
  | 'tall_dividers'
  | 'furniture'
  | 'outdoor'
  | 'hanging_lights';

export type ItemKind =
  // Doors, Entrances & Interior Walls
  | 'door_single'
  | 'door_double'
  | 'door_sliding'
  | 'door_glass'
  | 'opening_arch'
  | 'wall_interior'
  | 'retaining_wall'
  // Windows & Glass
  | 'window_picture'
  | 'window_double'
  | 'window_tall'
  | 'window_small'
  | 'window_transom'
  // Counters & Kitchen/Bath Fixtures
  | 'counter_straight'
  | 'counter_island'
  | 'counter_sink'
  | 'counter_stove'
  | 'cabinet_upper'
  | 'fridge'
  | 'bathtub'
  | 'vanity_sink'
  | 'toilet'
  | 'washer_dryer'
  // Floor-to-Ceiling Furniture & Privacy Dividers
  | 'wardrobe_tall'
  | 'bookshelf_tall'
  | 'pantry_tall'
  | 'divider_slat'
  | 'divider_cubby'
  | 'divider_screen'
  | 'divider_curtain'
  // Room Furniture
  | 'sofa_l'
  | 'sofa_straight'
  | 'armchair'
  | 'coffee_table'
  | 'side_table'
  | 'tv_console'
  | 'dining_table'
  | 'chair'
  | 'barstool'
  | 'bed_queen'
  | 'daybed'
  | 'desk'
  | 'office_chair'
  | 'rug'
  | 'dog_bed'
  | 'planter_tall'
  | 'robot_dock'
  // Backyard, Columns & Outdoor Living
  | 'balcony_pillar'
  | 'patio_bench'
  | 'string_light_post'
  | 'hot_tub'
  | 'firepit_solo'
  | 'outdoor_sofa'
  | 'outdoor_loveseat'
  | 'snowpeak_table'
  | 'egg_chair'
  | 'bbq_grill'
  | 'spiral_staircase';

export interface LayoutItem {
  id: string;
  kind: ItemKind;
  label: string;
  roomId: string;
  floor: FloorLevel;
  /** Center position [x, elevationOffFloor (sill height for windows), z] in feet */
  pos: [number, number, number];
  /** [width (X), height (Y), depth (Z)] in feet (before Y rotation) */
  size: [number, number, number];
  /** Rotation around Y in degrees */
  rotY: number;
  color: string;
  accentColor?: string;
  /** For doors / L-sofas: flips swing/hinge or chaise left/right */
  flipped?: boolean;
  /** For doors: flips swing inward vs outward */
  swingOut?: boolean;
  /** Independent L-Sectional Sofa dimensions (in feet) */
  seatDepth?: number;
  chaiseWidth?: number;
  rightChaiseLength?: number;
  /** For sloped retaining walls: height at +X end (size[1] is height at -X end) */
  endHeight?: number;
  /** For robot vacuum docks: which robot slot (e.g. 'vacuum.roborock_1') lives on this dock */
  vacuumSlot?: string;
  /** For robot docks: the robot's Roborock map position (mm) while sitting on this dock */
  vacMapAnchor?: [number, number];
  /** True when the anchor was guessed from the first position seen (auto-corrects next time it docks) */
  vacMapAnchorProvisional?: boolean;
  /** For robot docks: rotation (deg) aligning the Roborock map with the 3D floor plan */
  vacMapRotDeg?: number;
  /** For robot docks: mirror the Roborock map's X axis */
  vacMapMirror?: boolean;
}

export interface HangingLightStrand {
  id: string;
  label: string;
  /** Home Assistant switch/light entity_id (or 'always_on') */
  entityId: string;
  floor: FloorLevel;
  /** Point A [x, localY, z] relative to floor base */
  start: [number, number, number];
  /** Point B [x, localY, z] relative to floor base */
  end: [number, number, number];
  /** Parabolic sag / vertical drop at center of strand (in feet) */
  sag: number;
  /** Number of glowing bulbs along strand */
  bulbs: number;
}

export interface CatalogTemplate {
  kind: ItemKind;
  label: string;
  category: ItemCategory;
  defaultSize: [number, number, number];
  defaultY?: number;
  color: string;
  accentColor?: string;
  seatDepth?: number;
  chaiseWidth?: number;
  endHeight?: number;
}

export const STORYBOOK_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Cream Wall', hex: '#fff7ea' },
  { name: 'Cabinet Ivory', hex: '#f6efe0' },
  { name: 'Warm Oak', hex: '#c98e5b' },
  { name: 'Walnut Wood', hex: '#a66d43' },
  { name: 'Terracotta', hex: '#df8259' },
  { name: 'Sage Leaf', hex: '#8fb096' },
  { name: 'Sky Glass', hex: '#a7d2db' },
  { name: 'Coastal Slate', hex: '#58696e' },
  { name: 'Porcelain', hex: '#ffffff' },
  { name: 'Espresso Ink', hex: '#3a302a' },
  { name: 'Woven Sand', hex: '#eadbc2' },
];

export const CATALOG_TEMPLATES: CatalogTemplate[] = [
  // ---- 1. Doors, Entrances & Walls ----
  {
    kind: 'door_single',
    label: 'Single Door',
    category: 'doors_walls',
    defaultSize: [3.0, 6.8, 0.55],
    color: '#c67247',
    accentColor: '#f6efe0',
  },
  {
    kind: 'door_double',
    label: 'Double French Door',
    category: 'doors_walls',
    defaultSize: [5.4, 6.8, 0.55],
    color: '#c67247',
    accentColor: '#a7d2db',
  },
  {
    kind: 'door_sliding',
    label: 'Sliding / Pocket Door',
    category: 'doors_walls',
    defaultSize: [5.6, 6.8, 0.5],
    color: '#a7d2db',
    accentColor: '#58696e',
  },
  {
    kind: 'door_glass',
    label: 'Closed Glass Patio Door',
    category: 'doors_walls',
    defaultSize: [3.0, 6.8, 0.55],
    color: '#a7d2db',
    accentColor: '#faf6ee',
  },
  {
    kind: 'opening_arch',
    label: 'Open Entrance / Arch',
    category: 'doors_walls',
    defaultSize: [4.2, 6.9, 0.6],
    color: '#e6cfb0',
  },
  {
    kind: 'wall_interior',
    label: 'Interior Wall',
    category: 'doors_walls',
    defaultSize: [6.0, 7.5, 0.4],
    color: '#fff7ea',
  },
  {
    kind: 'retaining_wall',
    label: 'Retaining Wall (Flat or Sloped)',
    category: 'doors_walls',
    defaultSize: [10.5, 4.6, 0.55],
    endHeight: 2.2,
    color: '#f5f7f9',
  },

  // ---- 2. Windows & Skylights ----
  {
    kind: 'window_picture',
    label: 'Wide 3-Panel Window',
    category: 'windows',
    defaultSize: [8.0, 3.6, 0.58],
    defaultY: 2.0,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },
  {
    kind: 'window_double',
    label: 'Double Sliding Window',
    category: 'windows',
    defaultSize: [5.4, 3.2, 0.56],
    defaultY: 2.3,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },
  {
    kind: 'window_tall',
    label: 'Floor-to-Ceiling Glass',
    category: 'windows',
    defaultSize: [4.5, 6.6, 0.56],
    defaultY: 0.4,
    color: '#a7d2db',
    accentColor: '#3a302a',
  },
  {
    kind: 'window_small',
    label: 'Bath / Side Window',
    category: 'windows',
    defaultSize: [2.6, 2.4, 0.56],
    defaultY: 3.6,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },
  {
    kind: 'window_transom',
    label: 'High Clerestory Transom',
    category: 'windows',
    defaultSize: [5.2, 1.5, 0.56],
    defaultY: 5.4,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },

  // ---- 3. Counters & Kitchen / Bath ----
  {
    kind: 'counter_straight',
    label: 'Base Counter',
    category: 'counters',
    defaultSize: [6.0, 2.8, 2.2],
    color: '#f6efe0',
    accentColor: '#d29562',
  },
  {
    kind: 'counter_island',
    label: 'Island / Peninsula',
    category: 'counters',
    defaultSize: [6.5, 2.8, 2.8],
    color: '#f6efe0',
    accentColor: '#c98e5b',
  },
  {
    kind: 'counter_sink',
    label: 'Sink Counter',
    category: 'counters',
    defaultSize: [4.5, 2.8, 2.2],
    color: '#f6efe0',
    accentColor: '#d29562',
  },
  {
    kind: 'counter_stove',
    label: 'Stove Range Counter',
    category: 'counters',
    defaultSize: [3.2, 2.8, 2.3],
    color: '#f6efe0',
    accentColor: '#3a302a',
  },
  {
    kind: 'cabinet_upper',
    label: 'Upper Wall Cabinet',
    category: 'counters',
    defaultSize: [5.0, 2.6, 1.3],
    defaultY: 4.8,
    color: '#f6efe0',
  },
  {
    kind: 'fridge',
    label: 'Refrigerator',
    category: 'counters',
    defaultSize: [2.6, 6.0, 2.6],
    color: '#e5e1d8',
  },
  {
    kind: 'vanity_sink',
    label: 'Bath Vanity & Sink',
    category: 'counters',
    defaultSize: [3.2, 2.6, 1.8],
    color: '#e6d2b5',
    accentColor: '#ffffff',
  },
  {
    kind: 'bathtub',
    label: 'Bathtub / Shower',
    category: 'counters',
    defaultSize: [5.0, 1.8, 2.6],
    color: '#ffffff',
  },
  {
    kind: 'toilet',
    label: 'Toilet',
    category: 'counters',
    defaultSize: [1.5, 2.2, 2.1],
    color: '#ffffff',
  },
  {
    kind: 'washer_dryer',
    label: 'Washer / Dryer Unit',
    category: 'counters',
    defaultSize: [2.3, 2.7, 2.3],
    color: '#f8f5ee',
  },

  // ---- 4. Floor-to-Ceiling Furniture & Privacy Dividers ----
  {
    kind: 'wardrobe_tall',
    label: 'Floor-to-Ceiling Wardrobe',
    category: 'tall_dividers',
    defaultSize: [5.5, 7.5, 2.0],
    color: '#f6efe0',
    accentColor: '#c98e5b',
  },
  {
    kind: 'bookshelf_tall',
    label: 'Floor-to-Ceiling Bookcase',
    category: 'tall_dividers',
    defaultSize: [4.8, 7.5, 1.3],
    color: '#b87d4e',
    accentColor: '#df8259',
  },
  {
    kind: 'pantry_tall',
    label: 'Floor-to-Ceiling Pantry',
    category: 'tall_dividers',
    defaultSize: [3.2, 7.5, 2.2],
    color: '#f6efe0',
    accentColor: '#a66d43',
  },
  {
    kind: 'divider_slat',
    label: 'Wood-Slat Privacy Divider',
    category: 'tall_dividers',
    defaultSize: [5.0, 7.5, 0.35],
    color: '#c48352',
  },
  {
    kind: 'divider_cubby',
    label: 'Open Cubby Room Divider',
    category: 'tall_dividers',
    defaultSize: [4.8, 6.2, 1.3],
    color: '#c98e5b',
  },
  {
    kind: 'divider_screen',
    label: 'Half-Wall / Privacy Screen',
    category: 'tall_dividers',
    defaultSize: [5.0, 4.2, 0.35],
    color: '#fff7ea',
    accentColor: '#c98e5b',
  },
  {
    kind: 'divider_curtain',
    label: 'Privacy Curtain Divider',
    category: 'tall_dividers',
    defaultSize: [5.5, 7.4, 0.28],
    color: '#eadbc2',
  },

  // ---- 5. Furniture & Decor ----
  {
    kind: 'sofa_l',
    label: 'Sectional Couch (Multi-Part)',
    category: 'furniture',
    defaultSize: [7.5, 2.4, 5.2],
    seatDepth: 2.9,
    chaiseWidth: 2.6,
    color: '#df8259',
  },
  {
    kind: 'sofa_straight',
    label: '3-Seat Sofa',
    category: 'furniture',
    defaultSize: [6.6, 2.4, 3.0],
    color: '#8fb096',
  },
  {
    kind: 'armchair',
    label: 'Lounge Chair',
    category: 'furniture',
    defaultSize: [2.8, 2.4, 2.8],
    color: '#df8259',
  },
  {
    kind: 'coffee_table',
    label: 'Coffee Table',
    category: 'furniture',
    defaultSize: [3.6, 1.2, 2.1],
    color: '#c98e5b',
  },
  {
    kind: 'side_table',
    label: 'Side / Nightstand',
    category: 'furniture',
    defaultSize: [1.7, 1.6, 1.7],
    color: '#b87d4e',
  },
  {
    kind: 'tv_console',
    label: 'TV & Media Credenza',
    category: 'furniture',
    defaultSize: [6.0, 3.8, 1.6],
    color: '#b87d4e',
    accentColor: '#3a302a',
  },
  {
    kind: 'dining_table',
    label: 'Dining Table',
    category: 'furniture',
    defaultSize: [4.2, 2.4, 6.2],
    color: '#c48352',
  },
  {
    kind: 'chair',
    label: 'Dining / Side Chair',
    category: 'furniture',
    defaultSize: [1.5, 2.6, 1.5],
    color: '#df8259',
  },
  {
    kind: 'barstool',
    label: 'Counter Barstool',
    category: 'furniture',
    defaultSize: [1.3, 2.2, 1.3],
    color: '#c98e5b',
  },
  {
    kind: 'bed_queen',
    label: 'Queen Bed',
    category: 'furniture',
    defaultSize: [5.4, 2.6, 6.4],
    color: '#df8259',
    accentColor: '#c98e5b',
  },
  {
    kind: 'daybed',
    label: 'Daybed / Twin',
    category: 'furniture',
    defaultSize: [3.8, 2.2, 6.6],
    color: '#8fb096',
  },
  {
    kind: 'desk',
    label: 'Office Desk + Monitor',
    category: 'furniture',
    defaultSize: [5.8, 3.6, 2.5],
    color: '#c48352',
    accentColor: '#3a302a',
  },
  {
    kind: 'office_chair',
    label: 'Rolling Office Chair',
    category: 'furniture',
    defaultSize: [1.9, 2.9, 1.9],
    color: '#58696e',
  },
  {
    kind: 'rug',
    label: 'Area Rug',
    category: 'furniture',
    defaultSize: [10.0, 0.08, 7.5],
    color: '#f3e6ce',
  },
  {
    kind: 'dog_bed',
    label: 'Dog Bed & Sleeping Pup',
    category: 'furniture',
    defaultSize: [3.2, 1.1, 3.2],
    color: '#d9653b',
  },
  {
    kind: 'robot_dock',
    label: 'Roborock Dock + Robot Vacuum',
    category: 'furniture',
    defaultSize: [1.2, 1.5, 1.7],
    color: '#2c3036',
    accentColor: '#f2f4f6',
  },
  {
    kind: 'planter_tall',
    label: 'Indoor Tree Planter',
    category: 'furniture',
    defaultSize: [1.8, 4.6, 1.8],
    color: '#8fb096',
    accentColor: '#c67247',
  },

  // ---- 6. Backyard, Balcony Columns & Outdoor Patio ----
  {
    kind: 'balcony_pillar',
    label: 'Balcony Cedar Pillar & Plinth',
    category: 'outdoor',
    defaultSize: [1.9, 8.0, 1.9],
    color: '#8b5d3e',
    accentColor: '#a96e46',
  },
  {
    kind: 'patio_bench',
    label: 'Built-In Cedar Patio Bench',
    category: 'outdoor',
    defaultSize: [5.2, 1.55, 1.65],
    color: '#a96e46',
    accentColor: '#8b5d3e',
  },
  {
    kind: 'retaining_wall',
    label: 'Stair / Yard Retaining Wall',
    category: 'outdoor',
    defaultSize: [10.5, 4.6, 0.55],
    endHeight: 2.2,
    color: '#f5f7f9',
  },
  {
    kind: 'string_light_post',
    label: 'Cedar Bistro Light Post',
    category: 'outdoor',
    defaultSize: [0.3, 7.8, 0.3],
    color: '#7a593e',
  },
  {
    kind: 'hot_tub',
    label: 'Cedar Hot Tub & Spa Cover',
    category: 'outdoor',
    defaultSize: [6.8, 3.1, 6.8],
    color: '#9e6840',
    accentColor: '#c96b43',
  },
  {
    kind: 'firepit_solo',
    label: 'Solo Stove Smokeless Firepit',
    category: 'outdoor',
    defaultSize: [2.3, 1.5, 2.3],
    color: '#cfd6dc',
    accentColor: '#ff7b29',
  },
  {
    kind: 'outdoor_sofa',
    label: 'Teak Patio Sofa (Cream Cushions)',
    category: 'outdoor',
    defaultSize: [7.0, 2.5, 3.1],
    color: '#a66d43',
    accentColor: '#f7f3e8',
  },
  {
    kind: 'outdoor_loveseat',
    label: 'Angled Teak Patio Lounge Chair',
    category: 'outdoor',
    defaultSize: [4.2, 2.4, 3.0],
    color: '#a66d43',
    accentColor: '#f7f3e8',
  },
  {
    kind: 'snowpeak_table',
    label: 'Snow Peak Teak Table & Bench',
    category: 'outdoor',
    defaultSize: [5.2, 2.5, 3.4],
    color: '#b87d4e',
    accentColor: '#3a302a',
  },
  {
    kind: 'egg_chair',
    label: 'Woven Rattan Bowl Chair',
    category: 'outdoor',
    defaultSize: [3.3, 3.1, 3.1],
    color: '#8c735b',
    accentColor: '#f7f3e8',
  },
  {
    kind: 'bbq_grill',
    label: 'Weber BBQ Grill',
    category: 'outdoor',
    defaultSize: [4.2, 3.6, 2.2],
    color: '#2c3036',
    accentColor: '#cfd6dc',
  },
  {
    kind: 'spiral_staircase',
    label: 'Metal Spiral Staircase',
    category: 'outdoor',
    defaultSize: [4.3, 8.0, 4.3],
    color: '#e6ecf0',
    accentColor: '#353b42',
  },
];

export const INITIAL_ROOMS: RoomZone[] = [
  ...ROOM_ZONES,
  {
    id: 'downstairs_bath',
    name: 'Downstairs Bathroom',
    floor: 2,
    center: [-7.6, 3, -6.3],
    bounds: [-11.6, -3.6, -9.5, -3.2],
    description: 'Level 2 full bathroom behind Kitchen',
  },
  {
    id: 'laundry',
    name: 'Laundry & Hall',
    floor: 2,
    center: [7.8, 3, -5.2],
    bounds: [3.6, 11.6, -7.3, -3.2],
    description: 'Level 2 laundry alcove behind Dining Room',
  },
];

export const DEFAULT_EXTERIOR_WINDOWS: LayoutItem[] = [
  {
    id: 'win-l2-living-front',
    kind: 'window_picture',
    label: 'Living Room Picture Window',
    roomId: 'living_room',
    floor: 2,
    pos: [0.0, 1.8, 22.8],
    size: [7.8, 3.8, 0.58],
    rotY: 0,
    color: '#a7d2db',
    accentColor: '#8fa0ad',
  },
  {
    id: 'win-l2-guest-rear',
    kind: 'window_double',
    label: 'Guest Room Patio Window',
    roomId: 'guest_room',
    floor: 2,
    pos: [-4.6, 2.4, -22.8],
    size: [4.6, 3.3, 0.56],
    rotY: 0,
    color: '#a7d2db',
    accentColor: '#8fa0ad',
  },
  {
    id: 'win-l2-kitchen-side',
    kind: 'window_small',
    label: 'Kitchen East Window',
    roomId: 'kitchen',
    floor: 2,
    pos: [-11.8, 3.2, -0.5],
    size: [3.2, 2.6, 0.56],
    rotY: 90,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },
  {
    id: 'win-l3-bedroom-north',
    kind: 'window_double',
    label: 'Bedroom Front View Window',
    roomId: 'bedroom',
    floor: 3,
    pos: [-6.6, 2.0, -0.2],
    size: [7.2, 3.0, 0.56],
    rotY: 0,
    color: '#a7d2db',
    accentColor: '#fff7ea',
  },
  {
    id: 'win-l3-office-north',
    kind: 'window_double',
    label: "Sam's Office Front Window",
    roomId: 'sam_s_office',
    floor: 3,
    pos: [5.2, 2.0, -0.2],
    size: [8.4, 3.2, 0.56],
    rotY: 0,
    color: '#a7d2db',
    accentColor: '#8fa0ad',
  },
];

/** Editable white concrete retaining walls under the front entryway staircase (Level 1) */
export const DEFAULT_RETAINING_WALLS: LayoutItem[] = [
  {
    id: 'entry-retaining-lower',
    kind: 'retaining_wall',
    label: 'Entry Stair Lower Retaining Wall',
    roomId: 'driveway',
    floor: 1,
    pos: [-9.85, 0, 41.2],
    size: [11.6, 4.65, 0.58],
    endHeight: 1.25,
    rotY: -90,
    color: '#f5f7f9',
  },
  {
    id: 'entry-retaining-upper',
    kind: 'retaining_wall',
    label: 'Entry Stair Upper Retaining Wall',
    roomId: 'driveway',
    floor: 1,
    pos: [-9.55, 0, 29.8],
    size: [11.4, 7.85, 0.58],
    endHeight: 4.65,
    rotY: -90,
    color: '#f5f7f9',
  },
];

/** Editable cedar pillars, bench & bistro posts dropping down from the backyard balcony (Level 2) */
export const DEFAULT_BALCONY_PILLARS: LayoutItem[] = [
  {
    id: 'yard-pillar-west',
    kind: 'balcony_pillar',
    label: 'West Balcony Cedar Pillar',
    roomId: 'backyard',
    floor: 2,
    pos: [11.2, 0, -28.8],
    size: [2.1, 8.0, 2.1],
    rotY: 0,
    color: '#7f5539',
    accentColor: '#966341',
  },
  {
    id: 'yard-pillar-mid',
    kind: 'balcony_pillar',
    label: 'Center-East Balcony Pillar',
    roomId: 'backyard',
    floor: 2,
    pos: [-3.8, 0, -28.8],
    size: [1.9, 8.0, 1.9],
    rotY: 0,
    color: '#8b5d3e',
    accentColor: '#966341',
  },
  {
    id: 'yard-pillar-east',
    kind: 'balcony_pillar',
    label: 'Spiral-Stair Balcony Pillar',
    roomId: 'backyard',
    floor: 2,
    pos: [-8.6, 0, -28.8],
    size: [1.9, 8.0, 1.9],
    rotY: 0,
    color: '#8b5d3e',
    accentColor: '#966341',
  },
  {
    id: 'yard-pillar-bench',
    kind: 'patio_bench',
    label: 'Built-In Cedar Balcony Bench',
    roomId: 'backyard',
    floor: 2,
    pos: [-6.2, 0, -28.8],
    size: [5.0, 1.52, 1.65],
    rotY: 0,
    color: '#a96e46',
    accentColor: '#8b5d3e',
  },
  {
    id: 'yard-bistro-post-1',
    kind: 'string_light_post',
    label: 'Rear Fence Bistro Post (West)',
    roomId: 'backyard',
    floor: 2,
    pos: [13.8, 0, -47.8],
    size: [0.28, 7.8, 0.28],
    rotY: 0,
    color: '#7a593e',
  },
  {
    id: 'yard-bistro-post-2',
    kind: 'string_light_post',
    label: 'Rear Fence Bistro Post (Center)',
    roomId: 'backyard',
    floor: 2,
    pos: [-4.6, 0, -47.8],
    size: [0.28, 7.8, 0.28],
    rotY: 0,
    color: '#7a593e',
  },
  {
    id: 'yard-bistro-post-3',
    kind: 'string_light_post',
    label: 'Rear Fence Bistro Post (East)',
    roomId: 'backyard',
    floor: 2,
    pos: [-13.8, 0, -47.8],
    size: [0.28, 7.8, 0.28],
    rotY: 0,
    color: '#7a593e',
  },
];

/** Default point-to-point hanging string light strands with adjustable parabolic sag */
export const DEFAULT_HANGING_STRANDS: HangingLightStrand[] = [
  {
    id: 'strand-yard-1',
    label: 'Backyard Bistro Strand 1',
    entityId: 'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
    floor: 2,
    start: [-8.6, 7.5, -28.8],
    end: [-4.6, 7.5, -47.7],
    sag: 1.25,
    bulbs: 9,
  },
  {
    id: 'strand-yard-2',
    label: 'Backyard Bistro Strand 2 (Long Diagonal)',
    entityId: 'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
    floor: 2,
    start: [11.2, 7.5, -28.8],
    end: [-13.8, 7.5, -47.7],
    sag: 1.5,
    bulbs: 11,
  },
  {
    id: 'strand-yard-3',
    label: 'Backyard Bistro Strand 3',
    entityId: 'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
    floor: 2,
    start: [-3.8, 7.5, -28.8],
    end: [13.8, 7.5, -47.7],
    sag: 1.35,
    bulbs: 10,
  },
];

/** Editable & rotatable rear metal spiral staircase connecting Backyard (L2) to Upper Deck (L3) */
export const DEFAULT_SPIRAL_STAIRCASE: LayoutItem = {
  id: 'yard-spiral-staircase',
  kind: 'spiral_staircase',
  label: 'Rear Metal Spiral Staircase',
  roomId: 'backyard',
  floor: 2,
  pos: [-10.2, 0, -25.8],
  size: [4.3, 8.0, 4.3],
  rotY: 0,
  color: '#e6ecf0',
  accentColor: '#353b42',
};

/** Default backyard & under-balcony lounge furniture seeded from Sam's backyard photos */
export const DEFAULT_BACKYARD_ITEMS: LayoutItem[] = [
  {
    id: 'yard-hottub',
    kind: 'hot_tub',
    label: 'Cedar Hot Tub & Spa Cover',
    roomId: 'backyard',
    floor: 2,
    pos: [-11.3, 0, -36.2],
    size: [6.8, 3.1, 6.8],
    rotY: 0,
    color: '#9e6840',
    accentColor: '#c96b43',
  },
  {
    id: 'yard-patio-sofa',
    kind: 'outdoor_sofa',
    label: 'Under-Balcony Teak Sofa',
    roomId: 'backyard',
    floor: 2,
    pos: [0.4, 0, -24.7],
    size: [7.0, 2.5, 3.1],
    rotY: 180,
    color: '#a66d43',
    accentColor: '#f7f3e8',
  },
  {
    id: 'yard-solo-firepit',
    kind: 'firepit_solo',
    label: 'Solo Stove Firepit',
    roomId: 'backyard',
    floor: 2,
    pos: [0.6, 0, -27.7],
    size: [2.3, 1.5, 2.3],
    rotY: 0,
    color: '#cfd6dc',
    accentColor: '#ff7b29',
  },
  {
    id: 'yard-teak-loveseat',
    kind: 'outdoor_loveseat',
    label: 'Angled Teak Patio Loveseat',
    roomId: 'backyard',
    floor: 2,
    pos: [4.7, 0, -27.5],
    size: [4.3, 2.4, 3.0],
    rotY: -65,
    color: '#a66d43',
    accentColor: '#f7f3e8',
  },
  {
    id: 'yard-teak-chair-east',
    kind: 'outdoor_loveseat',
    label: 'Under-Balcony Teak Lounge Seat',
    roomId: 'backyard',
    floor: 2,
    pos: [-3.2, 0, -25.6],
    size: [3.1, 2.4, 2.9],
    rotY: 155,
    color: '#a66d43',
    accentColor: '#f7f3e8',
  },
  {
    id: 'yard-weber-grill',
    kind: 'bbq_grill',
    label: 'Weber BBQ Grill',
    roomId: 'backyard',
    floor: 2,
    pos: [13.2, 0, -32.2],
    size: [4.2, 3.6, 2.2],
    rotY: -90,
    color: '#2c3036',
    accentColor: '#cfd6dc',
  },
  {
    id: 'yard-snowpeak-table',
    kind: 'snowpeak_table',
    label: 'Snow Peak Teak Table & Bench',
    roomId: 'backyard',
    floor: 2,
    pos: [10.6, 0, -42.6],
    size: [5.2, 2.5, 3.4],
    rotY: 0,
    color: '#b87d4e',
    accentColor: '#3a302a',
  },
  {
    id: 'yard-rattan-bowl',
    kind: 'egg_chair',
    label: 'Woven Rattan Bowl Chair',
    roomId: 'backyard',
    floor: 2,
    pos: [6.2, 0, -44.6],
    size: [3.3, 3.1, 3.1],
    rotY: 25,
    color: '#8c735b',
    accentColor: '#f7f3e8',
  },
];

/** Default interior walls, windows, doors, counters & furniture seeded from Sheet A2 blueprints */
export const INITIAL_LAYOUT_ITEMS: LayoutItem[] = [
  ...DEFAULT_EXTERIOR_WINDOWS,
  ...DEFAULT_RETAINING_WALLS,
  ...DEFAULT_BALCONY_PILLARS,
  ...DEFAULT_BACKYARD_ITEMS,
  DEFAULT_SPIRAL_STAIRCASE,

  // ================= LEVEL 2 DOORS, ENTRANCES & INTERIOR WALLS =================
  {
    id: 'door-front-entry',
    kind: 'door_single',
    label: 'Front Entry Door',
    roomId: 'entry_way',
    floor: 2,
    pos: [-9.6, 0, 22.8],
    size: [3.0, 6.8, 0.55],
    rotY: 0,
    color: '#b86339',
  },
  {
    id: 'door-kitchen-side',
    kind: 'door_single',
    label: 'Kitchen Side Door',
    roomId: 'kitchen',
    floor: 2,
    pos: [-11.8, 0, 4.2],
    size: [2.8, 6.8, 0.55],
    rotY: 90,
    color: '#c67247',
  },
  {
    id: 'wall-l2-kitchen-front',
    kind: 'wall_interior',
    label: 'Living / Kitchen Wall',
    roomId: 'kitchen',
    floor: 2,
    pos: [-6.1, 0, 8.3],
    size: [11.0, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'open-l2-kitchen-entry',
    kind: 'opening_arch',
    label: 'Kitchen Walkthrough',
    roomId: 'kitchen',
    floor: 2,
    pos: [-4.0, 0, 8.3],
    size: [3.4, 6.9, 0.6],
    rotY: 0,
    color: '#e6cfb0',
  },
  {
    id: 'wall-l2-mid-core',
    kind: 'wall_interior',
    label: 'Hallway Partition Wall',
    roomId: 'dining_room',
    floor: 2,
    pos: [0, 0, -3.1],
    size: [23.4, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'open-l2-hall-steps',
    kind: 'opening_arch',
    label: 'Dining to Hall Entrance',
    roomId: 'dining_room',
    floor: 2,
    pos: [1.8, 0, -3.1],
    size: [4.2, 6.9, 0.6],
    rotY: 0,
    color: '#e6cfb0',
  },
  {
    id: 'wall-l2-guest-front',
    kind: 'wall_interior',
    label: 'Guest Room Front Wall',
    roomId: 'guest_room',
    floor: 2,
    pos: [-6.8, 0, -9.6],
    size: [9.8, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'wall-l2-dog-front',
    kind: 'wall_interior',
    label: 'Dog Room Front Wall',
    roomId: 'dog_room',
    floor: 2,
    pos: [6.8, 0, -7.4],
    size: [9.8, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'door-l2-bath',
    kind: 'door_single',
    label: 'Downstairs Bath Door',
    roomId: 'downstairs_bath',
    floor: 2,
    pos: [-4.6, 0, -6.2],
    size: [2.6, 6.8, 0.5],
    rotY: 90,
    color: '#e6cfb0',
  },
  {
    id: 'wall-l2-bath-side',
    kind: 'wall_interior',
    label: 'Bath Hall Wall',
    roomId: 'downstairs_bath',
    floor: 2,
    pos: [-4.6, 0, -6.3],
    size: [6.4, 7.5, 0.38],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'door-l2-guest',
    kind: 'door_single',
    label: 'Rear-Left Room Door',
    roomId: 'guest_room',
    floor: 2,
    pos: [-4.3, 0, -9.6],
    size: [2.8, 6.8, 0.5],
    rotY: 0,
    flipped: true,
    swingOut: true,
    color: '#c98e5b',
  },
  {
    id: 'door-l2-dog',
    kind: 'door_single',
    label: 'Dog Room Door',
    roomId: 'dog_room',
    floor: 2,
    pos: [4.1, 0, -7.4],
    size: [2.8, 6.8, 0.5],
    rotY: 0,
    flipped: false,
    swingOut: true,
    color: '#c98e5b',
  },
  {
    id: 'door-l2-backdeck',
    kind: 'door_sliding',
    label: 'Lower Deck Glass Door',
    roomId: 'dog_room',
    floor: 2,
    pos: [6.6, 0, -22.8],
    size: [5.4, 6.8, 0.55],
    rotY: 0,
    color: '#a7d2db',
  },
  {
    id: 'wall-l2-stair-l',
    kind: 'wall_interior',
    label: 'Stairwell East Wall',
    roomId: 'guest_room',
    floor: 2,
    pos: [-1.9, 0, -16.1],
    size: [13.0, 7.5, 0.36],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'wall-l2-stair-r',
    kind: 'wall_interior',
    label: 'Stairwell West Wall',
    roomId: 'dog_room',
    floor: 2,
    pos: [1.9, 0, -15.0],
    size: [15.2, 7.5, 0.36],
    rotY: 90,
    color: '#fff7ea',
  },

  // ================= LEVEL 2 LIVING, KITCHEN, DINING & REAR PROPS =================
  {
    id: 'living-rug',
    kind: 'rug',
    label: 'Living Area Rug',
    roomId: 'living_room',
    floor: 2,
    pos: [0.8, 0, 15.5],
    size: [12.0, 0.08, 8.4],
    rotY: 0,
    color: '#f3e6ce',
  },
  {
    id: 'living-sofa',
    kind: 'sofa_l',
    label: 'Living Sectional Couch',
    roomId: 'living_room',
    floor: 2,
    pos: [-1.2, 0, 15.4],
    size: [7.4, 2.4, 5.0],
    seatDepth: 2.8,
    chaiseWidth: 2.6,
    rightChaiseLength: 0,
    rotY: 0,
    color: '#df8259',
  },
  {
    id: 'living-coffee',
    kind: 'coffee_table',
    label: 'Oak Coffee Table',
    roomId: 'living_room',
    floor: 2,
    pos: [1.5, 0, 15.0],
    size: [3.4, 1.2, 2.0],
    rotY: 0,
    color: '#c98e5b',
  },
  {
    id: 'living-sidetable',
    kind: 'side_table',
    label: 'Donut Lamp Side Table',
    roomId: 'living_room',
    floor: 2,
    pos: [-5.8, 0, 15.8],
    size: [1.7, 1.5, 1.7],
    rotY: 0,
    color: '#c98e5b',
  },
  {
    id: 'living-tv',
    kind: 'tv_console',
    label: 'LG OLED TV & Console',
    roomId: 'living_room',
    floor: 2,
    pos: [10.3, 0, 14.5],
    size: [6.2, 3.8, 1.6],
    rotY: -90,
    color: '#b87d4e',
    accentColor: '#3a302a',
  },

  // Kitchen U-Counters
  {
    id: 'kit-counter-west',
    kind: 'counter_straight',
    label: 'East Wall Counter',
    roomId: 'kitchen',
    floor: 2,
    pos: [-10.2, 0, 1.5],
    size: [8.4, 2.8, 2.2],
    rotY: 90,
    color: '#f6efe0',
    accentColor: '#d29562',
  },
  {
    id: 'kit-counter-sink',
    kind: 'counter_sink',
    label: 'Rear Sink Counter',
    roomId: 'kitchen',
    floor: 2,
    pos: [-6.0, 0, -1.8],
    size: [6.4, 2.8, 2.2],
    rotY: 0,
    color: '#f6efe0',
    accentColor: '#d29562',
  },
  {
    id: 'kit-peninsula-stove',
    kind: 'counter_stove',
    label: 'Stove Peninsula',
    roomId: 'kitchen',
    floor: 2,
    pos: [-1.5, 0, 2.4],
    size: [7.6, 2.8, 2.3],
    rotY: 90,
    color: '#f6efe0',
    accentColor: '#3a302a',
  },
  {
    id: 'kit-fridge',
    kind: 'fridge',
    label: 'Kitchen Fridge',
    roomId: 'kitchen',
    floor: 2,
    pos: [-10.1, 0, 6.6],
    size: [2.5, 5.8, 2.5],
    rotY: 90,
    color: '#e5e1d8',
  },
  {
    id: 'kit-stool-1',
    kind: 'barstool',
    label: 'Peninsula Barstool 1',
    roomId: 'dining_room',
    floor: 2,
    pos: [0.3, 0, 1.2],
    size: [1.3, 2.2, 1.3],
    rotY: 0,
    color: '#c98e5b',
  },
  {
    id: 'kit-stool-2',
    kind: 'barstool',
    label: 'Peninsula Barstool 2',
    roomId: 'dining_room',
    floor: 2,
    pos: [0.3, 0, 3.8],
    size: [1.3, 2.2, 1.3],
    rotY: 0,
    color: '#c98e5b',
  },

  // Dining Room
  {
    id: 'dining-table',
    kind: 'dining_table',
    label: 'Walnut Dining Table',
    roomId: 'dining_room',
    floor: 2,
    pos: [6.0, 0, 2.8],
    size: [4.0, 2.4, 6.0],
    rotY: 0,
    color: '#c48352',
  },
  {
    id: 'dining-chair-1',
    kind: 'chair',
    label: 'Dining Chair 1',
    roomId: 'dining_room',
    floor: 2,
    pos: [3.6, 0, 1.3],
    size: [1.4, 2.5, 1.4],
    rotY: 90,
    color: '#df8259',
  },
  {
    id: 'dining-chair-2',
    kind: 'chair',
    label: 'Dining Chair 2',
    roomId: 'dining_room',
    floor: 2,
    pos: [3.6, 0, 4.3],
    size: [1.4, 2.5, 1.4],
    rotY: 90,
    color: '#df8259',
  },
  {
    id: 'dining-chair-3',
    kind: 'chair',
    label: 'Dining Chair 3',
    roomId: 'dining_room',
    floor: 2,
    pos: [8.4, 0, 1.3],
    size: [1.4, 2.5, 1.4],
    rotY: -90,
    color: '#df8259',
  },
  {
    id: 'dining-chair-4',
    kind: 'chair',
    label: 'Dining Chair 4',
    roomId: 'dining_room',
    floor: 2,
    pos: [8.4, 0, 4.3],
    size: [1.4, 2.5, 1.4],
    rotY: -90,
    color: '#df8259',
  },

  // Bath, Laundry, Guest & Dog Room
  {
    id: 'l2-bath-tub',
    kind: 'bathtub',
    label: 'Downstairs Tub',
    roomId: 'downstairs_bath',
    floor: 2,
    pos: [-9.8, 0, -6.3],
    size: [5.0, 1.8, 2.5],
    rotY: 90,
    color: '#ffffff',
  },
  {
    id: 'l2-washer',
    kind: 'washer_dryer',
    label: 'Washer',
    roomId: 'laundry',
    floor: 2,
    pos: [6.6, 0, -4.6],
    size: [2.2, 2.6, 2.2],
    rotY: 0,
    color: '#f8f5ee',
  },
  {
    id: 'l2-dryer',
    kind: 'washer_dryer',
    label: 'Dryer',
    roomId: 'laundry',
    floor: 2,
    pos: [9.2, 0, -4.6],
    size: [2.2, 2.6, 2.2],
    rotY: 0,
    color: '#f8f5ee',
  },
  {
    id: 'guest-daybed',
    kind: 'daybed',
    label: 'Guest Daybed',
    roomId: 'guest_room',
    floor: 2,
    pos: [-8.8, 0, -16.2],
    size: [3.8, 2.1, 6.8],
    rotY: 0,
    color: '#8fb096',
  },
  {
    id: 'dog-bed-pup',
    kind: 'dog_bed',
    label: 'Dog Bed & Pup',
    roomId: 'dog_room',
    floor: 2,
    pos: [7.2, 0, -17.2],
    size: [3.2, 1.1, 3.2],
    rotY: 0,
    color: '#d9653b',
  },

  // ================= LEVEL 3 DOORS, WALLS & UPSTAIRS ROOMS =================
  {
    id: 'wall-l3-bedroom',
    kind: 'wall_interior',
    label: 'Bedroom / Office Party Wall',
    roomId: 'bedroom',
    floor: 3,
    pos: [-1.9, 0, -9.95],
    size: [19.1, 7.5, 0.38],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'wall-l3-bedroom-entry',
    kind: 'wall_interior',
    label: 'Bedroom Landing Entry Wall',
    roomId: 'bedroom',
    floor: 3,
    pos: [-3.35, 0, -19.5],
    size: [2.9, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'wall-l3-landing-east',
    kind: 'wall_interior',
    label: 'Landing East Return Wall',
    roomId: 'bedroom',
    floor: 3,
    pos: [-4.8, 0, -21.05],
    size: [3.1, 7.5, 0.38],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'door-l3-bedroom',
    kind: 'door_single',
    label: 'Bedroom Door',
    roomId: 'bedroom',
    floor: 3,
    pos: [-3.35, 0, -19.5],
    size: [2.5, 6.8, 0.5],
    rotY: 0,
    flipped: true,
    swingOut: false,
    color: '#f2ece1',
  },
  {
    id: 'wall-l3-office-entry',
    kind: 'wall_interior',
    label: "Sam's Office Entry Wall",
    roomId: 'sam_s_office',
    floor: 3,
    pos: [3.35, 0, -19.5],
    size: [2.9, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'door-l3-office',
    kind: 'door_single',
    label: "Sam's Office Door",
    roomId: 'sam_s_office',
    floor: 3,
    pos: [3.35, 0, -19.5],
    size: [2.5, 6.8, 0.5],
    rotY: 0,
    flipped: false,
    swingOut: false,
    color: '#f2ece1',
  },
  {
    id: 'wall-l3-office-hall',
    kind: 'wall_interior',
    label: 'Office Hall / Stairwell Wall',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [1.9, 0, -15.05],
    size: [8.9, 7.5, 0.38],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'wall-l3-stair-front',
    kind: 'wall_interior',
    label: 'Stairwell Alcove Wall',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [0.0, 0, -10.6],
    size: [3.8, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'wall-l3-bath-hall',
    kind: 'wall_interior',
    label: 'Upstairs Bath & Closet Hall Wall',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [4.8, 0, -17.0],
    size: [11.2, 7.5, 0.38],
    rotY: 90,
    color: '#fff7ea',
  },
  {
    id: 'door-l3-bath',
    kind: 'door_single',
    label: 'Upstairs Bath Door',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [4.8, 0, -21.1],
    size: [2.5, 6.8, 0.5],
    rotY: 90,
    flipped: true,
    swingOut: false,
    color: '#f2ece1',
  },
  {
    id: 'wall-l3-office-bath',
    kind: 'wall_interior',
    label: 'Bath / Mirrored Closet Divider Wall',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [8.25, 0, -13.6],
    size: [6.9, 7.5, 0.38],
    rotY: 0,
    color: '#fff7ea',
  },
  {
    id: 'door-l3-upper-deck',
    kind: 'door_glass',
    label: 'Balcony Glass Door',
    roomId: 'upper_deck',
    floor: 3,
    pos: [0.15, 0, -22.8],
    size: [3.0, 6.8, 0.55],
    rotY: 0,
    flipped: true,
    swingOut: true,
    color: '#a7d2db',
    accentColor: '#faf6ee',
  },
  {
    id: 'l3-hall-runner',
    kind: 'rug',
    label: 'Top Landing Runner Rug',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [2.3, 0, -21.1],
    size: [4.2, 0.06, 1.7],
    rotY: 0,
    color: '#f3efe4',
    accentColor: '#7c866b',
  },

  // Bedroom Furniture (Decluttered Twin: Walnut Platform Bed, Dual Nightstands, TV + Open Oak Shelves, Corner Lamp Table, Slatted Oak Divider Wardrobe, Walnut Dresser & Rear Sliding Closet)
  {
    id: 'bed-queen-main',
    kind: 'bed_queen',
    label: 'Bedroom Queen Bed',
    roomId: 'bedroom',
    floor: 3,
    pos: [-8.3, 0, -7.8],
    size: [5.6, 2.5, 6.4],
    rotY: 90,
    color: '#7c9273',
    accentColor: '#8d5732',
  },
  {
    id: 'bed-nightstand',
    kind: 'side_table',
    label: 'Window Nightstand',
    roomId: 'bedroom',
    floor: 3,
    pos: [-10.75, 0, -3.4],
    size: [1.65, 1.45, 1.5],
    rotY: 90,
    color: '#7c4c2b',
  },
  {
    id: 'bed-nightstand-south',
    kind: 'side_table',
    label: 'Closet-Side Nightstand',
    roomId: 'bedroom',
    floor: 3,
    pos: [-10.75, 0, -11.9],
    size: [1.6, 1.45, 1.5],
    rotY: 90,
    color: '#7c4c2b',
  },
  {
    id: 'bed-tv-shelves',
    kind: 'tv_console',
    label: 'Bedroom TV & Oak Shelves',
    roomId: 'bedroom',
    floor: 3,
    pos: [-2.58, 0, -7.5],
    size: [8.4, 4.7, 1.25],
    rotY: -90,
    color: '#dfc298',
    accentColor: '#1b1f26',
  },
  {
    id: 'bed-lamp-table',
    kind: 'side_table',
    label: 'Corner Lamp Table',
    roomId: 'bedroom',
    floor: 3,
    pos: [-2.95, 0, -1.45],
    size: [1.55, 1.9, 1.55],
    rotY: 0,
    color: '#4a3222',
  },
  {
    id: 'bed-slatted-wardrobe',
    kind: 'wardrobe_tall',
    label: 'Slatted Oak Wardrobe',
    roomId: 'bedroom',
    floor: 3,
    pos: [-8.15, 0, -15.3],
    size: [6.8, 6.8, 1.9],
    rotY: 0,
    color: '#d9b583',
    accentColor: '#b58958',
  },
  {
    id: 'bed-dresser',
    kind: 'side_table',
    label: 'Bedroom Walnut Dresser',
    roomId: 'bedroom',
    floor: 3,
    pos: [-10.65, 0, -19.2],
    size: [3.6, 2.8, 1.7],
    rotY: 90,
    color: '#9c5a2d',
  },
  {
    id: 'bed-wardrobe',
    kind: 'wardrobe_tall',
    label: 'Rear Sliding Closet',
    roomId: 'bedroom',
    floor: 3,
    pos: [-8.3, 0, -21.95],
    size: [6.2, 7.2, 1.2],
    rotY: 0,
    color: '#f5f2eb',
    accentColor: '#c98e5b',
  },

  // Sam's Office Furniture (Mirrored Closet, Dual Desks, Chair, Alcove Lamp Table & Leather Sectional)
  {
    id: 'office-mirror-wardrobe',
    kind: 'wardrobe_tall',
    label: 'Mirrored Closet Wardrobe',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [8.2, 0, -12.4],
    size: [6.5, 7.5, 2.0],
    rotY: 0,
    color: '#f5f4ef',
    accentColor: '#cfe4ef',
  },
  {
    id: 'office-alcove-table',
    kind: 'side_table',
    label: 'Alcove Lamp Table',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [-0.05, 0, -9.65],
    size: [3.1, 2.1, 1.35],
    rotY: 0,
    color: '#f5f2eb',
  },
  {
    id: 'office-sofa-l',
    kind: 'sofa_l',
    label: 'Leather Sectional Sofa',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [0.8, 0, -4.9],
    size: [7.2, 2.45, 5.0],
    rotY: -90,
    flipped: false,
    seatDepth: 2.75,
    chaiseWidth: 2.55,
    rightChaiseLength: 0,
    color: '#b8763e',
    accentColor: '#9c5f2d',
  },
  {
    id: 'office-desk',
    kind: 'desk',
    label: 'Ultrawide Monitor Desk',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [10.35, 0, -8.3],
    size: [4.7, 3.45, 2.35],
    rotY: -90,
    color: '#d69e66',
    accentColor: '#1f242b',
  },
  {
    id: 'office-desk-2',
    kind: 'desk',
    label: 'Laptop Workstation Desk',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [10.35, 0, -3.4],
    size: [4.6, 2.6, 2.35],
    rotY: -90,
    color: '#d69e66',
    accentColor: '#c9d1d9',
  },
  {
    id: 'office-chair',
    kind: 'office_chair',
    label: 'Office Chair',
    roomId: 'sam_s_office',
    floor: 3,
    pos: [7.9, 0, -5.2],
    size: [1.85, 2.85, 1.85],
    rotY: 90,
    color: '#2d3036',
  },

  // Upstairs Bathroom (Vanity + Toilet + Shower/Tub along West wall)
  {
    id: 'l3-bath-vanity',
    kind: 'vanity_sink',
    label: 'Upstairs Dark Wood Vanity',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [10.65, 0, -21.1],
    size: [2.7, 2.6, 1.7],
    rotY: -90,
    color: '#4a2518',
    accentColor: '#ebe5dc',
  },
  {
    id: 'l3-bath-toilet',
    kind: 'toilet',
    label: 'Upstairs Toilet',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [10.55, 0, -18.2],
    size: [1.5, 2.2, 2.0],
    rotY: -90,
    color: '#ffffff',
  },
  {
    id: 'l3-bath-tub',
    kind: 'bathtub',
    label: 'Upstairs Shower / Tub',
    roomId: 'upstairs_bath',
    floor: 3,
    pos: [8.25, 0, -15.1],
    size: [6.3, 1.9, 2.5],
    rotY: 0,
    color: '#f7fbfc',
  },
];
