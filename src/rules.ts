// Positions are continuous ground coordinates in distance units.
export const COLS = 11, ROWS = 9;
export type Direction = number; // radians, 0 = east, positive = clockwise
export type EnemyHabit = 'pursuer' | 'sentinel' | 'flanker' | 'charger';
export type BattleMode = 'practice' | 'challenge';
export type BattleOptions = { mode?: BattleMode; habit?: EnemyHabit; school?: School };
export const habitInfo: Record<EnemyHabit, { name: string; description: string }> = {
  pursuer: { name: '追击型', description: '主动接近，贴身进攻；可诱导他走进技能范围。' },
  sentinel: { name: '守势型', description: '远处守候，进入距离后防御或反击；试着引诱出招再绕侧。' },
  charger: { name: '蓄锋型', description: '举刀蓄力一回合，再沿锁定方向刺出重击。' },
  flanker: { name: '绕侧型', description: '从侧翼接近，再转身斩击。' },
};
export type Skill = 'crescent' | 'thrust' | 'heal';
export type Action = 'attack' | 'defend' | 'sweep' | Skill;
export type School = 'wind' | 'moon' | 'mirror';
export const schools: Record<School, { name: string; description: string }> = {
  wind: { name: '追风', description: '擦刃后的下一回合，可以移动后用一文字追击。' },
  moon: { name: '伏月', description: '格挡后的下一回合，可以移动后用半月斩反击，额外 +10 伤害。' },
  mirror: { name: '借镜', description: '本轮敌人误伤彼此且你未受伤，回复 8 体力和 1 气力。' },
};
export type Point = { x: number; y: number };
export type Fighter = Point & { habit?: EnemyHabit; charged?: boolean; sweepPhase?: 'windup' | 'release'; master?: boolean; id: string; name: string; hp: number; maxHp: number; energy: number; facing: Direction; defending: boolean; attack: number; move: number };
export type Plan = { windup?: boolean; sweepWindup?: boolean; destination: Point; facing: Direction; action: Action | null };
export type ArenaHazard = { offset: number };
export const hazardDamage = 12;
export type Battle = { hazard?: ArenaHazard; hazardHits?: { id: string; amount: number }[]; playerOrigin?: Point; playerTechniques?: { healsLeft: number; school?: School; riposte: boolean; flow?: boolean; crescentBonus: number; thrustBonus: number }; mode: BattleMode; practiceHabit: EnemyHabit; player: Fighter; enemies: Fighter[]; round: number; moved: boolean; planningStep: 'move' | 'facing' | 'action'; phase: 'planning' | 'moving' | 'resolving' | 'won' | 'lost' | 'draw'; playerPlan: Plan; enemyPlans: Record<string, Plan>; log: string[] };
export type MoveEvent = { id: string; from: Point; to: Point; facing: number };
export type ActionEvent = { heavyThrust?: true; id: string; action: Action; at: Point; facing: Direction; hits: { id: string; amount: number }[]; heal: number; energyCost: number; missed: boolean };
export const costs: Record<Skill, number> = { crescent: 3, thrust: 2, heal: 3 };
export const actionNames: Record<Action, string> = { attack: '斩击', defend: '防御', crescent: '半月斩', thrust: '一文字', heal: '调息', sweep: '破阵横扫' };
// Rendering and hit detection share these dimensions. Targets are tested by ground-center.
export const ranges = { attack: { radius: 1.6, halfAngle: Math.PI / 3 }, crescent: { radius: 1.5 }, sweep: { radius: 2.45 }, thrust: { length: 3, halfWidth: .3 } };
const EPS = 1e-8;
const point = (p: Point): Point => ({ x: p.x, y: p.y });
export function same(a: Point, b: Point) { return distance(a, b) <= EPS; }
export function inside(p: Point) { return Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= COLS - 1 && p.y >= 0 && p.y <= ROWS - 1; }
export function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function faceToward(a: Point, b: Point) { return Math.atan2(b.y - a.y, b.x - a.x); }
export function clampDestination(f: Fighter, p: Point): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return point(f);
  const bounded = { x: Math.max(0, Math.min(COLS - 1, p.x)), y: Math.max(0, Math.min(ROWS - 1, p.y)) };
  const d = distance(f, bounded), scale = d > f.move ? f.move / d : 1;
  return { x: f.x + (bounded.x - f.x) * scale, y: f.y + (bounded.y - f.y) * scale };
}
export function inAttackRange(f: Point & { facing: number }, target: Point, kind: Action): boolean {
  if (kind === 'heal' || kind === 'defend') return false;
  const dx = target.x - f.x, dy = target.y - f.y, d = Math.hypot(dx, dy);
  if (kind === 'crescent' || kind === 'sweep') return d <= ranges[kind].radius + EPS;
  // A coincident opponent is within the shape; self-immunity is enforced by identity.
  const forward = dx * Math.cos(f.facing) + dy * Math.sin(f.facing);
  if (kind === 'thrust') {
    const side = -dx * Math.sin(f.facing) + dy * Math.cos(f.facing);
    return forward >= -EPS && forward <= ranges.thrust.length + EPS && Math.abs(side) <= ranges.thrust.halfWidth + EPS;
  }
  return d <= ranges.attack.radius + EPS && (d <= EPS || forward / d >= Math.cos(ranges.attack.halfAngle) - EPS);
}
export function alive(b: Battle) { return b.enemies.filter(e => e.hp > 0); }
export function fighters(b: Battle) { return [b.player, ...b.enemies].filter(f => f.hp > 0); }
export function addLog(b: Battle, text: string) { b.log.unshift(text); b.log = b.log.slice(0, 60); }
export function gain(f: Fighter, n: number) { f.energy = Math.min(8, f.energy + n); }
export function previewPlayer(b: Battle): Fighter { return { ...b.player, ...b.playerPlan.destination, facing: b.playerPlan.facing }; }
export function movePlayer(b: Battle, p: Point) {
  if (b.phase !== 'planning' || b.planningStep !== 'move' || !inside(p) || distance(b.player, p) > b.player.move + EPS) return false;
  b.playerPlan.destination = point(p); b.playerPlan.facing = b.player.facing; b.playerPlan.action = null;
  b.moved = !same(b.player, p); return true;
}
export function finishMove(b: Battle) {
  if (b.phase !== 'planning' || b.planningStep !== 'move') return false;
  b.playerPlan.action = 'attack'; b.planningStep = b.moved ? 'facing' : 'action'; return true;
}
export function setFacing(b: Battle, angle: number) {
  if (b.phase !== 'planning' || b.planningStep !== 'facing' || !Number.isFinite(angle)) return false;
  b.playerPlan.facing = Math.atan2(Math.sin(angle), Math.cos(angle)); return true;
}
export function lockFacing(b: Battle) {
  if (b.phase !== 'planning' || b.planningStep !== 'facing') return false;
  b.playerPlan.action = 'attack'; b.planningStep = 'action'; return true;
}
export function editMove(b: Battle) {
  if (b.phase !== 'planning') return false;
  b.planningStep = 'move'; b.playerPlan.action = null; return true;
}
export function undoMove(b: Battle) {
  if (!editMove(b)) return false;
  b.playerPlan = { destination: point(b.player), facing: b.player.facing, action: null }; b.moved = false; return true;
}
export function movingSkill(battle: Battle): Skill | null {
  const techniques = battle.playerTechniques;
  if (techniques?.school === 'wind' && techniques.flow) return 'thrust';
  if (techniques?.school === 'moon' && techniques.riposte) return 'crescent';
  return null;
}

