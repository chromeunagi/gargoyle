import type { RoomZone } from './devices';
import type { HangingLightStrand, LayoutItem } from './defaultLayout';

export type InspoPresetId = 'off' | 'phase1' | 'forever' | 'custom';

export interface InspoToggles {
  /** Stepped +278 sq ft Level 3 (3BR/2BA + Upstairs WashTower) + 283 sq ft Walk-Out Bay-View Roof Deck at Y=16' */
  steppedL3AndRoofDeck: boolean;
  /** Removes Level 2 x=-0.5 Kitchen box wall -> 9' Waterfall Peninsula + 3 Oak Barstools + West Clerestory */
  openPeninsulaKitchen: boolean;
  /** Dry indoor 12-step Garage-to-Foyer Staircase (tucked clear of J-tracks) + Garage NACS EV Charger */
  garageInteriorStair: boolean;
  /** Split-level rear: WFH Dual-Desk Studio in Guest Rm + 8.2' Multi-Slide Kids' Playroom/Den + Built-In Laundry */
  gardenPlayroomAndWfh: boolean;
}

export const INSPO_PRESET_TOGGLES: Record<Exclude<InspoPresetId, 'custom'>, InspoToggles> = {
  off: {
    steppedL3AndRoofDeck: false,
    openPeninsulaKitchen: false,
    garageInteriorStair: false,
    gardenPlayroomAndWfh: false,
  },
  phase1: {
    steppedL3AndRoofDeck: false,
    openPeninsulaKitchen: true,
    garageInteriorStair: true,
    gardenPlayroomAndWfh: false,
  },
  forever: {
    steppedL3AndRoofDeck: true,
    openPeninsulaKitchen: true,
    garageInteriorStair: true,
    gardenPlayroomAndWfh: true,
  },
};

export const L3_DEFAULT_FRONT_Z = -0.2;
export const L3_EXPANDED_FRONT_Z = 11.4;

export function hasAnyInspoToggle(t?: InspoToggles | null): boolean {
  if (!t) return false;
  return Boolean(
    t.steppedL3AndRoofDeck ||
      t.openPeninsulaKitchen ||
      t.garageInteriorStair ||
      t.gardenPlayroomAndWfh
  );
}

export interface FutureLayoutInput {
  rooms: RoomZone[];
  items: LayoutItem[];
  hangingStrands: HangingLightStrand[];
  devicePositions: Record<string, [number, number, number]>;
}

/**
 * Pure, non-destructive architectural transformer:
 * Takes your live saved house snapshot and synthesizes the selected Future / Inspo 3D layout
 * completely in memory (never touches house-layout.json or localStorage).
 */
