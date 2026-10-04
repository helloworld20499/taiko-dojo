export const COLS = 11, ROWS = 9;
export type Direction = 'N' | 'E' | 'S' | 'W';
export type Skill = 'crescent' | 'thrust' | 'heal';
export type Action = 'attack' | 'defend' | Skill;
export type Point = { x: number; y: number };
export type Fighter = Point & { id: string; name: string; hp: number; maxHp: number; energy: number; facing: Direction; defending: boolean; attack: number; move: number };
export type Plan = { destination: Point; facing: Direction; action: Action | null };
export type Battle = { player: Fighter; enemies: Fighter[]; round: number; moved: boolean; phase: 'planning' | 'moving' | 'resolving' | 'won' | 'lost' | 'draw'; playerPlan: Plan; enemyPlans: Record<string, Plan>; log: string[] };
export type MoveEvent = { id: string; from: Point; planned: Point; to: Point; displaced: boolean };
export type ActionEvent = { id: string; action: Action; at: Point; facing: Direction; hits: { id: string; amount: number }[]; heal: number; energyCost: number; missed: boolean };
export const vectors: Record<Direction, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
export const costs: Record<Skill, number> = { crescent: 3, thrust: 2, heal: 3 };
// Extend this table when a future martial art explicitly affects the caster's cell.
export const actionTraits: Record<Action, { affectsOwnCell: boolean }> = {
  attack: { affectsOwnCell: false }, defend: { affectsOwnCell: false },
  crescent: { affectsOwnCell: false }, thrust: { affectsOwnCell: false }, heal: { affectsOwnCell: false },
};
export const actionNames: Record<Action, string> = { attack: '斩击', defend: '防御', crescent: '半月斩', thrust: '一文字', heal: '调息' };
const point = (p: Point): Point => ({ x: p.x, y: p.y });
export function same(a: Point, b: Point) { return a.x === b.x && a.y === b.y; }
export function inside(p: Point) { return Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x < COLS && p.y >= 0 && p.y < ROWS; }
export function distance(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
export function alive(b: Battle) { return b.enemies.filter(e => e.hp > 0); }
export function fighters(b: Battle) { return [b.player, ...b.enemies].filter(f => f.hp > 0); }
export function addLog(b: Battle, text: string) { b.log.unshift(text); b.log = b.log.slice(0, 60); }
export function gain(f: Fighter, n: number) { f.energy = Math.min(8, f.energy + n); }
export function reachable(f: Fighter): Point[] {
  // This room has no terrain obstacles. Occupied cells may be vacated simultaneously.
  const result: Point[] = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (distance(f, { x, y }) <= f.move && !same(f, { x, y })) result.push({ x, y });
  return result;
}
export function attackCells(f: Point & { facing: Direction }, kind: Action = 'attack'): Point[] {
  const v = vectors[f.facing], side = { x: -v.y, y: v.x }, cells: Point[] = [];
  if (kind === 'heal' || kind === 'defend') return [];
  if (kind === 'crescent') {
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y) cells.push({ x: f.x + x, y: f.y + y });
  } else if (kind === 'thrust') {
    for (let i = 1; i <= 3; i++) cells.push({ x: f.x + v.x * i, y: f.y + v.y * i });
  } else {
    for (let i = -1; i <= 1; i++) cells.push({ x: f.x + v.x + side.x * i, y: f.y + v.y + side.y * i });
  }
  if (actionTraits[kind].affectsOwnCell) cells.push(point(f));
  return cells.filter(inside);
}
export function faceToward(a: Point, b: Point): Direction { const dx = b.x - a.x, dy = b.y - a.y; return Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N'; }
export function previewPlayer(b: Battle): Fighter { return { ...b.player, ...b.playerPlan.destination, facing: b.playerPlan.facing }; }
export function movePlayer(b: Battle, p: Point) {
  if (b.phase !== 'planning' || !inside(p) || distance(b.player, p) > b.player.move) return false;
  b.playerPlan.destination = point(p); b.moved = !same(b.player, p); return true;
}
export function undoMove(b: Battle) { if (b.phase !== 'planning' || !b.moved) return false; b.playerPlan.destination = point(b.player); b.moved = false; return true; }
export function selectAction(b: Battle, action: Action): string | null {
  if (b.phase !== 'planning') return '正在结算，请稍候。';
  if (action in costs && b.player.energy < costs[action as Skill]) return '气力不足，可以规划防御蓄气。';
  b.playerPlan.action = action; return null;
}
export function planEnemies(b: Battle): Record<string, Plan> {
  const plans: Record<string, Plan> = {}, reserved: Point[] = [];
  for (const e of alive(b)) {
    const preferred: Action = e.id === 'ronin1' ? 'crescent' : e.id === 'ronin2' ? 'thrust' : 'attack';
    const kind = preferred in costs && e.energy < costs[preferred as Skill] ? 'attack' : preferred;
    const candidates = [point(e), ...reachable(e)];
    const score = (p: Point) => {
      const ghost = { ...p, facing: faceToward(p, b.player) };
      return (reserved.some(r => same(r, p)) ? 1000 : 0) + (attackCells(ghost, kind).some(c => same(c, b.player)) ? -100 : 0) + distance(p, b.player) * 10 + distance(p, e);
    };
    candidates.sort((a, c) => score(a) - score(c));
    const destination = candidates[0], facing = faceToward(destination, b.player);
    let action: Action = kind;
    if (e.hp <= 18 && e.energy >= 3 && b.round % 2 === 0) action = 'heal';
    else if (e.energy < 2 && b.round % 3 === 0) action = 'defend';
    plans[e.id] = { destination, facing, action }; reserved.push(destination);
  }
  return plans;
}
export function createBattle(): Battle {
  const player: Fighter = { id: 'player', name: '剑客', x: 5, y: 6, hp: 100, maxHp: 100, energy: 3, facing: 'N', defending: false, attack: 22, move: 3 };
  const b: Battle = { player, enemies: [
    { id: 'ronin1', name: '浪人·赤', x: 3, y: 2, hp: 52, maxHp: 52, energy: 3, facing: 'S', defending: false, attack: 12, move: 2 },
    { id: 'ronin2', name: '浪人·玄', x: 7, y: 2, hp: 48, maxHp: 48, energy: 3, facing: 'S', defending: false, attack: 10, move: 3 },
    { id: 'ronin3', name: '浪人·灰', x: 5, y: 1, hp: 44, maxHp: 44, energy: 3, facing: 'S', defending: false, attack: 10, move: 2 },
  ], round: 1, moved: false, phase: 'planning', playerPlan: { destination: point(player), facing: 'N', action: null }, enemyPlans: {}, log: ['三名浪人已暗中定招。规划走位与招式，再统一结算。'] };
  b.enemyPlans = planEnemies(b); return b;
}
export function commitRound(b: Battle): { ok: boolean; message?: string; moves: MoveEvent[] } {
  const fail = (message: string) => ({ ok: false, message, moves: [] });
  if (b.phase !== 'planning') return fail('本回合正在结算。');
  if (!b.playerPlan.action) return fail('请先选择本回合的招式。');
  if (b.playerPlan.action in costs && b.player.energy < costs[b.playerPlan.action as Skill]) return fail('气力不足。');
  const actors = fighters(b);
  const plans: Record<string, Plan> = { ...b.enemyPlans, player: b.playerPlan };
  // Resolve higher movement values first. Equal values may share a landing cell.
  // All choices use round-start origins; moving a fighter must not change another's allowance.
  const destinations = new Map<string, Point>();
  const occupied = new Map<string, number>();
  const key = (p: Point) => `${p.x},${p.y}`;
  const ordered = [...actors].sort((a, c) => c.move - a.move || a.id.localeCompare(c.id));
  for (const f of ordered) {
    const requested = point(plans[f.id]?.destination ?? f);
    const available = (p: Point) => inside(p) && distance(f, p) <= f.move && (occupied.get(key(p)) === undefined || occupied.get(key(p)) === f.move);
    let destination = requested;
    if (!available(requested)) {
      const options = [point(f), ...reachable(f)].filter(available);
      options.sort((a, c) => {
        const adjacent = (p: Point) => Math.max(Math.abs(p.x - requested.x), Math.abs(p.y - requested.y)) <= 1;
        return Number(adjacent(c)) - Number(adjacent(a)) || distance(a, requested) - distance(c, requested) || distance(f, a) - distance(f, c) || a.y - c.y || a.x - c.x;
      });
      // With the current four fighters there is always an available nearby cell.
      // If a future crowded map exhausts adjacent cells, use the nearest reachable cell.
      destination = options[0] ?? point(f);
    }
    destinations.set(f.id, destination); occupied.set(key(destination), f.move);
  }
  const moves = actors.map(f => { const planned = point(plans[f.id]?.destination ?? f), to = destinations.get(f.id)!; return { id: f.id, from: point(f), planned, to, displaced: !same(planned, to) }; });
  b.phase = 'moving'; addLog(b, `第 ${b.round} 回合：双方亮出计划，同时移动。`);
  for (const f of actors) {
    Object.assign(f, destinations.get(f.id)); f.facing = plans[f.id]?.facing ?? f.facing; f.defending = false;
    const move = moves.find(m => m.id === f.id)!;
    if (move.displaced) addLog(b, `${f.name}移动力 ${f.move}，争位后改落第 ${f.x + 1} 列、第 ${f.y + 1} 行，照常出招。`);
    else if (!same(move.from, f)) addLog(b, `${f.name}移动至第 ${f.x + 1} 列、第 ${f.y + 1} 行。`);
  }
  return { ok: true, moves };
}
export function resolveActions(b: Battle): ActionEvent[] {
  if (b.phase !== 'moving') return [];
  b.phase = 'resolving';
  const actors = fighters(b), events: ActionEvent[] = [];
  const plans: Record<string, Plan> = { ...b.enemyPlans, player: b.playerPlan };
  // Activate defense/healing first, then compute every attack from the same snapshot.
  // All living-at-resolution-start fighters complete their committed action, even
  // when another simultaneous strike will reduce their HP to zero.
  for (const f of actors) {
    const action = plans[f.id]?.action ?? 'defend';
    const energyCost = action in costs ? costs[action as Skill] : 0;
    f.energy -= energyCost;
    if (energyCost) addLog(b, `${f.name}施展${actionNames[action]}，消耗 ${energyCost} 气力。`);
    f.defending = action === 'defend';
    let heal = 0;
    if (action === 'heal') { heal = Math.min(30, f.maxHp - f.hp); f.hp += heal; addLog(b, `${f.name}调息，恢复 ${heal} 体力。`); }
    else if (action === 'defend') { gain(f, 2); addLog(b, `${f.name}架刀防御，气力 +2。`); }
    events.push({ id: f.id, action, at: point(f), facing: f.facing, hits: [], heal, energyCost, missed: false });
  }
  const damage = new Map<string, number>(), receivedHits = new Map<string, number>();
  for (const event of events) {
    if (event.action === 'heal' || event.action === 'defend') continue;
    const f = actors.find(a => a.id === event.id)!;
    const cells = attackCells(f, event.action);
    const opponents = f.id === 'player' ? actors.filter(a => a.id !== 'player') : [b.player];
    let victims = opponents.filter(o => cells.some(c => same(c, o)));
    if (event.action === 'attack') victims = victims.sort((a, c) => distance(f, a) - distance(f, c) || a.id.localeCompare(c.id)).slice(0, 1);
    const raw = event.action === 'attack' ? f.attack : event.action === 'crescent' ? (f.id === 'player' ? 26 : 16) : (f.id === 'player' ? 34 : 18);
    event.missed = !victims.length;
    if (event.missed) addLog(b, `${f.name}的${actionNames[event.action]}落空，招式照常消耗。`);
    for (const victim of victims) {
      const amount = victim.defending ? Math.ceil(raw / 2) : raw;
      event.hits.push({ id: victim.id, amount });
      damage.set(victim.id, (damage.get(victim.id) ?? 0) + amount);
      receivedHits.set(victim.id, (receivedHits.get(victim.id) ?? 0) + 1);
      addLog(b, `${f.name}${actionNames[event.action]}命中${victim.name}，造成 ${amount} 伤害${victim.defending ? '（防御）' : ''}。`);
    }
  }
  for (const f of actors) { f.hp = Math.max(0, f.hp - (damage.get(f.id) ?? 0)); gain(f, 1 + (receivedHits.get(f.id) ?? 0)); if (!f.hp) addLog(b, `${f.name}倒下。`); }
  if (b.player.hp <= 0 && !alive(b).length) b.phase = 'draw';
  else if (b.player.hp <= 0) b.phase = 'lost';
  else if (!alive(b).length) b.phase = 'won';
  return events;
}
export function nextRound(b: Battle) {
  if (b.phase !== 'resolving') return;
  b.round++; b.phase = 'planning'; b.moved = false; fighters(b).forEach(f => f.defending = false);
  b.playerPlan = { destination: point(b.player), facing: b.player.facing, action: null };
  b.enemyPlans = planEnemies(b);
}