export function playerDamageBonus(battle: Battle, action: Action) {
  const techniques = battle.playerTechniques;
  if (!techniques || action === 'heal' || action === 'defend') return 0;
  const riposte = techniques.riposte && (action === 'attack' || action === 'crescent' && techniques.school === 'moon');
  return (techniques.flow ? 6 : 0) + (riposte ? 10 : 0)
    + (action === 'thrust' ? techniques.thrustBonus : action === 'crescent' ? techniques.crescentBonus : 0);
}

export function selectAction(b: Battle, action: Action): string | null {
  if (b.phase !== 'planning') return '正在结算，请稍候。';
  if (action === 'sweep') return '这是宗师的专属招式。';
  if ((b.moved || b.planningStep === 'facing') && (b.planningStep !== 'facing' || action !== movingSkill(b))) {
    return '移动后可斩击，或使用本回合开放的流派招式。';
  }
  if (action === 'heal' && b.playerTechniques?.healsLeft === 0) return '本场调息次数已用尽。';
  if (action in costs && b.player.energy < costs[action as Skill]) return '气力不足，可以防御蓄气。';
  b.playerPlan.action = action; b.planningStep = 'action'; return null;
}
export function planEnemies(b: Battle): Record<string, Plan> {
  const plans: Record<string, Plan> = {};
  for (const e of alive(b)) {
    if (e.habit === 'charger') {
      if (e.charged) {
        plans[e.id] = { destination: point(e), facing: e.facing, action: 'thrust' };
        continue;
      }
      if (inAttackRange(e, b.player, 'thrust')) {
        plans[e.id] = { destination: point(e), facing: e.facing, action: 'defend', windup: true };
        continue;
      }
    }
    if (e.sweepPhase) {
      plans[e.id] = e.sweepPhase === 'windup'
        ? { destination: point(e), facing: e.facing, action: 'defend', windup: true, sweepWindup: true }
        : { destination: point(e), facing: e.facing, action: 'sweep' };
      continue;
    }
    const enraged = e.master && e.hp * 2 <= e.maxHp;
    const guarding = e.habit === 'sentinel' && !enraged;
    const d = distance(e, b.player);
    if (guarding && (d > 2.6 || (inAttackRange(e, b.player, 'attack') && b.round % 3 === 1))) {
      plans[e.id] = { destination: point(e), facing: e.facing, action: 'defend' }; continue;
    }
    const preferred: Action = enraged ? (b.round % 2 ? 'crescent' : 'thrust') : guarding ? 'thrust' : e.habit === 'charger' ? 'attack' : e.id === 'ronin1' ? 'crescent' : e.id === 'ronin2' ? 'thrust' : 'attack';
    let action: Action = preferred in costs && e.energy < costs[preferred as Skill] ? 'attack' : preferred;
    if (!e.master && e.hp <= 18 && e.energy >= 3 && b.round % 2 === 0) action = 'heal';
    else if (e.energy < 2 && b.round % 3 === 0) action = 'defend';
    // Specials and defense are stationary for both sides. Approach using ordinary attacks.
    if (action !== 'attack' && (action === 'heal' || action === 'defend' || inAttackRange(e, b.player, action))) {
      plans[e.id] = { destination: point(e), facing: e.facing, action }; continue;
    }
    action = 'attack';
    const heading = faceToward(e, b.player);
    const approach = e.habit === 'flanker' && d > 1.65 ? heading + (e.x < b.player.x ? -.42 : .42) : heading;
    const travel = Math.min(e.move, Math.max(0, d - 1));
    let destination = travel > EPS ? clampDestination(e, { x: e.x + Math.cos(approach) * travel, y: e.y + Math.sin(approach) * travel }) : point(e);
    if (!inAttackRange(e, b.player, action) && same(destination, e)) {
      destination = clampDestination(e, { x: e.x + Math.cos(heading) * .25, y: e.y + Math.sin(heading) * .25 });
    }
    plans[e.id] = { destination, facing: same(e, destination) ? e.facing : faceToward(destination, b.player), action };
  }
  return plans;
}
export function createBattle(options: BattleOptions = {}): Battle {
  const mode = options.mode ?? 'challenge', practiceHabit = options.habit ?? 'pursuer';
  const player: Fighter = { id: 'player', name: '剑客', x: 5, y: 6, hp: 100, maxHp: 100, energy: 3, facing: -Math.PI / 2, defending: false, attack: 22, move: 3 };
  const b: Battle = { mode, practiceHabit, player, enemies: [
    { habit: 'pursuer', id: 'ronin1', name: '浪人·赤', x: 3, y: 2, hp: 52, maxHp: 52, energy: 3, facing: Math.PI / 2, defending: false, attack: 12, move: 2 },
    { habit: 'pursuer', id: 'ronin2', name: '浪人·玄', x: 7, y: 2, hp: 48, maxHp: 48, energy: 3, facing: Math.PI / 2, defending: false, attack: 10, move: 3 },
    { habit: 'sentinel', id: 'ronin3', name: '浪人·灰', x: 5, y: 1, hp: 44, maxHp: 44, energy: 3, facing: Math.PI / 2, defending: false, attack: 10, move: 2 },
  ], round: 1, moved: false, planningStep: 'move', phase: 'planning', playerPlan: { destination: point(player), facing: player.facing, action: null }, enemyPlans: {}, log: ['浪人已暗中定招。拖动转向即普攻；点击防御或技能，原地立即行动。'] };
  if (mode === 'practice') b.enemies = [{ ...b.enemies[0], x: 5, y: 2, hp: 72, maxHp: 72, move: 2.5, habit: practiceHabit, name: `教习·${habitInfo[practiceHabit].name.replace('型', '')}` }];
  if (options.school) {
    b.playerTechniques = { school: options.school, healsLeft: 2, riposte: false, crescentBonus: 0, thrustBonus: 0 };
  }
  b.enemyPlans = planEnemies(b); return b;
}
export function attackVictims(battle: Battle, actor: Fighter, action: Action, actors: Fighter[]) {
  return actors.filter(target => {
    if (target.id === actor.id) return false;
    if (actor.id !== 'player' && target.id !== 'player' && !battle.playerTechniques) return false;
    return inAttackRange(actor, target, action);
  });
}

