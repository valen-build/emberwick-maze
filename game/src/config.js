// Emberwick: every tunable number, colour and floor of the run lives here, so the rules read in
// one place. The maze is a block grid: odd (x, y) tiles are rooms, even ones are walls or the
// passages carved between rooms.

export const GAME_TITLE = 'EMBERWICK';
export const GAME_SUBTITLE = 'a candle-flame descent through the lightless warren';

/** Pixel size of one grid tile on screen. */
export const TILE = 42;
/** Logical canvas size; the canvas scales to fit the window but always draws at this size. */
export const VIEW_W = 1280;
export const VIEW_H = 800;

/** Seconds a single step takes to glide from one tile to the next. */
export const STEP_SECONDS = 0.085;
/** Fixed simulation step. */
export const TICK = 1 / 60;

/** Wax: the flame's fuel. Every step burns some; light radius follows how much is left. */
export const WAX_MAX = 100;
export const WAX_DROP = 28;
export const WAX_RESPAWN = 70;
export const LIGHT_MIN = 3;
/** Seconds added to the clock when the flame is snuffed. */
export const SNUFF_PENALTY = 15;
export const SPARKS_START = 3;

/** Tile kinds of the block grid. */
export const T_WALL = 0;
export const T_FLOOR = 1;
export const T_BEDROCK = 2;

/** Thing kinds that sit on floor tiles. */
export const ITEM_WAX = 'wax';
export const ITEM_PICK = 'pick';
export const ITEM_FLARE = 'flare';
export const ITEM_KEY = 'key';
export const ITEM_GATE = 'gate';
export const ITEM_POOL = 'pool';
export const ITEM_EXIT = 'exit';

/** The three rune colours keys and gates come in. */
export const RUNES = [
  { id: 'rose', name: 'Rose Rune', color: '#ff6f91', glow: 'rgba(255,111,145,' },
  { id: 'azure', name: 'Azure Rune', color: '#5ab8ff', glow: 'rgba(90,184,255,' },
  { id: 'moss', name: 'Moss Rune', color: '#9be15d', glow: 'rgba(155,225,93,' },
];

export const PALETTE = {
  void: '#07060c',
  floor: '#1d2230',
  floorAlt: '#20263a',
  floorLit: '#2b3247',
  wallTop: '#4a3c52',
  wallFace: '#2c2234',
  wallEdge: '#7a5f6e',
  bedrock: '#1a1420',
  trail: 'rgba(255,190,110,0.10)',
  flame: '#ffb347',
  flameCore: '#fff3c4',
  exit: '#7dfbe0',
  exitDeep: '#1fbfa0',
  wax: '#ffe39a',
  shade: '#8f6bff',
  hudInk: '#f5e9d7',
  hudDim: '#a8998d',
  hudPanel: 'rgba(14,11,20,0.82)',
  hudLine: 'rgba(255,200,140,0.22)',
  danger: '#ff5d5d',
  chalk: '#e8f0ff',
};

/**
 * The six floors of a run, each harder for a reason it names on its intro card: the maze grows,
 * the light shrinks, loops and hazards arrive, and gates force detours.
 * cols/rows count rooms; braid is the share of dead ends opened into loops.
 */
export const FLOORS = [
  { name: 'The Cellar', cols: 9, rows: 7, braid: 0.0, light: 8.2, burn: 0.3, wax: 2, picks: 0, flares: 0, keys: 0, shades: 0, pools: 0,
    twist: 'Find the Dawn Door. Every step burns wax: wander less, see more.' },
  { name: 'Root Tunnels', cols: 13, rows: 9, braid: 0.05, light: 7.6, burn: 0.34, wax: 3, picks: 1, flares: 0, keys: 0, shades: 0, pools: 0,
    twist: 'New: the Pick. Press E facing a wall to break straight through it.' },
  { name: 'Drip Galleries', cols: 17, rows: 11, braid: 0.08, light: 7.0, burn: 0.37, wax: 4, picks: 1, flares: 1, keys: 1, shades: 0, pools: 0,
    twist: 'New: Rune Gates bar the way. Find the matching rune key first.' },
  { name: 'Echo Halls', cols: 21, rows: 13, braid: 0.15, light: 6.5, burn: 0.4, wax: 5, picks: 1, flares: 1, keys: 1, shades: 2, pools: 0,
    twist: 'New: Shades drift the loops and drink your wax. A flare scatters them.' },
  { name: 'Hollow Deep', cols: 25, rows: 15, braid: 0.16, light: 6.0, burn: 0.42, wax: 6, picks: 2, flares: 1, keys: 2, shades: 3, pools: 2,
    twist: 'New: Mirror Pools link far corners. Step in to cross the warren.' },
  { name: 'The Kiln', cols: 29, rows: 17, braid: 0.13, light: 5.5, burn: 0.44, wax: 7, picks: 2, flares: 2, keys: 3, shades: 4, pools: 2,
    twist: 'The last floor: three gates, four shades, the least light. Reach the dawn.' },
];

/** Each floor's stone: wall top, wall face, lit edge and floor tint, so every depth looks its own. */
export const FLOOR_THEMES = [
  { wallTop: '#5a4636', wallFace: '#33261d', edge: '#9a7a5c', floor: '#221f24', floorAlt: '#262229', moss: null },
  { wallTop: '#3f4a33', wallFace: '#242b1d', edge: '#7f9662', floor: '#1d2220', floorAlt: '#202623', moss: '#5f7f3a' },
  { wallTop: '#3b4a5e', wallFace: '#212a38', edge: '#7b97b8', floor: '#1b2130', floorAlt: '#1e2536', moss: null },
  { wallTop: '#4d3d63', wallFace: '#2a2138', edge: '#9a82c4', floor: '#1d1b2b', floorAlt: '#211f31', moss: null },
  { wallTop: '#2f5052', wallFace: '#1a2e30', edge: '#6fb0a8', floor: '#18232a', floorAlt: '#1b272f', moss: '#3e8f7a' },
  { wallTop: '#6a3a32', wallFace: '#3a1d19', edge: '#d0805e', floor: '#241a1c', floorAlt: '#2a1d1f', moss: null },
];

/** localStorage key for best records. */
export const RECORD_KEY = 'emberwick.records.v1';
