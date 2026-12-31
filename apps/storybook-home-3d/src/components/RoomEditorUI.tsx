import React, { useEffect, useState } from 'react';
import {
  PencilRuler,
  Undo2,
  RotateCw,
  Copy,
  Trash2,
  Check,
  Compass,
  FlipHorizontal2,
  ArrowLeftRight,
  Plus,
  Maximize2,
  Grid3X3,
  RotateCcw,
  Building2,
} from 'lucide-react';
import {
  CATALOG_TEMPLATES,
  STORYBOOK_SWATCHES,
  type ItemCategory,
} from '../data/defaultLayout';
import type { FloorLevel } from '../data/devices';
import { useLayoutStore } from '../store/useLayoutStore';
import { ROBOT_VAC_LABELS, ROBOT_VAC_SLOTS, slotForDock } from '../utils/robotDocks';

const PALETTE_TABS: { id: ItemCategory; label: string }[] = [
  { id: 'doors_walls', label: 'Doors & Walls' },
  { id: 'windows', label: 'Windows' },
  { id: 'counters', label: 'Counters' },
  { id: 'tall_dividers', label: 'Tall & Dividers' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'outdoor', label: 'Backyard & Patio' },
  { id: 'hanging_lights', label: 'Hanging Lights' },
];

const FLOOR_TABS: { floor: FloorLevel; title: string; sub: string }[] = [
  { floor: 2, title: 'Level 2 • Main Floor', sub: 'Living, Kitchen, Dining, Dog Rm' },
  { floor: 3, title: 'Level 3 • Upstairs', sub: "Bedroom, Sam's Office, Bath" },
  { floor: 1, title: 'Level 1 • Street & Garage', sub: 'Garage & Driveway' },
];