export function forecast(battle: Battle) {
  const player = previewPlayer(battle);
  const enemies = alive(battle).map(enemy => {
    const plan = battle.enemyPlans[enemy.id];
    return { ...enemy, ...plan.destination, facing: plan.facing, action: plan.action ?? 'defend' };
  });
  return enemies.map(enemy => ({
    enemy,
    victims: attackVictims(battle, enemy, enemy.action, [player, ...enemies]),
  }));
}

export function commitRound(b: Battle): { ok: boolean; message?: string; moves: MoveEvent[] } {
  const fail = (message: string) => ({ ok: false, message, moves: [] });
  if (b.phase !== 'planning') return fail('本回合正在结算。');
  if (b.planningStep !== 'action') return fail('请先锁定朝向。');
  if (!b.playerPlan.action) return fail('请先选择本回合的招式。');
  const plans: Record<string, Plan> = { ...b.enemyPlans, player: b.playerPlan }, actors = fighters(b);
  // Validate every plan against the same starting snapshot, before any mutation.
  for (const f of actors) {
    const plan = plans[f.id];
    if (!plan || !inside(plan.destination) || distance(f, plan.destination) > f.move + EPS || !Number.isFinite(plan.facing)) return fail('移动计划超出范围。');
    if (plan.action === 'sweep' && (!f.master || f.sweepPhase !== 'release')) return fail('横扫尚未就绪。');
    const canMove = plan.action === 'attack' || (f.id === 'player' && plan.action !== null && plan.action === movingSkill(b));
    if (!canMove && !same(f, plan.destination)) return fail('这招需要原地施展。');
    if (same(f, plan.destination) && Math.abs(Math.atan2(Math.sin(plan.facing - f.facing), Math.cos(plan.facing - f.facing))) > EPS) return fail('原地出招不能改变朝向。');
    if (f.id === 'player' && plan.action === 'heal' && b.playerTechniques?.healsLeft === 0) return fail('本场调息次数已用尽。');
    if (plan.action && plan.action in costs && f.energy < costs[plan.action as Skill]) return fail('气力不足。');
  }
  const moves = actors.map(f => ({ id: f.id, from: point(f), to: point(plans[f.id].destination), facing: plans[f.id].facing }));
  b.playerOrigin = point(b.player);
  b.phase = 'moving'; addLog(b, `第 ${b.round} 回合：计划锁定，所有人同时移动。`);
  for (const f of actors) { const plan = plans[f.id]; Object.assign(f, plan.destination); f.facing = plan.facing; f.defending = false; }
  return { ok: true, moves };
}
export function hazardLane(battle: Battle, round = battle.round) {
  if (!battle.hazard || round < 2) return null;
  const sequence = battle.hazard.offset + round - 2;
  const axis = sequence % 2 === 0 ? 'x' : 'y';
  const center = (axis === 'x' ? [5, 2, 8] : [4, 6, 2])[Math.floor(sequence / 2) % 3];
  return { axis, center, halfWidth: .82 } as const;
}

