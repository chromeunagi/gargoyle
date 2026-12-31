import type { RoomZone } from './devices';
import type { HangingLightStrand, LayoutItem } from './defaultLayout';

export type InspoPresetId = 'off' | 'phase1' | 'forever' | 'custom';

export interface InspoToggles {
  /**
   * Stepped +293 sq ft Level 3 (1,943 sq ft total = 0.72 FAR max!):
   * - Front-West Master Suite + Private Master-Only En-Suite Full Bath (back-to-back wet stack)
   * - Front-East Sam's Bay-View Sky Office (panoramic view over roof deck + dual desks)
   * - 2 East Kids' Bedrooms sharing the existing Rear-West Kids' Hall Bath
   * - Central Gallery Hall walking out to a 24' × 11.2' (269 sq ft) Y=16' SF Bay-View Roof Terrace
   */
  steppedL3AndRoofDeck: boolean;
  /**
   * Level-4 Top-of-3rd-Story Sky Deck (Y = 24.15', 0 FAR, < 30' sloped hillside height cap!):
   * - 628 sq ft Bison-pedestal paver deck w/ 2.7' East/West neighbor-privacy gravel & planter setback
   * - Motorized bioclimatic louvered cedar/bronze sun pergola (Y = 31.7') + West solar-mesh ZipScreen
   * - 36" consolidated cedar & soapstone wet-bar / beverage fridge over SW wet stack
   * - Extended 2-story rear-East spiral staircase (Y = 16' -> 24.15') + cantilevered arrival bridge
   */
  skyDeckOnL3: boolean;
  /** Removes Level 2 x=-0.5 Kitchen box wall -> 9' Waterfall Peninsula + 3 Oak Barstools + West Clerestory */
  openPeninsulaKitchen: boolean;
  /** Dry indoor 13-step Laundry/Mudroom-to-Garage Staircase (West wall into rear-right of garage) + NACS EV Charger */
  garageInteriorStair: boolean;
  /** Split-level rear: Glass-Pocket Kids' Playroom/Den (8.2' patio glass) + Dedicated Grandparents/Guest Suite */
  gardenPlayroomAndWfh: boolean;
}

export const INSPO_PRESET_TOGGLES: Record<Exclude<InspoPresetId, 'custom'>, InspoToggles> = {
  off: {
    steppedL3AndRoofDeck: false,
    skyDeckOnL3: false,
    openPeninsulaKitchen: false,
    garageInteriorStair: false,
    gardenPlayroomAndWfh: false,
  },
  phase1: {
    steppedL3AndRoofDeck: false,
    skyDeckOnL3: false,
    openPeninsulaKitchen: true,
    garageInteriorStair: true,
    gardenPlayroomAndWfh: false,
  },
  forever: {
    steppedL3AndRoofDeck: true,
    skyDeckOnL3: true,
    openPeninsulaKitchen: true,
    garageInteriorStair: true,
    gardenPlayroomAndWfh: true,
  },
};

export const L3_DEFAULT_FRONT_Z = -0.2;
export const L3_EXPANDED_FRONT_Z = 12.0;