export const RoomEditorUI: React.FC = () => {
  const {
    activeFloor,
    fullWallsInEdit,
    topDownPlan,
    snapStep,
    selectedItemId,
    selectedStrandId,
    saveStatus,
    rooms,
    items,
    hangingStrands,
    undoStack,
    setEditMode,
    setActiveFloor,
    setFullWallsInEdit,
    setTopDownPlan,
    setSnapStep,
    selectItem,
    selectStrand,
    pushUndoSnapshot,
    undo,
    addItem,
    updateItem,
    nudgeSelectedItem,
    rotateSelectedItem,
    duplicateItem,
    deleteItem,
    addHangingStrand,
    updateHangingStrand,
    duplicateHangingStrand,
    deleteHangingStrand,
    updateRoomBounds,
    resetActiveFloor,
  } = useLayoutStore();

  const [paletteTab, setPaletteTab] = useState<ItemCategory>('doors_walls');
  const [rightTab, setRightTab] = useState<'item' | 'floor'>('item');
  const [confirmReset, setConfirmReset] = useState(false);

  const selectedItem = items.find((it) => it.id === selectedItemId) || null;
  const selectedStrand = hangingStrands.find((st) => st.id === selectedStrandId) || null;
  const floorItems = items.filter((it) => it.floor === activeFloor);
  const floorRooms = rooms.filter((r) => r.floor === activeFloor);
  const [selectedRoomForBounds, setSelectedRoomForBounds] = useState<string>(
    floorRooms[0]?.id || 'living_room'
  );

  useEffect(() => {
    const firstOnFloor = rooms.find((r) => r.floor === activeFloor);
    if (firstOnFloor) setSelectedRoomForBounds(firstOnFloor.id);
  }, [activeFloor, rooms]);

  useEffect(() => {
    if (selectedItemId || selectedStrandId) setRightTab('item');
  }, [selectedItemId, selectedStrandId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (e.key === 'Escape') {
        selectItem(null);
        selectStrand(null);
        return;
      }
      if (selectedStrandId && (e.key === 'Backspace' || e.key === 'Delete')) {
        e.preventDefault();
        deleteHangingStrand(selectedStrandId);
        return;
      }
      if (!selectedItemId) return;

      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        rotateSelectedItem(e.shiftKey ? 90 : 45);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        deleteItem(selectedItemId);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeSelectedItem(-snapStep, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeSelectedItem(snapStep, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nudgeSelectedItem(0, -snapStep);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        nudgeSelectedItem(0, snapStep);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deleteHangingStrand,
    deleteItem,
    nudgeSelectedItem,
    rotateSelectedItem,
    selectItem,
    selectStrand,
    selectedItemId,
    selectedStrandId,
    snapStep,
    undo,
  ]);

  const isDoor = selectedItem && selectedItem.kind.startsWith('door_');
  const isWindow = selectedItem && selectedItem.kind.startsWith('window_');
  const isSectional = selectedItem && selectedItem.kind === 'sofa_l';
  const isRetainingWall = selectedItem && selectedItem.kind === 'retaining_wall';
  const isSpiralStair = selectedItem && selectedItem.kind === 'spiral_staircase';
  const isRobotDock = selectedItem && selectedItem.kind === 'robot_dock';
  const dockSlot = isRobotDock && selectedItem ? slotForDock(items, selectedItem.id) : undefined;

  const boundsRoom = rooms.find((r) => r.id === selectedRoomForBounds) || floorRooms[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-4">
      {/* ================= TOP FLOOR ARCHITECT STUDIO BAR ================= */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto storybook-card rounded-2xl px-3.5 py-2 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-[#d9653b] text-white border border-[#2b221c]">
              <PencilRuler className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif-display font-bold text-base leading-none">
                  Floor Architect
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#efe3ca] border border-[#2b221c] font-bold">
                  Editing Level {activeFloor}
                </span>
              </div>
              <div className="text-[11px] text-[#6e5d4f] mt-0.5">
                Drag anything across floor • <kbd className="font-mono-tech">R</kbd> rotate •{' '}
                <kbd className="font-mono-tech">Arrows</kbd> nudge •{' '}
                <span className={saveStatus === 'saved' ? 'text-[#5b9269] font-semibold' : ''}>
                  {saveStatus === 'saved' ? '● Saved to Mac mini' : 'Saving...'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Camera Angle, Full-Walls (for Windows), Snap, Undo & Done */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setTopDownPlan(!topDownPlan)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              topDownPlan ? 'storybook-pill-active' : 'storybook-pill'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{topDownPlan ? 'Top-Down Plan' : '3/4 Cutaway'}</span>
          </button>

          <button
            onClick={() => setFullWallsInEdit(!fullWallsInEdit)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              fullWallsInEdit ? 'storybook-pill-active' : 'storybook-pill'
            }`}
            title="Raise exterior walls to full 7.6 ft height to inspect window placements"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{fullWallsInEdit ? 'Walls: Full (7.6\')' : 'Walls: Cutaway'}</span>
          </button>

          <button
            onClick={() => setSnapStep(snapStep === 0.5 ? 0.25 : snapStep === 0.25 ? 1 : 0.5)}
            className="storybook-pill rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Snap: {snapStep === 0.25 ? '3"' : snapStep === 0.5 ? '6"' : "1'"}</span>
          </button>

          <button
            onClick={undo}
            disabled={undoStack.length === 0}
            className={`storybook-pill rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer ${
              undoStack.length === 0 ? 'opacity-40 cursor-not-allowed' : ''
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>

          <button
            onClick={() => setEditMode(false)}
            className="rounded-full px-4 py-1.5 text-xs font-bold bg-[#5b9269] text-white border-[1.75px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center gap-1.5 cursor-pointer hover:brightness-105"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Done Editing</span>
          </button>
        </div>
      </div>

      {/* ================= MIDDLE WORKSPACE: LEFT FLOOR/ADD PALETTE & RIGHT INSPECTOR ================= */}
      <div className="flex-1 flex items-stretch justify-between my-2.5 min-h-0 gap-3">
        {/* LEFT PANEL: 1. Floor Switcher + 2. Add Catalog */}
        <div className="pointer-events-auto storybook-card rounded-2xl w-68 sm:w-76 flex flex-col overflow-hidden">
          {/* 1. Floor-by-Floor Selector */}
          <div className="p-2.5 border-b-[1.5px] border-[#2b221c] bg-[#f7edd9] space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f] px-0.5">
              1. Active Floor (Entire floor unlocked)
            </div>
            <div className="flex flex-col gap-1">
              {FLOOR_TABS.map((ft) => {
                const active = activeFloor === ft.floor;
                const count = items.filter((i) => i.floor === ft.floor).length;
                return (
                  <button
                    key={ft.floor}
                    onClick={() => setActiveFloor(ft.floor)}
                    className={`px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${
                      active
                        ? 'bg-[#2b221c] text-[#fffdf7] font-bold'
                        : 'bg-[#fffdf7] hover:bg-[#efe3ca] border border-[#2b221c]/30 font-semibold'
                    }`}
                  >
                    <div>
                      <div>{ft.title}</div>
                      <div className={`text-[10px] ${active ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'}`}>
                        {ft.sub}
                      </div>
                    </div>
                    <span className="font-mono-tech text-[10px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Add Catalog Tabs (5 Categories incl. Windows!) */}
          <div className="px-2.5 pt-2 pb-1.5 border-b border-[#2b221c]/20">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f] px-0.5 mb-1.5">
              2. Add to Level {activeFloor}
            </div>
            <div className="flex flex-wrap gap-1">
              {PALETTE_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPaletteTab(t.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                    paletteTab === t.id
                      ? 'bg-[#2b221c] text-[#fffdf7]'
                      : 'bg-[#efe3ca] text-[#2b221c] hover:bg-[#e5d4b3]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Palette Items List */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {paletteTab === 'hanging_lights' ? (
              <>
                <button
                  onClick={() => addHangingStrand()}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#d9653b] text-white border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center justify-between text-xs font-bold cursor-pointer hover:brightness-105 transition"
                >
                  <span>+ Add Point-to-Point Hanging Light</span>
                  <Plus className="w-4 h-4" />
                </button>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f] pt-1.5 px-0.5">
                  Existing Strands ({hangingStrands.length}) — Click to Adjust
                </div>
                {hangingStrands.map((st) => {
                  const active = selectedStrandId === st.id;
                  return (
                    <button
                      key={st.id}
                      onClick={() => selectStrand(st.id)}
                      className={`w-full px-2.5 py-2 rounded-xl border border-[#2b221c] flex items-center justify-between text-left text-xs cursor-pointer transition ${
                        active
                          ? 'bg-[#2b221c] text-[#fffdf7] font-bold'
                          : 'bg-[#f8f0df] hover:bg-[#efe3ca]'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <div className="font-bold truncate">{st.label}</div>
                        <div
                          className={`text-[10px] font-mono-tech ${
                            active ? 'text-[#e6cfb0]' : 'text-[#6e5d4f]'
                          }`}
                        >
                          L{st.floor} • {st.bulbs} bulbs • sag {st.sag.toFixed(2)}&apos;
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-tech shrink-0">Edit →</span>
                    </button>
                  );
                })}
              </>
            ) : (
              CATALOG_TEMPLATES.filter((c) => c.category === paletteTab).map((tpl) => (
                <button
                  key={`${tpl.category}-${tpl.kind}`}
                  onClick={() => addItem(tpl)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#f8f0df] hover:bg-[#efe3ca] border border-[#2b221c] flex items-center justify-between text-left text-xs cursor-pointer group transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-md border border-[#2b221c] shrink-0"
                      style={{ backgroundColor: tpl.color }}
                    />
                    <div className="truncate">
                      <div className="font-bold truncate">{tpl.label}</div>
                      <div className="text-[10px] text-[#6e5d4f] font-mono-tech">
                        {tpl.defaultSize[0]}&apos;w × {tpl.defaultSize[1]}&apos;h
                        {tpl.defaultY ? ` (sill ${tpl.defaultY}')` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="p-1 rounded-lg bg-[#fffdf7] border border-[#2b221c] group-hover:bg-[#d9653b] group-hover:text-white transition shrink-0">
                    <Plus className="w-3 h-3" />
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Selected Piece Inspector OR Floor Room Zones & Items */}
        <div className="pointer-events-auto storybook-card rounded-2xl w-76 sm:w-86 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b-[1.5px] border-[#2b221c] bg-[#f7edd9]">
            <div className="flex gap-1">
              <button
                onClick={() => setRightTab('item')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  rightTab === 'item'
                    ? 'bg-[#2b221c] text-[#fffdf7]'
                    : 'text-[#6e5d4f] hover:text-[#2b221c]'
                }`}
              >
                Selected Piece
              </button>
              <button
                onClick={() => setRightTab('floor')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  rightTab === 'floor'
                    ? 'bg-[#2b221c] text-[#fffdf7]'
                    : 'text-[#6e5d4f] hover:text-[#2b221c]'
                }`}
              >
                Floor Items ({floorItems.length})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
            {rightTab === 'item' ? (
              selectedStrand ? (
                <>
                  {/* POINT-TO-POINT PARABOLIC HANGING LIGHT STRAND INSPECTOR */}
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={selectedStrand.label}
                      onChange={(e) =>
                        updateHangingStrand(selectedStrand.id, { label: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-bold text-sm"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => duplicateHangingStrand(selectedStrand.id)}
                        className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Clone Strand</span>
                      </button>
                      <button
                        onClick={() => deleteHangingStrand(selectedStrand.id)}
                        className="rounded-lg px-2.5 py-1.5 font-bold bg-[#ffe2d9] text-[#9e2c13] border-[1.5px] border-[#2b221c] flex items-center gap-1 cursor-pointer hover:bg-[#ffd1c2]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#efe3ca]/70 border border-[#2b221c]/30 text-[11px] leading-snug text-[#2b221c]">
                    Drag the <strong className="text-[#d9653b]">orange Point A</strong> and{' '}
                    <strong className="text-[#2f7d94]">teal Point B</strong> spheres directly in 3D
                    to anchor endpoints, or drag the{' '}
                    <strong className="text-[#b87b14]">gold center diamond</strong> up/down to pull
                    the parabolic sag!
                  </div>

                  <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#d9653b]">
                      Parabolic Curve &amp; Anchors
                    </div>

                    {/* Parabolic Hanging Factor (Sag) */}
                    <div className="space-y-0.5">
                      <div className="flex justify-between font-semibold text-[11px]">
                        <span>Parabolic Sag / Droop</span>
                        <span className="font-mono-tech">{selectedStrand.sag.toFixed(2)}&apos;</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5.5}
                        step={0.05}
                        value={selectedStrand.sag}
                        onPointerDown={() => pushUndoSnapshot()}
                        onChange={(e) =>
                          updateHangingStrand(selectedStrand.id, { sag: Number(e.target.value) })
                        }
                        className="w-full storybook-slider"
                      />
                    </div>

                    {/* Point A Height */}
                    <div className="space-y-0.5">
                      <div className="flex justify-between font-semibold text-[11px]">
                        <span className="text-[#d9653b]">Point A Height (Orange)</span>
                        <span className="font-mono-tech">
                          {selectedStrand.start[1].toFixed(1)}&apos;
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.0}
                        max={14.0}
                        step={0.2}
                        value={selectedStrand.start[1]}
                        onPointerDown={() => pushUndoSnapshot()}
                        onChange={(e) =>
                          updateHangingStrand(selectedStrand.id, {
                            start: [
                              selectedStrand.start[0],
                              Number(e.target.value),
                              selectedStrand.start[2],
                            ],
                          })
                        }
                        className="w-full storybook-slider"
                      />
                    </div>

                    {/* Point B Height */}
                    <div className="space-y-0.5">
                      <div className="flex justify-between font-semibold text-[11px]">
                        <span className="text-[#2f7d94]">Point B Height (Teal)</span>
                        <span className="font-mono-tech">
                          {selectedStrand.end[1].toFixed(1)}&apos;
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.0}
                        max={14.0}
                        step={0.2}
                        value={selectedStrand.end[1]}
                        onPointerDown={() => pushUndoSnapshot()}
                        onChange={(e) =>
                          updateHangingStrand(selectedStrand.id, {
                            end: [
                              selectedStrand.end[0],
                              Number(e.target.value),
                              selectedStrand.end[2],
                            ],
                          })
                        }
                        className="w-full storybook-slider"
                      />
                    </div>

                    {/* Bulb Count */}
                    <div className="space-y-0.5">
                      <div className="flex justify-between font-semibold text-[11px]">
                        <span>Bulb Count</span>
                        <span className="font-mono-tech">{selectedStrand.bulbs}</span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={22}
                        step={1}
                        value={selectedStrand.bulbs}
                        onPointerDown={() => pushUndoSnapshot()}
                        onChange={(e) =>
                          updateHangingStrand(selectedStrand.id, { bulbs: Number(e.target.value) })
                        }
                        className="w-full storybook-slider"
                      />
                    </div>
                  </div>

                  {/* Endpoint Coordinates & Smart Switch Assignment */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border border-[#2b221c]">
                      <div className="text-[10px] text-[#d9653b] font-bold">Point A (X, Z)</div>
                      <div className="font-mono-tech font-semibold">
                        {selectedStrand.start[0].toFixed(1)}&apos;,{' '}
                        {selectedStrand.start[2].toFixed(1)}&apos;
                      </div>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border border-[#2b221c]">
                      <div className="text-[10px] text-[#2f7d94] font-bold">Point B (X, Z)</div>
                      <div className="font-mono-tech font-semibold">
                        {selectedStrand.end[0].toFixed(1)}&apos;,{' '}
                        {selectedStrand.end[2].toFixed(1)}&apos;
                      </div>
                    </div>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-1">
                    <div className="text-[10px] text-[#6e5d4f] font-bold uppercase">
                      Linked Home Assistant Switch
                    </div>
                    <select
                      value={selectedStrand.entityId}
                      onChange={(e) =>
                        updateHangingStrand(selectedStrand.id, { entityId: e.target.value }, true)
                      }
                      className="w-full bg-transparent font-bold text-[11px] outline-none cursor-pointer"
                    >
                      <option value="switch.tp_link_smart_plug_2089_backyard_hanging_lights">
                        Backyard Hanging Bistro Lights
                      </option>
                      <option value="switch.tp_link_smart_plug_0d7a_driveway_string_lights">
                        Entry Pergola / Driveway String Lights
                      </option>
                      <option value="switch.tp_link_smart_plug_0d7a_plug_2">
                        Front Star / Plug 2
                      </option>
                      <option value="always_on">Always Warm Lit</option>
                    </select>
                  </div>
                </>
              ) : selectedItem ? (
                <>
                  {/* Label & Quick Actions */}
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={selectedItem.label}
                      onChange={(e) => updateItem(selectedItem.id, { label: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border-[1.5px] border-[#2b221c] font-bold text-sm"
                    />

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => rotateSelectedItem(-15)}
                        className="storybook-pill rounded-lg px-2 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                        title="Rotate -15°"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>-15°</span>
                      </button>
                      <button
                        onClick={() => rotateSelectedItem(15)}
                        className="storybook-pill rounded-lg px-2 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                        title="Rotate +15°"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>+15°</span>
                      </button>
                      <button
                        onClick={() => rotateSelectedItem(45)}
                        className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                        title="Rotate 45° (Shortcut: R)"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>+45°</span>
                      </button>
                      <button
                        onClick={() => rotateSelectedItem(90)}
                        className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                        title="Rotate 90° (Shortcut: Shift+R)"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>+90°</span>
                      </button>
                      {(isDoor || isSectional || isSpiralStair) && (
                        <button
                          onClick={() =>
                            updateItem(selectedItem.id, { flipped: !selectedItem.flipped }, true)
                          }
                          className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                          title={
                            isSpiralStair
                              ? 'Reverse Spiral Staircase Winding (Clockwise ↔ Counter-Clockwise)'
                              : isSectional
                              ? 'Swap L-Chaise Left / Right'
                              : 'Flip Door Hinge Side'
                          }
                        >
                          <FlipHorizontal2 className="w-3.5 h-3.5" />
                          <span>
                            {isSpiralStair
                              ? 'Winding CW↔CCW'
                              : isSectional
                              ? 'Chaise L↔R'
                              : 'Flip Side'}
                          </span>
                        </button>
                      )}
                      {isRobotDock && selectedItem && (
                        <button
                          onClick={() => {
                            const next =
                              dockSlot === ROBOT_VAC_SLOTS[0] ? ROBOT_VAC_SLOTS[1] : ROBOT_VAC_SLOTS[0];
                            // Unlink any other dock that already claims this robot so it can't be doubled up
                            items
                              .filter((it) => it.kind === 'robot_dock' && it.id !== selectedItem.id && it.vacuumSlot === next)
                              .forEach((it) => updateItem(it.id, { vacuumSlot: dockSlot }, false));
                            updateItem(selectedItem.id, { vacuumSlot: next }, true);
                          }}
                          className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                          title="Swap which Roborock lives on this dock"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>{dockSlot ? ROBOT_VAC_LABELS[dockSlot] : 'Spare dock'} ⇄</span>
                        </button>
                      )}
                      {isDoor && (
                        <button
                          onClick={() =>
                            updateItem(selectedItem.id, { swingOut: !selectedItem.swingOut }, true)
                          }
                          className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>Swing</span>
                        </button>
                      )}
                      <button
                        onClick={() => duplicateItem(selectedItem.id)}
                        className="storybook-pill rounded-lg px-2.5 py-1.5 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Clone</span>
                      </button>
                      <button
                        onClick={() => deleteItem(selectedItem.id)}
                        className="rounded-lg px-2.5 py-1.5 font-bold bg-[#ffe2d9] text-[#9e2c13] border-[1.5px] border-[#2b221c] flex items-center gap-1 cursor-pointer hover:bg-[#ffd1c2]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* INDEPENDENT MULTI-PART SECTIONAL COUCH CONTROLS */}
                  {isSectional ? (
                    <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#d9653b]">
                        Sectional Couch Parts (Independent)
                      </div>

                      {/* 1. Main Sofa Back Width */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>Main Back Length</span>
                          <span className="font-mono-tech">{selectedItem.size[0].toFixed(1)}&apos;</span>
                        </div>
                        <input
                          type="range"
                          min={4.0}
                          max={16.0}
                          step={0.25}
                          value={selectedItem.size[0]}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              size: [Number(e.target.value), selectedItem.size[1], selectedItem.size[2]],
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {/* 2. Main Seat Depth */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>Main Seat Depth</span>
                          <span className="font-mono-tech">
                            {(selectedItem.seatDepth ?? 2.8).toFixed(1)}&apos;
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2.0}
                          max={5.0}
                          step={0.2}
                          value={selectedItem.seatDepth ?? 2.8}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, { seatDepth: Number(e.target.value) })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {/* 3. Primary L-Chaise Projection Length */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>L-Chaise Total Length</span>
                          <span className="font-mono-tech">{selectedItem.size[2].toFixed(1)}&apos;</span>
                        </div>
                        <input
                          type="range"
                          min={2.6}
                          max={12.0}
                          step={0.25}
                          value={selectedItem.size[2]}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              size: [selectedItem.size[0], selectedItem.size[1], Number(e.target.value)],
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {/* 4. Primary L-Chaise Width */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>L-Chaise Wing Width</span>
                          <span className="font-mono-tech">
                            {(selectedItem.chaiseWidth ?? 2.6).toFixed(1)}&apos;
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.8}
                          max={6.5}
                          step={0.2}
                          value={selectedItem.chaiseWidth ?? 2.6}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, { chaiseWidth: Number(e.target.value) })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {/* 5. Optional Opposite Wing (U-Sectional!) */}
                      <div className="space-y-0.5 pt-1 border-t border-[#2b221c]/15">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>Opposite Wing (U-Sectional)</span>
                          <span className="font-mono-tech">
                            {(selectedItem.rightChaiseLength ?? 0) <= (selectedItem.seatDepth ?? 2.8)
                              ? 'Off (L-Shape)'
                              : `${(selectedItem.rightChaiseLength ?? 0).toFixed(1)}'`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={12.0}
                          step={0.25}
                          value={selectedItem.rightChaiseLength ?? 0}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              rightChaiseLength: Number(e.target.value),
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>
                    </div>
                  ) : (
                    /* STANDARD / WINDOW / WALL / COUNTER / TALL FURNITURE DIMENSIONS */
                    <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                          {isWindow ? 'Window Size & Sill (ft)' : 'Dimensions (Feet)'}
                        </span>
                        {!isWindow && (
                          <button
                            onClick={() =>
                              updateItem(
                                selectedItem.id,
                                {
                                  size: [selectedItem.size[0], 7.5, selectedItem.size[2]],
                                  pos: [selectedItem.pos[0], 0, selectedItem.pos[2]],
                                },
                                true
                              )
                            }
                            className="px-2 py-0.5 rounded-md bg-[#2b221c] text-[#fffdf7] text-[10px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#d9653b]"
                          >
                            <Maximize2 className="w-2.5 h-2.5" />
                            <span>Floor-to-Ceiling (7.5&apos;)</span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>{isWindow ? 'Window Width' : 'Width / Length'}</span>
                          <span className="font-mono-tech">{selectedItem.size[0].toFixed(1)}&apos;</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={24}
                          step={0.25}
                          value={selectedItem.size[0]}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              size: [Number(e.target.value), selectedItem.size[1], selectedItem.size[2]],
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {!isWindow && (
                        <div className="space-y-0.5">
                          <div className="flex justify-between font-semibold text-[11px]">
                            <span>Depth / Thickness</span>
                            <span className="font-mono-tech">{selectedItem.size[2].toFixed(2)}&apos;</span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={16}
                            step={0.1}
                            value={selectedItem.size[2]}
                            onPointerDown={() => pushUndoSnapshot()}
                            onChange={(e) =>
                              updateItem(selectedItem.id, {
                                size: [selectedItem.size[0], selectedItem.size[1], Number(e.target.value)],
                              })
                            }
                            className="w-full storybook-slider"
                          />
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>
                            {isWindow
                              ? 'Window Height'
                              : isRetainingWall
                              ? 'Height A (High End)'
                              : 'Height'}
                          </span>
                          <span className="font-mono-tech">{selectedItem.size[1].toFixed(2)}&apos;</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={12.0}
                          step={0.1}
                          value={selectedItem.size[1]}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              size: [selectedItem.size[0], Number(e.target.value), selectedItem.size[2]],
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      {isRetainingWall && (
                        <div className="space-y-0.5 pt-1 border-t border-[#2b221c]/15">
                          <div className="flex items-center justify-between font-semibold text-[11px]">
                            <span>Height B (Slope End)</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateItem(
                                    selectedItem.id,
                                    { endHeight: selectedItem.size[1] },
                                    true
                                  )
                                }
                                className="text-[10px] underline text-[#d9653b] cursor-pointer"
                              >
                                Match Flat
                              </button>
                              <span className="font-mono-tech">
                                {(selectedItem.endHeight ?? selectedItem.size[1]).toFixed(2)}&apos;
                              </span>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={0.3}
                            max={12.0}
                            step={0.1}
                            value={selectedItem.endHeight ?? selectedItem.size[1]}
                            onPointerDown={() => pushUndoSnapshot()}
                            onChange={(e) =>
                              updateItem(selectedItem.id, {
                                endHeight: Number(e.target.value),
                              })
                            }
                            className="w-full storybook-slider"
                          />
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>Rotation Angle</span>
                          <span className="font-mono-tech">{Math.round(selectedItem.rotY)}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={((selectedItem.rotY + 540) % 360) - 180}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              rotY: Number(e.target.value),
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[11px]">
                          <span>{isWindow ? 'Sill Height off Floor' : 'Elevation off Floor'}</span>
                          <span className="font-mono-tech">{selectedItem.pos[1].toFixed(1)}&apos;</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={6.5}
                          step={0.2}
                          value={selectedItem.pos[1]}
                          onPointerDown={() => pushUndoSnapshot()}
                          onChange={(e) =>
                            updateItem(selectedItem.id, {
                              pos: [selectedItem.pos[0], Number(e.target.value), selectedItem.pos[2]],
                            })
                          }
                          className="w-full storybook-slider"
                        />
                      </div>
                    </div>
                  )}

                  {/* Position & Floor Assignment */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border border-[#2b221c]">
                      <div className="text-[10px] text-[#6e5d4f] font-bold">Floor Coords (X, Z)</div>
                      <div className="font-mono-tech font-semibold">
                        {selectedItem.pos[0].toFixed(1)}&apos;, {selectedItem.pos[2].toFixed(1)}&apos;
                      </div>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#f8f0df] border border-[#2b221c]">
                      <div className="text-[10px] text-[#6e5d4f] font-bold">Move to Floor</div>
                      <select
                        value={selectedItem.floor}
                        onChange={(e) => {
                          const fl = Number(e.target.value) as FloorLevel;
                          updateItem(selectedItem.id, { floor: fl }, true);
                          setActiveFloor(fl);
                        }}
                        className="w-full bg-transparent font-bold text-[11px] outline-none cursor-pointer"
                      >
                        <option value={2}>Level 2 • Main Floor</option>
                        <option value={3}>Level 3 • Upstairs</option>
                        <option value={1}>Level 1 • Garage</option>
                      </select>
                    </div>
                  </div>

                  {/* Color Swatches */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                      Finish &amp; Color
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {STORYBOOK_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          onClick={() => updateItem(selectedItem.id, { color: sw.hex }, true)}
                          title={sw.name}
                          className={`w-6 h-6 rounded-full border-[1.75px] cursor-pointer transition-transform ${
                            selectedItem.color.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#d9653b] scale-115 ring-2 ring-[#d9653b]/40'
                              : 'border-[#2b221c] hover:scale-105'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-6 text-center space-y-2 text-[#6e5d4f]">
                  <p className="font-bold text-[#2b221c]">Level {activeFloor} Ready</p>
                  <p className="leading-relaxed">
                    Every room on <strong>Level {activeFloor}</strong> is unlocked at once—click any
                    couch, window, door, wall, or counter to drag or resize it, or click{' '}
                    <strong>+</strong> on the left to add windows, doors, counters, or tall privacy
                    dividers.
                  </p>
                  <p className="text-[11px]">
                    Tip: Toggle <strong>Walls: Full (7.6&apos;)</strong> at the top when placing
                    windows on exterior walls!
                  </p>
                </div>
              )
            ) : (
              /* FLOOR ITEMS & OPTIONAL ROOM FLOOR-PAD ADJUSTER */
              <div className="space-y-3.5">
                {boundsRoom && (
                  <div className="p-3 rounded-xl bg-[#f8f0df] border border-[#2b221c] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                        Floor Zone Pad
                      </span>
                      <select
                        value={boundsRoom.id}
                        onChange={(e) => setSelectedRoomForBounds(e.target.value)}
                        className="px-2 py-0.5 rounded bg-[#fffdf7] border border-[#2b221c] font-bold text-[11px]"
                      >
                        {floorRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {(
                      [
                        { idx: 0, label: 'Left / East (X min)' },
                        { idx: 1, label: 'Right / West (X max)' },
                        { idx: 2, label: 'Rear / South (Z min)' },
                        { idx: 3, label: 'Front / North (Z max)' },
                      ] as const
                    ).map(({ idx, label }) => (
                      <div key={idx} className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium truncate">{label}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => {
                              const next = [...boundsRoom.bounds] as [number, number, number, number];
                              next[idx] = Math.round((next[idx] - 0.5) * 10) / 10;
                              updateRoomBounds(boundsRoom.id, next);
                            }}
                            className="px-2 py-0.5 rounded bg-[#fffdf7] border border-[#2b221c] font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <span className="font-mono-tech w-11 text-center font-semibold">
                            {boundsRoom.bounds[idx].toFixed(1)}&apos;
                          </span>
                          <button
                            onClick={() => {
                              const next = [...boundsRoom.bounds] as [number, number, number, number];
                              next[idx] = Math.round((next[idx] + 0.5) * 10) / 10;
                              updateRoomBounds(boundsRoom.id, next);
                            }}
                            className="px-2 py-0.5 rounded bg-[#fffdf7] border border-[#2b221c] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5d4f]">
                    All Level {activeFloor} Items ({floorItems.length})
                  </div>
                  <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
                    {floorItems.map((it) => (
                      <button
                        key={it.id}
                        onClick={() => {
                          selectItem(it.id);
                          setRightTab('item');
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-xl border border-[#2b221c] flex items-center justify-between text-left cursor-pointer ${
                          selectedItemId === it.id
                            ? 'bg-[#2b221c] text-[#fffdf7] font-bold'
                            : 'bg-[#f8f0df] hover:bg-[#efe3ca]'
                        }`}
                      >
                        <span className="truncate">{it.label}</span>
                        <span className="font-mono-tech text-[10px] opacity-75 shrink-0">
                          {it.size[0]}&apos;×{it.size[1]}&apos;h
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#2b221c]/20">
                  <button
                    onClick={() => {
                      if (confirmReset) {
                        resetActiveFloor();
                        setConfirmReset(false);
                      } else {
                        setConfirmReset(true);
                        setTimeout(() => setConfirmReset(false), 3500);
                      }
                    }}
                    className={`w-full py-1.5 rounded-xl font-bold flex items-center justify-center gap-1.5 border border-[#2b221c] cursor-pointer ${
                      confirmReset
                        ? 'bg-[#d9482b] text-white'
                        : 'bg-[#fffdf7] text-[#6e5d4f] hover:text-[#2b221c]'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {confirmReset
                        ? `Click again to reset Level ${activeFloor}`
                        : `Reset Level ${activeFloor} to Default`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