export function inHazard(p: Point, lane: NonNullable<ReturnType<typeof hazardLane>>) {
  return Math.abs(p[lane.axis] - lane.center) <= lane.halfWidth + EPS;
}

export function resolveActions(b: Battle): ActionEvent[] {
  if (b.phase !== 'moving') return [];
  b.phase = 'resolving';
  const origin = b.playerOrigin ?? b.player;
  const actors = fighters(b), events: ActionEvent[] = [];
  const plans: Record<string, Plan> = { ...b.enemyPlans, player: b.playerPlan };
  for (const f of actors) {
    const action = plans[f.id]?.action ?? 'defend', energyCost = action in costs ? costs[action as Skill] : 0;
    f.energy -= energyCost;
    if (energyCost) addLog(b, `${f.name}施展${actionNames[action]}，消耗 ${energyCost} 气力。`);
    f.defending = action === 'defend' && !plans[f.id]?.windup; let heal = 0;
    if (action === 'heal') {
      if (f.id === 'player' && b.playerTechniques) b.playerTechniques.healsLeft--;
      heal = Math.min(30, f.maxHp - f.hp); f.hp += heal; addLog(b, `${f.name}调息，恢复 ${heal} 体力。`); }
    else if (plans[f.id]?.windup) {
      gain(f, 2);
      addLog(b, plans[f.id].sweepWindup ? `${f.name}蓄势。下回合横扫周围。` : `${f.name}举刀蓄力。下回合沿当前方向刺出重击。`);
    }
    else if (action === 'defend') { gain(f, 2); addLog(b, `${f.name}防御，伤害减半，气力 +2。`); }
    const heavyThrust = f.charged && action === 'thrust';
    events.push({ ...(heavyThrust ? { heavyThrust: true } as const : {}), id: f.id, action, at: point(f), facing: f.facing, hits: [], heal, energyCost, missed: false });
  }
  const damage = new Map<string, number>(), receivedHits = new Map<string, number>();
  for (const event of events) {
    if (event.action === 'heal' || event.action === 'defend') continue;
    const f = actors.find(a => a.id === event.id)!;
    const victims = attackVictims(b, f, event.action, actors);
    const player = f.id === 'player';
    const raw = event.action === 'sweep' ? 27 : event.action === 'attack' ? f.attack : event.action === 'crescent'
      ? (player ? 26 : 16) : (player ? 34 : 18);
    const empowered = raw + (player ? playerDamageBonus(b, event.action) : 0)
      + (event.heavyThrust ? 12 : 0)
      + (f.master && f.hp * 2 <= f.maxHp ? 5 : 0);
    event.missed = !victims.length;
    if (event.missed) addLog(b, `${f.name}的${actionNames[event.action]}落空，动作与消耗照常执行。`);
    for (const victim of victims) {
      const borrowed = f.id !== 'player' && victim.id !== 'player';
      const base = borrowed ? Math.ceil(empowered * .75) : empowered;
      const amount = victim.defending ? Math.ceil(base / 2) : base;
      if (borrowed) addLog(b, `借刀！${f.name}误伤${victim.name}。`);
      event.hits.push({ id: victim.id, amount }); damage.set(victim.id, (damage.get(victim.id) ?? 0) + amount); receivedHits.set(victim.id, (receivedHits.get(victim.id) ?? 0) + 1);
      addLog(b, `${f.name}${actionNames[event.action]}命中${victim.name}，造成 ${amount} 伤害${victim.defending ? '（防御）' : ''}。`);
    }
  }
  const lane = hazardLane(b);
  b.hazardHits = lane ? actors.filter(fighter => inHazard(fighter, lane)).map(fighter => ({
    id: fighter.id, amount: hazardDamage,
  })) : [];
  for (const hit of b.hazardHits) {
    damage.set(hit.id, (damage.get(hit.id) ?? 0) + hit.amount);
    addLog(b, `${actors.find(fighter => fighter.id === hit.id)!.name}踏入震带，受到 ${hit.amount} 伤害。`);
  }
  if (b.playerTechniques?.school === 'mirror' && !damage.has('player')
    && events.some(event => event.id !== 'player' && event.hits.some(hit => hit.id !== 'player'))) {
    b.player.hp = Math.min(b.player.maxHp, b.player.hp + 8);
    gain(b.player, 1);
    addLog(b, '借镜！借刀无伤，回复最多 8 体力，回 1 气。');
  }
  if (b.playerTechniques) {
    b.playerTechniques.riposte = b.player.defending && (receivedHits.get('player') ?? 0) > 0;
    if (b.playerTechniques.riposte) addLog(b, b.playerTechniques.school === 'moon' ? '格挡成功。下回合斩击和半月斩伤害 +10。' : '格挡成功。下回合斩击伤害 +10。');
    const dodged = b.moved && b.player.hp > 0 && !damage.has('player')
      && events.some(event => event.id !== 'player' && inAttackRange(
        { ...event.at, facing: event.facing }, origin, event.action,
      ));
    b.playerTechniques.flow = dodged;
    if (dodged) {
      gain(b.player, 1);
      addLog(b, '擦刃！额外回 1 气，下回合攻击伤害 +6。');
    }
  }
  for (const f of actors) {
    if (f.habit === 'charger') f.charged = Boolean(plans[f.id]?.windup);
    if (f.sweepPhase === 'windup' && plans[f.id]?.sweepWindup) f.sweepPhase = 'release';
    else if (plans[f.id]?.action === 'sweep') delete f.sweepPhase;
    const before = f.hp;
    f.hp = Math.max(0, f.hp - (damage.get(f.id) ?? 0));
    gain(f, 1 + (receivedHits.get(f.id) ?? 0));
    if (!f.hp) addLog(b, `${f.name}倒下。`);
    else if (f.master && before * 2 > f.maxHp && f.hp * 2 <= f.maxHp) {
      gain(f, 2);
      f.sweepPhase = 'windup';
      addLog(b, `${f.name}破除守势，准备横扫。横扫后改为主动追击。`);
    }
  }
  if (b.player.hp <= 0 && !alive(b).length) b.phase = 'draw';
  else if (b.player.hp <= 0) b.phase = 'lost';
  else if (!alive(b).length) b.phase = 'won';
  return events;
}
export function nextRound(b: Battle) {
  if (b.phase !== 'resolving') return;
  b.round++; b.phase = 'planning'; b.moved = false; b.planningStep = 'move'; fighters(b).forEach(f => f.defending = false);
  b.playerPlan = { destination: point(b.player), facing: b.player.facing, action: null }; b.enemyPlans = planEnemies(b);
}