export function buildFutureLayout(
  base: FutureLayoutInput,
  toggles: InspoToggles
): FutureLayoutInput {
  if (!hasAnyInspoToggle(toggles)) {
    return {
      rooms: structuredClone(base.rooms),
      items: structuredClone(base.items),
      hangingStrands: structuredClone(base.hangingStrands),
      devicePositions: structuredClone(base.devicePositions),
    };
  }

  let rooms = structuredClone(base.rooms);
  let items = structuredClone(base.items);
  let hangingStrands = structuredClone(base.hangingStrands);
  const devicePositions = structuredClone(base.devicePositions);

  // ============================================================================
  // 1. OPEN 9' PENINSULA KITCHEN + WEST DINING CLERESTORY WINDOW (LEVEL 2)
  // ============================================================================
  if (toggles.openPeninsulaKitchen) {
    const removeKitchenBoxIds = new Set([
      'wall_interior-my6ypa4j',
      'wall_interior-my6ypu67',
      'open-l2-kitchen-entry',
      'counter_straight-my7j3ucu',
      'pantry_tall-my7j2sh7',
      'kit-peninsula-stove',
      'kit-stool-1',
      'kit-stool-2',
    ]);
    items = items.filter((it) => !removeKitchenBoxIds.has(it.id));

    // Trim Living/Kitchen front wall to East foyer zone [-11.6 .. -4.8] so Entry Wardrobe stays backed
    // while opening a wide sightline from the Kitchen Peninsula into the Living Room & front Bay window!
    items = items.map((it) => {
      if (it.id === 'wall-l2-kitchen-front') {
        return {
          ...it,
          pos: [-8.2, 0, 8.3],
          size: [6.8, 7.5, 0.38],
        };
      }
      if (it.id === 'kit-fridge') {
        return {
          ...it,
          pos: [-6.2, 0, 6.8],
          rotY: 0,
        };
      }
      if (it.id === 'pantry_tall-my7j3aze') {
        return {
          ...it,
          pos: [-9.5, 0, 6.9],
          size: [3.6, 7.5, 2.1],
          rotY: 0,
        };
      }
      if (it.id === 'divider_cubby-my7j5sdo') {
        return {
          ...it,
          pos: [-6.2, 0, 9.35],
          size: [2.8, 2.1, 1.25],
        };
      }
      // Shift dining table slightly West so barstools + walkthrough have generous 3.8' clearance
      if (it.id === 'dining-table') {
        return { ...it, pos: [7.6, 0, 3.0], size: [4.0, 2.4, 6.2], rotY: 0 };
      }
      if (it.id === 'dining-chair-1') {
        return { ...it, pos: [5.2, 0, 1.4], rotY: 90 };
      }
      if (it.id === 'dining-chair-2') {
        return { ...it, pos: [5.2, 0, 4.6], rotY: 90 };
      }
      if (it.id === 'dining-chair-3') {
        return { ...it, pos: [10.0, 0, 1.4], rotY: -90 };
      }
      if (it.id === 'dining-chair-4') {
        return { ...it, pos: [10.0, 0, 4.6], rotY: -90 };
      }
      return it;
    });

    items.push(
      {
        id: 'inspo-kit-peninsula',
        kind: 'counter_island',
        label: "9' Waterfall Walnut Peninsula",
        roomId: 'kitchen',
        floor: 2,
        pos: [-1.1, 0, 2.3],
        size: [8.4, 2.88, 2.85],
        rotY: 90,
        color: '#f6efe0',
        accentColor: '#b87642',
      },
      {
        id: 'inspo-kit-range-insert',
        kind: 'counter_stove',
        label: 'Induction Range Insert',
        roomId: 'kitchen',
        floor: 2,
        pos: [-1.35, 0.02, 2.3],
        size: [3.4, 2.89, 2.1],
        rotY: 90,
        color: '#f6efe0',
        accentColor: '#2c2520',
      },
      {
        id: 'inspo-kit-stool-1',
        kind: 'barstool',
        label: 'Oak Counter Stool 1',
        roomId: 'dining_room',
        floor: 2,
        pos: [0.95, 0, -0.4],
        size: [1.35, 2.25, 1.35],
        rotY: -90,
        color: '#c98e5b',
        accentColor: '#f5efe2',
      },
      {
        id: 'inspo-kit-stool-2',
        kind: 'barstool',
        label: 'Oak Counter Stool 2',
        roomId: 'dining_room',
        floor: 2,
        pos: [0.95, 0, 2.3],
        size: [1.35, 2.25, 1.35],
        rotY: -90,
        color: '#c98e5b',
        accentColor: '#f5efe2',
      },
      {
        id: 'inspo-kit-stool-3',
        kind: 'barstool',
        label: 'Oak Counter Stool 3',
        roomId: 'dining_room',
        floor: 2,
        pos: [0.95, 0, 5.0],
        size: [1.35, 2.25, 1.35],
        rotY: -90,
        color: '#c98e5b',
        accentColor: '#f5efe2',
      },
      {
        id: 'inspo-win-l2-west-clerestory',
        kind: 'window_transom',
        label: 'West Dining Clerestory Transom',
        roomId: 'dining_room',
        floor: 2,
        pos: [11.8, 5.15, 3.0],
        size: [6.8, 1.65, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      }
    );
  }

  // ============================================================================
  // 2. INTERIOR GARAGE-TO-FOYER STAIRCASE CLEARANCE ADJUSTMENTS (LEVEL 2 FOYER)
  // ============================================================================
  if (toggles.garageInteriorStair) {
    // Stairwell opening on Level 2 occupies X = [-8.05 .. -5.05], Z = [9.8 .. 19.2]
    // Shift entry wardrobe cleanly to [-11.4 .. -8.2] against z = 8.3 wall and nudge Roborock #1 dock
    // so the top landing at z = 8.4..9.8 has a wide, dry indoor arrival right beside the front door!
    items = items
      .filter((it) => it.id !== 'divider_slat-my6ynjan')
      .map((it) => {
        if (it.id === 'wardrobe_tall-my7j57fq') {
          return {
            ...it,
            pos: [-9.85, 0, 9.45],
            size: [3.3, 7.5, 1.9],
          };
        }
        if (it.id === 'robot_dock-my7t1c12') {
          return {
            ...it,
            pos: [-3.6, 0, 9.35],
            rotY: 0,
          };
        }
        return it;
      });
  }

  // ============================================================================
  // 3. GARDEN PLAYROOM / DEN + DOWNSTAIRS WFH STUDIO + BUILT-IN LAUNDRY (LEVEL 2)
  // ============================================================================
  if (toggles.gardenPlayroomAndWfh) {
    const removeRearIds = new Set([
      'guest-daybed',
      'door-l2-dog',
    ]);
    items = items.filter((it) => !removeRearIds.has(it.id));

    items = items.map((it) => {
      // Widen Guest Room rear garden window for Sam's WFH Studio
      if (it.id === 'win-l2-guest-rear') {
        return {
          ...it,
          pos: [-6.6, 2.2, -22.8],
          size: [5.8, 3.5, 0.56],
        };
      }
      // Upgrade Dog Room backyard slider to an 8.2' Multi-Slide Indoor-Outdoor Glass Wall
      if (it.id === 'door-l2-backdeck') {
        return {
          ...it,
          label: "8.2' Multi-Slide Patio Glass Wall",
          pos: [6.8, 0, -22.8],
          size: [8.2, 6.8, 0.55],
        };
      }
      // Tuck Dog Bed in cozy sunny corner by the wide glass slider
      if (it.id === 'dog-bed-pup') {
        return {
          ...it,
          pos: [9.4, 0, -19.8],
        };
      }
      return it;
    });

    items.push(
      // Built-in Walnut Laundry Folding Counter & Shaker Linen Upper Cabinets
      {
        id: 'inspo-l2-laundry-counter',
        kind: 'counter_straight',
        label: 'Walnut Laundry Folding Counter',
        roomId: 'laundry',
        floor: 2,
        pos: [7.9, 2.62, -4.6],
        size: [5.2, 0.22, 2.38],
        rotY: 0,
        color: '#b87642',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-l2-laundry-upper',
        kind: 'cabinet_upper',
        label: 'Built-In Linen & Detergent Cabinets',
        roomId: 'laundry',
        floor: 2,
        pos: [7.9, 4.85, -4.0],
        size: [5.2, 2.3, 1.28],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#b87642',
      },

      // Wide Acoustic Double Glass Pocket Doors into Kids' Playroom / Garden Den (Dog Room)
      {
        id: 'inspo-door-playroom-pocket',
        kind: 'door_sliding',
        label: 'Double Glass Pocket Doors (Playroom Sightline)',
        roomId: 'dog_room',
        floor: 2,
        pos: [5.8, 0, -7.4],
        size: [5.6, 6.8, 0.5],
        rotY: 0,
        color: '#a7d2db',
        accentColor: '#58696e',
      },
      {
        id: 'inspo-playroom-rug',
        kind: 'rug',
        label: 'Woven Kids Playroom Rug',
        roomId: 'dog_room',
        floor: 2,
        pos: [6.8, 0, -15.0],
        size: [7.6, 0.06, 11.2],
        rotY: 0,
        color: '#efe2c8',
      },
      {
        id: 'inspo-playroom-sofa',
        kind: 'sofa_straight',
        label: 'Playroom Sage Lounge Sofa',
        roomId: 'dog_room',
        floor: 2,
        pos: [9.8, 0, -13.6],
        size: [6.2, 2.3, 2.85],
        rotY: -90,
        color: '#8fb096',
      },
      {
        id: 'inspo-playroom-cubby',
        kind: 'divider_cubby',
        label: 'Montessori Toy & Book Cubbies',
        roomId: 'dog_room',
        floor: 2,
        pos: [2.75, 0, -16.8],
        size: [6.0, 2.6, 1.2],
        rotY: 90,
        color: '#c98e5b',
      },

      // Sam's Quiet Downstairs Dual-Desk WFH Studio in Guest Room (East Rear)
      {
        id: 'inspo-wfh-desk-1',
        kind: 'desk',
        label: "Sam's Ultrawide Studio Desk",
        roomId: 'guest_room',
        floor: 2,
        pos: [-10.3, 0, -13.4],
        size: [4.6, 3.45, 2.3],
        rotY: 90,
        color: '#d69e66',
        accentColor: '#1f242b',
      },
      {
        id: 'inspo-wfh-desk-2',
        kind: 'desk',
        label: 'Secondary Laptop Desk',
        roomId: 'guest_room',
        floor: 2,
        pos: [-10.3, 0, -18.2],
        size: [4.4, 2.6, 2.3],
        rotY: 90,
        color: '#d69e66',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-wfh-chair',
        kind: 'office_chair',
        label: 'Studio Ergonomic Chair',
        roomId: 'guest_room',
        floor: 2,
        pos: [-7.95, 0, -15.4],
        size: [1.85, 2.85, 1.85],
        rotY: -90,
        color: '#2d3036',
      },
      {
        id: 'inspo-wfh-daybed',
        kind: 'daybed',
        label: 'Studio Guest Daybed',
        roomId: 'guest_room',
        floor: 2,
        pos: [-3.9, 0, -16.4],
        size: [3.4, 2.15, 6.4],
        rotY: -90,
        color: '#8fb096',
        accentColor: '#b87d4e',
      }
    );

    rooms = rooms.map((r) => {
      if (r.id === 'guest_room') {
        return {
          ...r,
          name: "Sam's WFH Studio & Guest",
          description: 'Quiet closed-door garden studio with dual desks & guest daybed',
        };
      }
      if (r.id === 'dog_room') {
        return {
          ...r,
          name: 'Kids Playroom & Garden Den',
          description: "Glass-pocket family den with 8.2' multi-slide patio opening",
        };
      }
      return r;
    });
  }

  // ============================================================================
  // 4. STEPPED LEVEL 3 ADDITION (+278 SQ FT, 3BR/2BA + WASHTOWER)
  //    + 283 SQ FT WALK-OUT BAY-VIEW ROOF TERRACE AT Y = 16'
  // ============================================================================
  if (toggles.steppedL3AndRoofDeck) {
    // Keep only the rear stair landing balcony door & existing Rear-West Kids' Hall Bath fixtures;
    // rebuild the rest of Level 3 into a true 3-Bedroom, 2-Bath family sleeping floor + Front Bay Roof Deck!
    const keepL3Ids = new Set([
      'door-l3-upper-deck',
      'l3-hall-runner',
      'door-l3-bath',
      'wall-l3-office-bath',
      'l3-bath-vanity',
      'l3-bath-toilet',
      'l3-bath-tub',
      'wall-l3-bedroom-entry',
      'wall-l3-landing-east',
      'door-l3-bedroom',
      'wall-l3-office-hall',
      'wall-l3-stair-front',
      'bed-wardrobe',
    ]);
    items = items.filter((it) => it.floor !== 3 || keepL3Ids.has(it.id));

    items.push(
      // ---- LEVEL 3 INTERIOR ARCHITECTURE & WALLS ----
      // East stairwell wall (shortened to z = -19.5 .. -8.4 for Kid Bedroom #1)
      {
        id: 'inspo-wall-l3-stair-east',
        kind: 'wall_interior',
        label: 'Kid #1 / Stairwell Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-1.9, 0, -13.95],
        size: [11.1, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Partition wall between Kid Bedroom #1 (Rear-East) and Kid Bedroom #2 (Front-East) at z = -8.4
      {
        id: 'inspo-wall-l3-kids-div',
        kind: 'wall_interior',
        label: 'Kid #1 / Kid #2 Party Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.9, 0, -8.4],
        size: [9.6, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      // Continuous West Bath + Primary En-Suite Hall Wall (x = 4.8, z = -22.6 .. -6.8)
      {
        id: 'inspo-wall-l3-baths-east',
        kind: 'wall_interior',
        label: 'Upstairs Baths Hall Wall',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [4.8, 0, -14.7],
        size: [15.8, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Central Walk-Out Gallery Hall East Wall (x = -2.2, z = -8.4 .. +11.4) + Kid #2 Door
      {
        id: 'inspo-wall-l3-gallery-east',
        kind: 'wall_interior',
        label: 'Kid #2 Gallery Hall Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-2.2, 0, 1.5],
        size: [19.8, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-kid2',
        kind: 'door_single',
        label: 'Kid Bedroom #2 Door',
        roomId: 'bedroom',
        floor: 3,
        pos: [-2.2, 0, -5.5],
        size: [2.6, 6.8, 0.5],
        rotY: 90,
        color: '#f2ece1',
      },
      // Central Walk-Out Gallery Hall West Wall (x = +1.0, z = -6.8 .. +11.4)
      {
        id: 'inspo-wall-l3-gallery-west',
        kind: 'wall_interior',
        label: 'Primary Suite Gallery Wall',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [1.0, 0, 2.3],
        size: [18.2, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Primary Suite South Entry Wall (z = -6.8, x = +1.0 .. +4.8) + Primary Suite Door
      {
        id: 'inspo-wall-l3-primary-entry',
        kind: 'wall_interior',
        label: 'Primary Suite Entry Wall',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [2.9, 0, -6.8],
        size: [3.8, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-primary',
        kind: 'door_single',
        label: 'Primary Suite Entry Door',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [2.9, 0, -6.8],
        size: [2.6, 6.8, 0.5],
        rotY: 0,
        color: '#f2ece1',
      },
      // Primary En-Suite Bathroom North Wall (z = -6.8, x = +4.8 .. +11.6) + En-Suite Door
      {
        id: 'inspo-wall-l3-ensuite-north',
        kind: 'wall_interior',
        label: 'Primary En-Suite North Wall',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [8.2, 0, -6.8],
        size: [6.8, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-ensuite',
        kind: 'door_single',
        label: 'Primary En-Suite Bath Door',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [6.3, 0, -6.8],
        size: [2.4, 6.8, 0.5],
        rotY: 0,
        color: '#f2ece1',
      },

      // ---- UPSTAIRS STACKED WASHTOWER CLOSET (HEAD OF STAIRWELL) ----
      {
        id: 'inspo-l3-washtower',
        kind: 'washer_dryer',
        label: 'Upstairs Stacked WashTower',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [-0.2, 0, -9.35],
        size: [2.35, 5.3, 2.2],
        rotY: 0,
        color: '#f5f2eb',
        accentColor: '#3a3f46',
      },

      // ---- EXTERIOR WINDOWS & ROOFTOP TERRACE DOORS ON EXPANDED LEVEL 3 ----
      {
        id: 'inspo-win-l3-kid1-east',
        kind: 'window_double',
        label: 'Kid Bedroom #1 East Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [-11.8, 2.2, -14.0],
        size: [4.6, 3.0, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },
      {
        id: 'inspo-win-l3-kid2-north',
        kind: 'window_double',
        label: 'Kid Bedroom #2 Bay-View Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.9, 2.0, 11.4],
        size: [6.2, 3.1, 0.56],
        rotY: 0,
        color: '#a7d2db',
        accentColor: '#8fa0ad',
      },
      {
        id: 'inspo-win-l3-kid2-east',
        kind: 'window_double',
        label: 'Kid Bedroom #2 East Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [-11.8, 2.2, 2.8],
        size: [4.8, 3.0, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-hall-terrace',
        kind: 'door_glass',
        label: 'Gallery Hall Rooftop Terrace Door',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-0.6, 0, 11.4],
        size: [2.8, 6.8, 0.55],
        rotY: 0,
        flipped: false,
        color: '#a7d2db',
        accentColor: '#faf6ee',
      },
      {
        id: 'inspo-door-l3-primary-terrace',
        kind: 'door_sliding',
        label: 'Primary Suite Bay-Terrace Glass Sliders',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [5.3, 0, 11.4],
        size: [5.8, 6.8, 0.55],
        rotY: 0,
        color: '#a7d2db',
        accentColor: '#3a302a',
      },
      {
        id: 'inspo-win-l3-primary-west',
        kind: 'window_transom',
        label: 'Primary Suite West Clerestory Window',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [11.8, 5.2, 2.4],
        size: [6.4, 1.55, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },

      // ---- KID BEDROOM #1 FURNITURE (REAR-EAST: 9.7' × 11.1' + CLOSET) ----
      {
        id: 'inspo-kid1-bed',
        kind: 'daybed',
        label: 'Kid #1 Twin Oak Bed',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.2, 0, -14.0],
        size: [3.7, 2.2, 6.4],
        rotY: 90,
        color: '#8fb096',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid1-desk',
        kind: 'desk',
        label: 'Kid #1 Study Desk',
        roomId: 'bedroom',
        floor: 3,
        pos: [-5.8, 0, -9.6],
        size: [3.8, 2.55, 1.95],
        rotY: 0,
        color: '#c98e5b',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-kid1-rug',
        kind: 'rug',
        label: 'Kid #1 Sage Play Rug',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.8, 0, -14.2],
        size: [7.2, 0.06, 8.4],
        rotY: 0,
        color: '#e5ecd9',
      },

      // ---- KID BEDROOM #2 FURNITURE (FRONT-EAST: 9.4' × 19.4') ----
      {
        id: 'inspo-kid2-wardrobe',
        kind: 'wardrobe_tall',
        label: 'Kid #2 Built-In Closet',
        roomId: 'bedroom',
        floor: 3,
        pos: [-7.6, 0, -7.2],
        size: [5.4, 7.1, 1.85],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid2-bed',
        kind: 'daybed',
        label: 'Kid #2 Twin Terracotta Bed',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.2, 0, 2.2],
        size: [3.7, 2.2, 6.4],
        rotY: 90,
        color: '#df8259',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid2-desk',
        kind: 'desk',
        label: 'Kid #2 Bay-Window Study Desk',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.9, 0, 9.8],
        size: [4.4, 2.55, 2.05],
        rotY: 180,
        color: '#c98e5b',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-kid2-chair',
        kind: 'chair',
        label: 'Kid #2 Study Chair',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.9, 0, 7.8],
        size: [1.45, 2.5, 1.45],
        rotY: 0,
        color: '#58696e',
      },
      {
        id: 'inspo-kid2-books',
        kind: 'bookshelf_tall',
        label: 'Kid #2 Storybook Shelf',
        roomId: 'bedroom',
        floor: 3,
        pos: [-10.8, 0, -2.5],
        size: [3.6, 6.6, 1.15],
        rotY: 90,
        color: '#c98e5b',
        accentColor: '#df8259',
      },
      {
        id: 'inspo-kid2-rug',
        kind: 'rug',
        label: 'Kid #2 Warm Cream Rug',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.8, 0, 2.6],
        size: [7.2, 0.06, 11.4],
        rotY: 0,
        color: '#f3e6ce',
      },
      {
        id: 'inspo-gallery-runner',
        kind: 'rug',
        label: 'Gallery Hall Runner',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-0.6, 0, 2.2],
        size: [2.0, 0.06, 15.2],
        rotY: 0,
        color: '#eadbc2',
      },

      // ---- PRIMARY EN-SUITE BATHROOM FIXTURES (6.8' × 6.8', BACK-TO-BACK WET STACK) ----
      {
        id: 'inspo-ensuite-tub',
        kind: 'bathtub',
        label: 'En-Suite Walk-In Rain Shower & Soaking Tub',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [8.25, 0, -12.15],
        size: [6.2, 1.9, 2.4],
        rotY: 0,
        color: '#f7fbfc',
      },
      {
        id: 'inspo-ensuite-vanity',
        kind: 'vanity_sink',
        label: 'Primary Walnut Floating Vanity',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [10.6, 0, -9.2],
        size: [3.3, 2.6, 1.75],
        rotY: -90,
        color: '#7c4c2b',
        accentColor: '#ffffff',
      },
      {
        id: 'inspo-ensuite-toilet',
        kind: 'toilet',
        label: 'Primary En-Suite Toilet',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [5.9, 0, -9.5],
        size: [1.5, 2.2, 2.0],
        rotY: 90,
        color: '#ffffff',
      },

      // ---- FRONT-WEST PRIMARY BEDROOM SUITE (10.6' × 18.0') ----
      {
        id: 'bed-queen-main',
        kind: 'bed_queen',
        label: 'Primary Suite Walnut Bed',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [8.2, 0, 2.4],
        size: [5.6, 2.5, 6.4],
        rotY: -90,
        color: '#7c9273',
        accentColor: '#8d5732',
      },
      {
        id: 'inspo-primary-ns-1',
        kind: 'side_table',
        label: 'Primary North Nightstand',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [10.65, 0, 6.0],
        size: [1.55, 1.45, 1.5],
        rotY: -90,
        color: '#7c4c2b',
      },
      {
        id: 'inspo-primary-ns-2',
        kind: 'side_table',
        label: 'Primary South Nightstand',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [10.65, 0, -1.2],
        size: [1.55, 1.45, 1.5],
        rotY: -90,
        color: '#7c4c2b',
      },
      {
        id: 'inspo-primary-wardrobe',
        kind: 'wardrobe_tall',
        label: 'Primary Slatted Oak Wardrobe',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [9.55, 0, -5.7],
        size: [3.7, 6.9, 1.8],
        rotY: 0,
        color: '#d9b583',
        accentColor: '#b58958',
      },
      {
        id: 'inspo-primary-tv',
        kind: 'tv_console',
        label: 'Primary Media & Oak Credenza',
        roomId: 'bedroom',
        floor: 3,
        pos: [1.85, 0, 2.4],
        size: [7.0, 4.6, 1.2],
        rotY: 90,
        color: '#dfc298',
        accentColor: '#1b1f26',
      },
      {
        id: 'inspo-primary-rug',
        kind: 'rug',
        label: 'Primary Suite Wool Rug',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [6.5, 0, 2.4],
        size: [8.4, 0.06, 10.6],
        rotY: 0,
        color: '#f4ead8',
      },

      // ---- 24' × 11.8' WALK-OUT BAY-VIEW ROOFTOP TERRACE (Z = +11.5 .. +23.0) ----
      {
        id: 'inspo-roof-sofa',
        kind: 'outdoor_sofa',
        label: 'Rooftop Pergola Teak Sofa',
        roomId: 'upper_deck',
        floor: 3,
        pos: [9.75, 0, 17.2],
        size: [6.6, 2.5, 3.0],
        rotY: -90,
        color: '#a66d43',
        accentColor: '#f7f3e8',
      },
      {
        id: 'inspo-roof-loveseat',
        kind: 'outdoor_loveseat',
        label: 'Bay-Facing Teak Lounge Chair',
        roomId: 'upper_deck',
        floor: 3,
        pos: [4.2, 0, 19.6],
        size: [4.1, 2.4, 2.9],
        rotY: 135,
        color: '#a66d43',
        accentColor: '#f7f3e8',
      },
      {
        id: 'inspo-roof-firepit',
        kind: 'firepit_solo',
        label: 'Rooftop Smokeless Firepit',
        roomId: 'upper_deck',
        floor: 3,
        pos: [6.2, 0, 16.8],
        size: [2.35, 1.5, 2.35],
        rotY: 0,
        color: '#cfd6dc',
        accentColor: '#ff7b29',
      },
      {
        id: 'inspo-roof-snowpeak',
        kind: 'snowpeak_table',
        label: 'Bay-View Sunset Teak Dining & Bar Table',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-6.6, 0, 19.2],
        size: [5.4, 2.5, 3.4],
        rotY: 180,
        color: '#b87d4e',
        accentColor: '#3a302a',
      },
      {
        id: 'inspo-roof-egg',
        kind: 'egg_chair',
        label: 'Rooftop Rattan Sunset Bowl Chair',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-9.2, 0, 14.5],
        size: [3.2, 3.1, 3.1],
        rotY: 32,
        color: '#8c735b',
        accentColor: '#f7f3e8',
      },
      {
        id: 'inspo-roof-olive-east',
        kind: 'planter_tall',
        label: 'Coastal Olive Tree Planter (East)',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-10.3, 0, 21.5],
        size: [1.85, 4.8, 1.85],
        rotY: 0,
        color: '#8fb096',
        accentColor: '#c67247',
      },
      {
        id: 'inspo-roof-olive-west',
        kind: 'planter_tall',
        label: 'Coastal Olive Tree Planter (West)',
        roomId: 'upper_deck',
        floor: 3,
        pos: [10.3, 0, 21.6],
        size: [1.85, 4.8, 1.85],
        rotY: 0,
        color: '#8fb096',
        accentColor: '#c67247',
      }
    );

    // Overhead warm bistro string lights spanning the Rooftop Terrace pergola!
    hangingStrands = [
      ...hangingStrands,
      {
        id: 'inspo-strand-roof-1',
        label: 'Rooftop Pergola Bistro Strand 1',
        entityId: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
        floor: 3,
        start: [1.7, 7.45, 11.7],
        end: [11.2, 7.45, 18.9],
        sag: 0.65,
        bulbs: 7,
      },
      {
        id: 'inspo-strand-roof-2',
        label: 'Rooftop Pergola Bistro Strand 2',
        entityId: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
        floor: 3,
        start: [11.2, 7.45, 11.7],
        end: [1.7, 7.45, 18.9],
        sag: 0.65,
        bulbs: 7,
      },
    ];

    // Reposition Level 3 smart lamp & shade coordinates so pins and 3D lamps align cleanly with the new rooms
    devicePositions['cover.ble_roller_v2_curtain'] = [-6.9, 3.8, 11.08];
    devicePositions['light.lamp_round_bedroom'] = [10.65, 2.9, 6.0];
    devicePositions['light.lamp_woven'] = [10.65, 2.5, -1.2];
    devicePositions['media_player.bedroom_speaker'] = [10.4, 2.4, 2.4];
    devicePositions['light.lamp_orb_office'] = [-10.4, 3.9, 9.8];
    devicePositions['light.lamp_mushroom_office'] = [-5.8, 3.1, -9.6];
    devicePositions['light.lamp_donut_office'] = [-10.8, 3.3, -14.0];

    rooms = rooms.map((r) => {
      if (r.id === 'bedroom') {
        return {
          ...r,
          name: 'Kids Wing (Bedrooms #1 & #2)',
          bounds: [-11.6, -2.2, -19.5, 11.2],
          center: [-6.9, 3, -4.1],
          description: 'Two dedicated East upstairs kids bedrooms + Bay-view study desk',
        };
      }
      if (r.id === 'sam_s_office') {
        return {
          ...r,
          name: 'Primary Suite + En-Suite Bath',
          bounds: [1.0, 11.6, -13.6, 11.2],
          center: [6.3, 3, 2.2],
          description: 'Front-West Bay-view Primary Suite with walk-out rooftop terrace sliders & en-suite bath',
        };
      }
      if (r.id === 'upper_deck') {
        return {
          ...r,
          name: 'Bay-View Rooftop Terrace + Rear Deck',
          bounds: [-11.8, 11.8, 11.4, 23.2],
          center: [0, 2, 17.3],
          description: "24' × 11.8' walk-out North SF Bay-view roof deck at Y=16' with cedar pergola & firepit",
        };
      }
      return r;
    });
  }

  return {
    rooms,
    items,
    hangingStrands,
    devicePositions,
  };
}