export function hasAnyInspoToggle(t?: InspoToggles | null): boolean {
  if (!t) return false;
  return Boolean(
    t.steppedL3AndRoofDeck ||
      t.skyDeckOnL3 ||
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
 * Pure, non-destructive architectural transformer (v2):
 * Synthesizes the selected Future / Inspo 3D layout in memory without ever touching house-layout.json.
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

  // When Laundry-to-Garage Staircase is active, the enclosed stairwell headroom chase occupies
  // the back-West corner of the Dining Room: X = [+8.45 .. +11.6], Z = [-3.1 .. +3.65].
  // Without a redundant peninsula/barstools, the 6-person family Dining Table sits right in the heart of the Open Kitchen-Dining Great Room!
  const hasLaundryStair = toggles.garageInteriorStair;
  const diningTableX = toggles.openPeninsulaKitchen
    ? hasLaundryStair
      ? 2.4
      : 3.8
    : hasLaundryStair
    ? 4.2
    : 7.5;
  const diningTableZ = toggles.openPeninsulaKitchen ? 3.5 : hasLaundryStair ? 3.8 : 3.0;

  // ============================================================================
  // 1. OPEN CHEF'S PERIMETER KITCHEN + 6-SEAT DINING TABLE (NO REDUNDANT PENINSULA!)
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

    // Keep East entry foyer drop-zone wall [-11.6 .. -2.8] intact (preserving full front coat wardrobe & Roborock dock!)
    // while opening the entire perimeter L-Kitchen cleanly to the 6-seat Dining Table!
    items = items.map((it) => {
      if (it.id === 'wall-l2-kitchen-front') {
        return {
          ...it,
          pos: [-7.2, 0, 8.3],
          size: [8.8, 7.5, 0.38],
        };
      }
      if (it.id === 'kit-counter-west') {
        return {
          ...it,
          pos: [-10.5, 0, -0.35],
          size: [5.1, 2.85, 2.2],
          rotY: 90,
        };
      }
      if (it.id === 'kit-counter-sink') {
        return {
          ...it,
          label: "8.4' Walnut & Cream Chef's Sink Counter",
          pos: [-5.1, 0, -1.9],
          size: [8.4, 2.85, 2.25],
          rotY: 0,
        };
      }
      if (it.id === 'kit-fridge') {
        return {
          ...it,
          pos: [-6.1, 0, 6.95],
          size: [2.8, 6.1, 2.25],
          rotY: 180,
        };
      }
      if (it.id === 'pantry_tall-my7j3aze') {
        return {
          ...it,
          pos: [-9.5, 0, 7.0],
          size: [3.6, 7.5, 2.1],
          rotY: 180,
        };
      }
      if (it.id === 'divider_cubby-my7j5sdo') {
        return {
          ...it,
          pos: [-3.2, 0, 9.4],
          size: [3.0, 2.2, 1.25],
        };
      }
      return it;
    });

    items.push(
      {
        id: 'inspo-kit-range-insert',
        kind: 'counter_stove',
        label: '36" Pro Induction Range (East Perimeter)',
        roomId: 'kitchen',
        floor: 2,
        pos: [-10.45, 0.02, -0.35],
        size: [3.1, 2.89, 2.22],
        rotY: 90,
        color: '#f6efe0',
        accentColor: '#2c2520',
      },
      {
        id: 'inspo-kit-coffee-bar',
        kind: 'counter_straight',
        label: 'Espresso & Appliance Counter',
        roomId: 'kitchen',
        floor: 2,
        pos: [-3.7, 0, 7.05],
        size: [1.9, 2.85, 2.05],
        rotY: 180,
        color: '#f6efe0',
        accentColor: '#b87642',
      },
      {
        id: 'inspo-kit-upper-south',
        kind: 'cabinet_upper',
        label: 'Kitchen Upper Dish Cabinets',
        roomId: 'kitchen',
        floor: 2,
        pos: [-3.3, 4.9, -2.35],
        size: [4.6, 2.2, 1.25],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#b87642',
      },
      {
        id: 'inspo-dining-chair-5',
        kind: 'chair',
        label: 'Dining Head Chair (South)',
        roomId: 'dining_room',
        floor: 2,
        pos: [diningTableX, 0, diningTableZ - 3.85],
        size: [1.4, 2.5, 1.4],
        rotY: 0,
        color: '#c98e5b',
      },
      {
        id: 'inspo-dining-chair-6',
        kind: 'chair',
        label: 'Dining Head Chair (North)',
        roomId: 'dining_room',
        floor: 2,
        pos: [diningTableX, 0, diningTableZ + 3.85],
        size: [1.4, 2.5, 1.4],
        rotY: 180,
        color: '#c98e5b',
      },
      {
        id: 'inspo-win-l2-west-clerestory',
        kind: 'window_transom',
        label: 'West Dining Clerestory Transom',
        roomId: 'dining_room',
        floor: 2,
        pos: [11.8, 5.2, hasLaundryStair ? 6.2 : 3.0],
        size: [hasLaundryStair ? 4.8 : 6.8, 1.6, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      }
    );
  }

  // Position 6-Seat Family Dining Table & Chairs cleanly in the heart of the Open Kitchen / Dining Room
  if (toggles.openPeninsulaKitchen || toggles.garageInteriorStair) {
    const tableLen = toggles.openPeninsulaKitchen ? 6.6 : 5.8;
    const chairSpreadZ = toggles.openPeninsulaKitchen ? 1.7 : 1.5;
    items = items.map((it) => {
      if (it.id === 'dining-table') {
        return { ...it, pos: [diningTableX, 0, diningTableZ], size: [3.8, 2.45, tableLen], rotY: 0 };
      }
      if (it.id === 'dining-chair-1') {
        return { ...it, pos: [diningTableX - 2.25, 0, diningTableZ - chairSpreadZ], rotY: 90 };
      }
      if (it.id === 'dining-chair-2') {
        return { ...it, pos: [diningTableX - 2.25, 0, diningTableZ + chairSpreadZ], rotY: 90 };
      }
      if (it.id === 'dining-chair-3') {
        return { ...it, pos: [diningTableX + 2.25, 0, diningTableZ - chairSpreadZ], rotY: -90 };
      }
      if (it.id === 'dining-chair-4') {
        return { ...it, pos: [diningTableX + 2.25, 0, diningTableZ + chairSpreadZ], rotY: -90 };
      }
      return it;
    });
  }

  // ============================================================================
  // 2. LAUNDRY / MUDROOM-TO-GARAGE INTERIOR STAIRCASE (REAR-WEST CORNER)
  // ============================================================================
  if (toggles.garageInteriorStair) {
    // Replace side-by-side washer/dryer across X=6.6..9.2 with a Stacked WashTower + Mudroom Cabinet at X=3.8..8.2,
    // freeing X = [+8.5 .. +11.6] inside the Laundry Room for a straight 13-step descent into the back-right of the Garage!
    // Front Entry Foyer (wood-slat divider & full coat wardrobe) stays 100% untouched!
    items = items
      .filter((it) => it.id !== 'l2-washer' && it.id !== 'l2-dryer')
      .map((it) => {
        // Carve the right end of wall-l2-mid-core (z = -3.1) so X = [+8.45 .. +11.6] opens cleanly for the stairwell shaft
        if (it.id === 'wall-l2-mid-core') {
          return {
            ...it,
            pos: [-1.6, 0, -3.1],
            size: [20.2, 7.5, 0.38],
          };
        }
        // Relocate the tall Dining bookcase onto the stairwell bulkhead's North/West face (or beside hall steps)
        if (it.id === 'bookshelf_tall-my6yry0q') {
          return {
            ...it,
            pos: [6.0, 0, -2.35],
            size: [4.2, 7.5, 1.2],
            rotY: 0,
          };
        }
        return it;
      });

    items.push(
      // Stacked WashTower + Mudroom Utility Counter & Upper Cabinet in Laundry Room (X = +3.8 .. +8.2)
      {
        id: 'inspo-l2-mudroom-washtower',
        kind: 'washer_dryer',
        label: 'Mudroom Stacked WashTower',
        roomId: 'laundry',
        floor: 2,
        pos: [4.9, 0, -4.5],
        size: [2.3, 5.25, 2.2],
        rotY: 0,
        color: '#f5f2eb',
        accentColor: '#3a3f46',
      },
      {
        id: 'inspo-l2-mudroom-cabinet',
        kind: 'counter_sink',
        label: 'Mudroom Utility Sink & Drop Counter',
        roomId: 'laundry',
        floor: 2,
        pos: [7.15, 0, -4.5],
        size: [2.1, 2.8, 2.15],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#b87642',
      },
      {
        id: 'inspo-l2-mudroom-upper',
        kind: 'cabinet_upper',
        label: 'Mudroom Upper Linen Cabinet',
        roomId: 'laundry',
        floor: 2,
        pos: [7.15, 3.85, -4.0],
        size: [2.1, 1.8, 1.25],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#b87642',
      },
      // Enclosed Dining-Corner Stairwell Chase Walls (X = +8.45, Z = -3.1 .. +3.65; and Z = +3.65, X = +8.45 .. +11.6)
      {
        id: 'inspo-wall-stair-chase-west',
        kind: 'wall_interior',
        label: 'Garage Stairwell Chase Wall',
        roomId: 'dining_room',
        floor: 2,
        pos: [8.45, 0, 0.28],
        size: [6.8, 7.5, 0.36],
        rotY: 90,
        color: '#fff7ea',
      },
      {
        id: 'inspo-wall-stair-chase-north',
        kind: 'wall_interior',
        label: 'Garage Stairwell North Header Wall',
        roomId: 'dining_room',
        floor: 2,
        pos: [10.05, 0, 3.65],
        size: [3.25, 7.5, 0.36],
        rotY: 0,
        color: '#fff7ea',
      }
    );

    rooms = rooms.map((r) =>
      r.id === 'laundry'
        ? {
            ...r,
            name: 'Laundry, Mudroom & Garage Stair',
            description: 'Stacked WashTower, mudroom sink & direct indoor oak staircase down to Garage',
          }
        : r
    );
  }

  // ============================================================================
  // 3. GARDEN PLAYROOM / DEN + GRANDPARENTS GUEST SUITE (LEVEL 2 SPLIT-LEVEL)
  // ============================================================================
  if (toggles.gardenPlayroomAndWfh) {
    items = items.filter((it) => it.id !== 'door-l2-dog');

    items = items.map((it) => {
      // Widen Guest Room rear garden window for bright Grandparents / Guest Suite
      if (it.id === 'win-l2-guest-rear') {
        return {
          ...it,
          pos: [-6.6, 2.2, -22.8],
          size: [5.8, 3.5, 0.56],
        };
      }
      if (it.id === 'guest-daybed') {
        return {
          ...it,
          label: 'Guest Suite Queen/Daybed',
          pos: [-8.6, 0, -16.2],
          size: [3.9, 2.2, 6.6],
          rotY: 90,
          color: '#8fb096',
          accentColor: '#c98e5b',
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
      if (it.id === 'dog-bed-pup') {
        return {
          ...it,
          pos: [9.4, 0, -19.8],
        };
      }
      return it;
    });

    // If Laundry Stair isn't active, still upgrade the side-by-side laundry with a walnut folding counter & upper cabinets
    if (!toggles.garageInteriorStair) {
      items.push(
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
          pos: [7.9, 3.85, -4.0],
          size: [5.2, 1.8, 1.28],
          rotY: 0,
          color: '#f6efe0',
          accentColor: '#b87642',
        }
      );
    }

    items.push(
      // Guest Suite Wardrobe & Nightstand (Rear-East)
      {
        id: 'inspo-guest-wardrobe',
        kind: 'wardrobe_tall',
        label: 'Guest Suite Wardrobe',
        roomId: 'guest_room',
        floor: 2,
        pos: [-9.2, 0, -10.7],
        size: [4.2, 5.6, 1.75],
        rotY: 0,
        color: '#f6efe0',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-guest-rug',
        kind: 'rug',
        label: 'Guest Suite Wool Rug',
        roomId: 'guest_room',
        floor: 2,
        pos: [-6.8, 0, -16.4],
        size: [7.4, 0.06, 9.2],
        rotY: 0,
        color: '#f3e6ce',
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
      }
    );

    rooms = rooms.map((r) => {
      if (r.id === 'guest_room') {
        return {
          ...r,
          name: 'Guest & Grandparents Suite',
          description: 'Quiet split-level guest bedroom right beside Downstairs Full Bath',
        };
      }
      if (r.id === 'dog_room') {
        return {
          ...r,
          name: 'Kids Playroom & Garden Den',
          description: "Glass-pocket family den with 8.2' multi-slide backyard patio opening",
        };
      }
      return r;
    });
  }

  // ============================================================================
  // 4. STEPPED LEVEL 3 ADDITION (+293 SQ FT -> 1,943 SQ FT = 0.72 FAR MAX!)
  //    - FRONT-WEST MASTER SUITE + PRIVATE MASTER-ONLY EN-SUITE BATHROOM
  //    - FRONT-EAST SAM'S UPSTAIRS BAY-VIEW SKY OFFICE (DUAL DESKS + BAY WINDOW)
  //    - 2 EAST KIDS' BEDROOMS + EXISTING KIDS' HALL BATH
  //    - 24' × 11.2' (269 SQ FT) WALK-OUT BAY-VIEW ROOFTOP TERRACE AT Y = 16'
  // ============================================================================
  if (toggles.steppedL3AndRoofDeck) {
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
      // ---- LEVEL 3 INTERIOR WALLS & DOORS ----
      // East stairwell wall along Kid Bedroom #1 (z = -19.5 .. -8.8)
      {
        id: 'inspo-wall-l3-stair-east',
        kind: 'wall_interior',
        label: 'Kid #1 / Stairwell Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-1.9, 0, -14.15],
        size: [10.7, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Partition between Kid Bedroom #1 (Rear-East) and Kid Bedroom #2 (Mid-East) at z = -8.8
      {
        id: 'inspo-wall-l3-kid1-kid2',
        kind: 'wall_interior',
        label: 'Kid #1 / Kid #2 Party Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.9, 0, -8.8],
        size: [9.6, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      // Partition between Kid Bedroom #2 (Mid-East) and Sam's Bay-View Sky Office (Front-East) at z = +1.5
      {
        id: 'inspo-wall-l3-kid2-office',
        kind: 'wall_interior',
        label: "Kid #2 / Sam's Sky Office Wall",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-6.9, 0, 1.5],
        size: [9.6, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      // Continuous West Wall sealing off Kids' Hall Bath (z = -22.6..-13.6) + Clara's Expanded Spa Master En-Suite (z = -13.6..-4.2)
      {
        id: 'inspo-wall-l3-baths-east',
        kind: 'wall_interior',
        label: 'Upstairs Baths & Spa En-Suite Wall',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [4.8, 0, -13.4],
        size: [18.4, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Central Walk-Out Gallery Hall East Wall (x = -2.2, z = -8.8 .. +12.0) + Kid #2 Door + Sam's Office Door
      {
        id: 'inspo-wall-l3-gallery-east',
        kind: 'wall_interior',
        label: 'East Wing Gallery Hall Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [-2.2, 0, 1.6],
        size: [20.8, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-kid2',
        kind: 'door_single',
        label: 'Kid Bedroom #2 Door',
        roomId: 'bedroom',
        floor: 3,
        pos: [-2.2, 0, -6.4],
        size: [2.5, 6.8, 0.5],
        rotY: 90,
        color: '#f2ece1',
      },
      {
        id: 'inspo-door-l3-sky-office',
        kind: 'door_single',
        label: "Sam's Bay-View Office Door",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-2.2, 0, 3.8],
        size: [2.6, 6.8, 0.5],
        rotY: 90,
        color: '#f2ece1',
      },
      // Central Walk-Out Gallery Hall West Wall (x = +0.8, z = -7.2 .. +12.0, giving 4.0' wide Master Walk-In Dressing Gallery!)
      {
        id: 'inspo-wall-l3-gallery-west',
        kind: 'wall_interior',
        label: 'Master Suite Gallery Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [0.8, 0, 2.4],
        size: [19.2, 7.5, 0.38],
        rotY: 90,
        color: '#fff7ea',
      },
      // Master Suite South Entry Wall (z = -7.2, x = +0.8 .. +4.8) + Master Suite Entry Door
      {
        id: 'inspo-wall-l3-master-entry',
        kind: 'wall_interior',
        label: 'Master Suite Entry Wall',
        roomId: 'bedroom',
        floor: 3,
        pos: [2.8, 0, -7.2],
        size: [4.0, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-master',
        kind: 'door_single',
        label: 'Master Suite Entry Door',
        roomId: 'bedroom',
        floor: 3,
        pos: [3.35, 0, -7.2],
        size: [2.5, 6.8, 0.5],
        rotY: 0,
        color: '#f2ece1',
      },
      // Clara's Spa Master En-Suite North Wall (z = -4.2, x = +4.8 .. +11.6) + Private En-Suite Door off Walk-In Dressing Gallery!
      {
        id: 'inspo-wall-l3-ensuite-north',
        kind: 'wall_interior',
        label: "Clara's Spa En-Suite North Wall",
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [8.2, 0, -4.2],
        size: [6.8, 7.5, 0.38],
        rotY: 0,
        color: '#fff7ea',
      },
      {
        id: 'inspo-door-l3-ensuite',
        kind: 'door_single',
        label: 'Private Spa Master En-Suite Door',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [4.8, 0, -5.7],
        size: [2.4, 6.8, 0.5],
        rotY: 90,
        color: '#f2ece1',
      },

      // ---- EXTERIOR WINDOWS & WALK-OUT BAY-VIEW ROOFTOP TERRACE DOORS (Z = +12.0) ----
      {
        id: 'inspo-win-l3-kid1-east',
        kind: 'window_double',
        label: 'Kid Bedroom #1 East Study Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [-11.8, 2.2, -13.6],
        size: [4.6, 3.0, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },
      {
        id: 'inspo-win-l3-kid2-east',
        kind: 'window_double',
        label: 'Kid Bedroom #2 East Study Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [-11.8, 2.2, -2.8],
        size: [4.6, 3.0, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },
      {
        id: 'inspo-win-l3-office-north',
        kind: 'window_picture',
        label: "Sam's Office Panoramic SF Bay Window",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-6.9, 2.0, 12.0],
        size: [6.6, 3.2, 0.56],
        rotY: 0,
        color: '#a7d2db',
        accentColor: '#8fa0ad',
      },
      {
        id: 'inspo-win-l3-office-east',
        kind: 'window_double',
        label: "Sam's Office East Morning Window",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-11.8, 2.2, 6.8],
        size: [4.2, 3.0, 0.56],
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
        pos: [-0.7, 0, 12.0],
        size: [2.6, 6.8, 0.55],
        rotY: 0,
        flipped: false,
        color: '#a7d2db',
        accentColor: '#faf6ee',
      },
      {
        id: 'inspo-door-l3-master-terrace',
        kind: 'door_sliding',
        label: 'Master Suite Bay-Terrace Glass Sliders',
        roomId: 'bedroom',
        floor: 3,
        pos: [5.2, 0, 12.0],
        size: [5.8, 6.8, 0.55],
        rotY: 0,
        color: '#a7d2db',
        accentColor: '#3a302a',
      },
      {
        id: 'inspo-win-l3-master-west',
        kind: 'window_transom',
        label: 'Master Suite West Clerestory Window',
        roomId: 'bedroom',
        floor: 3,
        pos: [11.8, 5.2, 5.0],
        size: [6.0, 1.55, 0.56],
        rotY: 90,
        color: '#a7d2db',
        accentColor: '#fff7ea',
      },
      {
        id: 'inspo-win-l3-ensuite-west',
        kind: 'window_transom',
        label: "Clara's Soaking Tub Frosted Clerestory Window",
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [11.8, 5.1, -6.75],
        size: [4.4, 1.55, 0.56],
        rotY: 90,
        color: '#cfe4ea',
        accentColor: '#fff7ea',
      },

      // ---- KID BEDROOM #1 FURNITURE (REAR-EAST: BED + WINDOW DESK & CHAIR + 6.2' REAR CLOSET + 6-DRAWER DRESSER) ----
      {
        id: 'inspo-kid1-bed',
        kind: 'daybed',
        label: 'Kid #1 Twin Oak Bed',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.35, 0, -16.8],
        size: [3.6, 2.2, 6.3],
        rotY: 90,
        color: '#8fb096',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid1-desk',
        kind: 'desk',
        label: 'Kid #1 Window Study Desk',
        roomId: 'bedroom',
        floor: 3,
        pos: [-10.45, 0, -11.4],
        size: [3.8, 2.55, 1.9],
        rotY: 90,
        color: '#c98e5b',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-kid1-chair',
        kind: 'office_chair',
        label: 'Kid #1 Study Chair',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.55, 0, -11.4],
        size: [1.55, 2.5, 1.55],
        rotY: -90,
        color: '#4e6756',
      },
      {
        id: 'inspo-kid1-dresser',
        kind: 'side_table',
        label: 'Kid #1 6-Drawer Walnut Dresser',
        roomId: 'bedroom',
        floor: 3,
        pos: [-4.85, 0, -9.65],
        size: [3.5, 2.65, 1.45],
        rotY: 0,
        color: '#8d5732',
      },
      {
        id: 'inspo-kid1-rug',
        kind: 'rug',
        label: 'Kid #1 Sage Play Rug',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.1, 0, -13.6],
        size: [5.4, 0.06, 6.4],
        rotY: 0,
        color: '#e5ecd9',
      },

      // ---- KID BEDROOM #2 FURNITURE (MID-EAST: BED + WINDOW DESK & CHAIR + BUILT-IN CLOSET + 6-DRAWER DRESSER) ----
      {
        id: 'inspo-kid2-bed',
        kind: 'daybed',
        label: 'Kid #2 Twin Terracotta Bed',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.35, 0, -6.8],
        size: [3.6, 2.2, 6.3],
        rotY: 90,
        color: '#df8259',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid2-desk',
        kind: 'desk',
        label: 'Kid #2 Window Study Desk',
        roomId: 'bedroom',
        floor: 3,
        pos: [-10.45, 0, -1.5],
        size: [3.8, 2.55, 1.9],
        rotY: 90,
        color: '#c98e5b',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-kid2-chair',
        kind: 'office_chair',
        label: 'Kid #2 Study Chair',
        roomId: 'bedroom',
        floor: 3,
        pos: [-8.55, 0, -1.5],
        size: [1.55, 2.5, 1.55],
        rotY: -90,
        color: '#b85c3b',
      },
      {
        id: 'inspo-kid2-wardrobe',
        kind: 'wardrobe_tall',
        label: 'Kid #2 Built-In Closet',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.3, 0, 0.52],
        size: [3.5, 6.9, 1.55],
        rotY: 180,
        color: '#f6efe0',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-kid2-dresser',
        kind: 'side_table',
        label: 'Kid #2 6-Drawer Walnut Dresser',
        roomId: 'bedroom',
        floor: 3,
        pos: [-3.05, 0, -1.85],
        size: [3.4, 2.65, 1.4],
        rotY: -90,
        color: '#8d5732',
      },
      {
        id: 'inspo-kid2-rug',
        kind: 'rug',
        label: 'Kid #2 Warm Cream Rug',
        roomId: 'bedroom',
        floor: 3,
        pos: [-6.2, 0, -3.2],
        size: [5.0, 0.06, 5.4],
        rotY: 0,
        color: '#f3e6ce',
      },

      // ---- SAM'S UPSTAIRS BAY-VIEW SKY OFFICE (FRONT-EAST: 9.4' × 10.3') ----
      {
        id: 'inspo-office-desk-1',
        kind: 'desk',
        label: "Sam's Ultrawide Command Desk",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-10.3, 0, 6.1],
        size: [4.5, 3.45, 2.25],
        rotY: 90,
        color: '#d69e66',
        accentColor: '#1f242b',
      },
      {
        id: 'inspo-office-desk-2',
        kind: 'desk',
        label: 'Bay-View Window Laptop Desk',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-6.4, 0, 10.55],
        size: [4.4, 2.6, 2.15],
        rotY: 180,
        color: '#d69e66',
        accentColor: '#c9d1d9',
      },
      {
        id: 'inspo-office-chair',
        kind: 'office_chair',
        label: "Sam's Ergonomic Office Chair",
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-7.85, 0, 7.3],
        size: [1.85, 2.85, 1.85],
        rotY: -135,
        color: '#2d3036',
      },
      {
        id: 'inspo-office-books',
        kind: 'bookshelf_tall',
        label: 'Office Built-In Bookcase',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-7.8, 0, 2.3],
        size: [5.2, 6.8, 1.15],
        rotY: 0,
        color: '#b87d4e',
        accentColor: '#df8259',
      },
      {
        id: 'inspo-office-rug',
        kind: 'rug',
        label: 'Sky Office Woven Rug',
        roomId: 'sam_s_office',
        floor: 3,
        pos: [-6.9, 0, 6.7],
        size: [7.2, 0.06, 7.6],
        rotY: 0,
        color: '#eadbc2',
      },
      {
        id: 'inspo-gallery-runner',
        kind: 'rug',
        label: 'Gallery Hall Runner',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-0.7, 0, 2.2],
        size: [1.9, 0.06, 16.0],
        rotY: 0,
        color: '#eadbc2',
      },

      // ---- CLARA'S SPA MASTER EN-SUITE BATHROOM (6.8' × 9.4', STRAIGHT CENTRAL AISLE -> SOAKING TUB + VANITY + TOILET + SHOWER!) ----
      {
        id: 'inspo-ensuite-soaking-tub',
        kind: 'bathtub',
        label: "Clara's Sculpted Freestanding Oval Soaking Tub",
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [10.22, 0, -6.75],
        size: [4.45, 2.0, 2.25],
        rotY: 90,
        color: '#fbfdfd',
      },
      {
        id: 'inspo-ensuite-mat',
        kind: 'rug',
        label: 'Spa Bath Central Linen Runner',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [7.6, 0, -8.8],
        size: [1.75, 0.05, 6.8],
        rotY: 0,
        color: '#efe6d5',
      },
      {
        id: 'inspo-ensuite-vanity',
        kind: 'vanity_sink',
        label: '48" Dual-Sink Floating Walnut Spa Vanity',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [5.68, 0, -9.15],
        size: [3.85, 2.65, 1.48],
        rotY: 90,
        color: '#7c4c2b',
        accentColor: '#ffffff',
      },
      {
        id: 'inspo-ensuite-toilet',
        kind: 'toilet',
        label: 'Master Spa Toilet (Direct Central Aisle Access)',
        roomId: 'upstairs_bath',
        floor: 3,
        pos: [5.92, 0, -12.35],
        size: [1.48, 2.2, 1.9],
        rotY: 90,
        color: '#ffffff',
      },

      // ---- FRONT-WEST MASTER SUITE + DUAL WALK-IN / BUILT-IN WARDROBES (12.4 LINEAR FT CLOTHES STORAGE!) ----
      {
        id: 'inspo-master-closet-walkin',
        kind: 'wardrobe_tall',
        label: "Sam's 6.2' Walk-In Dressing Gallery Wardrobe",
        roomId: 'bedroom',
        floor: 3,
        pos: [1.55, 0, -3.7],
        size: [6.2, 6.95, 1.35],
        rotY: 90,
        color: '#f6efe0',
        accentColor: '#c98e5b',
      },
      {
        id: 'inspo-master-wardrobe',
        kind: 'wardrobe_tall',
        label: "Clara's 6.2' Slatted Oak & Mirror Wardrobe",
        roomId: 'bedroom',
        floor: 3,
        pos: [8.3, 0, -3.22],
        size: [6.2, 6.95, 1.6],
        rotY: 0,
        color: '#d9b583',
        accentColor: '#b58958',
      },
      {
        id: 'bed-queen-main',
        kind: 'bed_queen',
        label: 'Master Suite Walnut Bed',
        roomId: 'bedroom',
        floor: 3,
        pos: [8.2, 0, 5.0],
        size: [5.6, 2.5, 6.4],
        rotY: -90,
        color: '#7c9273',
        accentColor: '#8d5732',
      },
      {
        id: 'inspo-master-ns-1',
        kind: 'side_table',
        label: 'Master North Nightstand',
        roomId: 'bedroom',
        floor: 3,
        pos: [10.65, 0, 8.6],
        size: [1.55, 1.45, 1.5],
        rotY: -90,
        color: '#7c4c2b',
      },
      {
        id: 'inspo-master-ns-2',
        kind: 'side_table',
        label: 'Master South Nightstand',
        roomId: 'bedroom',
        floor: 3,
        pos: [10.65, 0, 1.4],
        size: [1.55, 1.45, 1.5],
        rotY: -90,
        color: '#7c4c2b',
      },
      {
        id: 'inspo-master-tv',
        kind: 'tv_console',
        label: 'Master Media & Oak Credenza',
        roomId: 'bedroom',
        floor: 3,
        pos: [1.55, 0, 5.2],
        size: [6.2, 4.6, 1.15],
        rotY: 90,
        color: '#dfc298',
        accentColor: '#1b1f26',
      },
      {
        id: 'inspo-master-rug',
        kind: 'rug',
        label: 'Master Suite Wool Rug',
        roomId: 'bedroom',
        floor: 3,
        pos: [6.5, 0, 5.0],
        size: [8.4, 0.06, 10.2],
        rotY: 0,
        color: '#f4ead8',
      },

      // ---- 24' × 11.2' (269 SQ FT) WALK-OUT BAY-VIEW ROOFTOP TERRACE (Z = +12.1 .. +23.0) ----
      {
        id: 'inspo-roof-sofa',
        kind: 'outdoor_sofa',
        label: 'Rooftop Pergola Teak Sofa',
        roomId: 'upper_deck',
        floor: 3,
        pos: [9.75, 0, 17.5],
        size: [6.4, 2.5, 3.0],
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
        pos: [4.2, 0, 19.8],
        size: [4.1, 2.4, 2.85],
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
        pos: [6.2, 0, 17.2],
        size: [2.35, 1.5, 2.35],
        rotY: 0,
        color: '#cfd6dc',
        accentColor: '#ff7b29',
      },
      {
        id: 'inspo-roof-snowpeak',
        kind: 'snowpeak_table',
        label: 'Bay-View Sunset Teak Bar Table',
        roomId: 'upper_deck',
        floor: 3,
        pos: [-6.6, 0, 19.4],
        size: [5.4, 2.5, 3.3],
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
        pos: [-9.3, 0, 15.0],
        size: [3.1, 3.0, 3.0],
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
        pos: [-10.3, 0, 21.6],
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

    // Overhead warm bistro string lights spanning the Y=16' terrace pergola (when L4 Sky Deck isn't moving the pergola up to Y=24'!)
    if (!toggles.skyDeckOnL3) {
      hangingStrands = [
        ...hangingStrands,
        {
          id: 'inspo-strand-roof-1',
          label: 'Rooftop Pergola Bistro Strand 1',
          entityId: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
          floor: 3,
          start: [1.7, 7.45, 12.3],
          end: [11.2, 7.45, 19.2],
          sag: 0.65,
          bulbs: 7,
        },
        {
          id: 'inspo-strand-roof-2',
          label: 'Rooftop Pergola Bistro Strand 2',
          entityId: 'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
          floor: 3,
          start: [11.2, 7.45, 12.3],
          end: [1.7, 7.45, 19.2],
          sag: 0.65,
          bulbs: 7,
        },
      ];
    }

    // Align Level 3 smart devices cleanly into Master Suite (West) and Sam's Bay-View Sky Office (Front-East)!
    devicePositions['cover.ble_roller_v2_curtain'] = [-6.9, 3.8, 11.68];
    devicePositions['light.lamp_round_bedroom'] = [10.65, 2.9, 8.6];
    devicePositions['light.lamp_woven'] = [10.65, 2.5, 1.4];
    devicePositions['media_player.bedroom_speaker'] = [10.4, 2.4, 5.0];
    devicePositions['light.lamp_orb_office'] = [-3.5, 1.36, 10.5];
    devicePositions['light.lamp_mushroom_office'] = [-8.1, 4.05, 10.5];
    devicePositions['light.lamp_donut_office'] = [-11.38, 5.25, 6.1];

    rooms = rooms.map((r) => {
      if (r.id === 'bedroom') {
        return {
          ...r,
          name: 'Master Suite + 2 Kids Bedrooms',
          bounds: [1.0, 11.6, -7.2, 11.8],
          center: [6.3, 3, 2.5],
          description: 'Front-West Bay-view Master Suite w/ private En-Suite Bath + 2 East Kids Bedrooms',
        };
      }
      if (r.id === 'sam_s_office') {
        return {
          ...r,
          name: "Sam's Bay-View Sky Office",
          bounds: [-11.6, -2.2, 1.5, 11.8],
          center: [-6.9, 3, 6.6],
          description: 'Top-floor North-East corner office with panoramic SF Bay window & L-shaped dual desks',
        };
      }
      if (r.id === 'upstairs_bath') {
        return {
          ...r,
          name: 'Kids Hall Bath + Master-Only En-Suite',
          description: '2 full upstairs bathrooms sharing the back-to-back West wet stack',
        };
      }
      if (r.id === 'upper_deck') {
        return {
          ...r,
          name: 'Bay-View Rooftop Terrace + Rear Deck',
          bounds: [-11.8, 11.8, 12.0, 23.2],
          center: [0, 2, 17.6],
          description: "24' × 11.2' walk-out North SF Bay-view roof deck at Y=16' + rear spiral terrace",
        };
      }
      return r;
    });
  }

  // ============================================================================
  // 5. LEVEL-4 TOP-OF-3RD-STORY SKY DECK + EXTENDED 2-STORY REAR SPIRAL STAIR
  // ============================================================================
  if (toggles.skyDeckOnL3) {
    const lowerSpiral =
      base.items.find((it) => it.id === 'yard-spiral-staircase') ||
      base.items.find((it) => it.kind === 'spiral_staircase');
    const sx = lowerSpiral ? lowerSpiral.pos[0] : -12.0;
    const sz = lowerSpiral ? lowerSpiral.pos[2] : -29.0;
    const sRotY = lowerSpiral ? lowerSpiral.rotY : 15;
    const sFlipped = lowerSpiral ? Boolean(lowerSpiral.flipped) : true;

    items.push({
      id: 'inspo-l3-sky-spiral',
      kind: 'spiral_staircase',
      label: 'Extended Upper Spiral Staircase (L3 → L4 Sky Deck)',
      roomId: 'upper_deck',
      floor: 3,
      pos: [sx, 0, sz],
      size: [4.45, 8.15, 4.45],
      rotY: sRotY,
      color: lowerSpiral?.color || '#e6ecf0',
      accentColor: lowerSpiral?.accentColor || '#353b42',
      flipped: sFlipped,
    });
  }

  return {
    rooms,
    items,
    hangingStrands,
    devicePositions,
  };
}
