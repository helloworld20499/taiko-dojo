import { createBattle, fighters, inside, planEnemies, inAttackRange, distance, habitInfo, schools, type ActionEvent, type MoveEvent, type Battle, type BattleMode, type EnemyHabit, type Point, type School } from './rules';

export type PracticeLayout = Record<string, Point & { facing?: number; hp?: number; energy?: number }>;

export function practiceLayout(battle: Battle): PracticeLayout {
  return Object.fromEntries(fighters(battle).map(({ id, x, y, facing, hp, energy }) => [id, { x, y, facing, hp, energy }]));
}

const inRange = (value: number | undefined, min: number, max: number) =>
  value === undefined || (Number.isInteger(value) && value >= min && value <= max);

function validLayout(battle: Battle, layout: PracticeLayout) {
  return fighters(battle).every(({ id, maxHp }) => {
    const slot = layout[id];
    return slot && inside(slot) && (slot.facing === undefined || Number.isFinite(slot.facing))
      && inRange(slot.hp, 1, maxHp) && inRange(slot.energy, 0, 8);
  });
}

export function applyPracticeLayout(battle: Battle, layout: PracticeLayout) {
  if (!validLayout(battle, layout)) return false;
  const units = fighters(battle);
  for (const unit of units) {
    const { x, y, facing, hp, energy } = layout[unit.id];
    unit.x = x;
    unit.y = y;
    if (facing !== undefined) unit.facing = facing;
    if (hp !== undefined) unit.hp = hp;
    if (energy !== undefined) unit.energy = energy;
  }
  battle.playerPlan.destination = { x: battle.player.x, y: battle.player.y };
  battle.playerPlan.facing = battle.player.facing;
  battle.enemyPlans = planEnemies(battle);
  return true;
}

export type PracticeSetup = {
  mode: BattleMode;
  habit: EnemyHabit;
  school?: School;
  layout: PracticeLayout;
};

const key = 'taiko-dojo.practice-layout.v1';

function decodeSetup(value: string): PracticeSetup | null {
  if (value.length > 768) return null;
  try {
    const [version, mode, habit, school, points] = JSON.parse(value);
    if ((version !== 1 && version !== 2 && version !== 3) || (mode !== 'practice' && mode !== 'challenge')
      || !['pursuer', 'sentinel', 'charger'].includes(habit)
      || !Object.hasOwn(habitInfo, habit) || (school !== null && !Object.hasOwn(schools, school))
      || !Array.isArray(points) || points.length !== (mode === 'practice' ? 2 : 4)
      || !points.every(point => Array.isArray(point) && point.length === (version === 1 ? 2 : version === 2 ? 3 : 5)
        && (version === 1 || point[2] === null || (Number.isFinite(point[2]) && Math.abs(point[2]) <= Math.PI * 2))
        && inside({ x: point[0], y: point[1] }))) return null;
    const layout = Object.fromEntries(points.map(([x, y, facing, hp, energy], index) => [
      index ? `ronin${index}` : 'player', { x, y, ...(facing == null ? {} : { facing }), ...(hp == null ? {} : { hp }), ...(energy == null ? {} : { energy }) },
    ]));
    return validLayout(createBattle({ mode, habit, school: school ?? undefined }), layout)
      ? { mode, habit, school: school ?? undefined, layout } : null;
  } catch { return null; }
}

function encodeSetup(setup: PracticeSetup) {
  const ids = setup.mode === 'practice' ? ['player', 'ronin1'] : ['player', 'ronin1', 'ronin2', 'ronin3'];
  return JSON.stringify([3, setup.mode, setup.habit, setup.school ?? null,
    ids.map(id => {
      const { x, y, facing, hp, energy } = setup.layout[id];
      return [x, y, facing ?? null, hp ?? null, energy ?? null];
    })]);
}

export function practiceSetupFromLink(url: URL) {
  return decodeSetup(url.searchParams.get('practice') ?? '');
}

export function practiceSetupLink(base: URL, setup: PracticeSetup) {
  const url = new URL(base);
  url.searchParams.delete('puzzle');
  url.searchParams.delete('slot');
  url.searchParams.set('practice', encodeSetup(setup));
  url.hash = '';
  return url;
}

export function loadPracticeSetup(storage?: Pick<Storage, 'getItem'>) {
  try { return decodeSetup((storage ?? localStorage).getItem(key) ?? ''); }
  catch { return null; }
}

export function savePracticeSetup(setup: PracticeSetup | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>) {
  try {
    const backend = storage ?? localStorage;
    if (setup) backend.setItem(key, encodeSetup(setup));
    else backend.removeItem(key);
    return true;
  } catch { return false; }
}

type PresetGoal = 'wind' | 'moon' | 'mirror';
export const practicePresets: { title: string; instruction: string; goal: PresetGoal; objective: string; setup: PracticeSetup }[] = [
  {
    title: '绕开重刺', goal: 'wind', objective: '闪过蓄锋重刺，触发擦刃',
    instruction: '先让蓄锋对手举刀。下一回合闪出刀路，触发追风。',
    setup: {
      mode: 'practice', habit: 'charger', school: 'wind',
      layout: { player: { x: 5, y: 6 }, ronin1: { x: 5, y: 4 } },
    },
  },
  {
    title: '残血反击', goal: 'moon', objective: '格挡后移动，用伏月半月斩命中',
    instruction: '只有 15 体力、0 气力。先防住贴身攻击，再用伏月反击。',
    setup: {
      mode: 'practice', habit: 'pursuer', school: 'moon',
      layout: { player: { x: 5, y: 6, hp: 15, energy: 0 }, ronin1: { x: 5, y: 5, hp: 32 } },
    },
  },
  {
    title: '借刀回春', goal: 'mirror', objective: '在自身无伤时借刀，触发借镜',
    instruction: '两名对手的刀围交叠。走出刀围，让借镜把误伤变成回复。',
    setup: {
      mode: 'challenge', habit: 'pursuer', school: 'mirror',
      layout: {
        player: { x: 5, y: 6, hp: 65 }, ronin1: { x: 4.4, y: 6, facing: 0 },
        ronin2: { x: 5.6, y: 6, facing: Math.PI }, ronin3: { x: 5, y: 1 },
      },
    },
  },
];

export function reachedPracticeGoal(goal: PresetGoal, before: Battle, after: Battle, moves: MoveEvent[], events: ActionEvent[]) {
  if (after.player.hp <= 0) return false;
  if (goal === 'wind') {
    const move = moves.find(entry => entry.id === 'player');
    return Boolean(move && after.playerTechniques?.flow && events.some(event =>
      event.heavyThrust && inAttackRange({ ...event.at, facing: event.facing }, move.from, event.action)));
  }
  if (goal === 'moon') {
    const move = moves.find(entry => entry.id === 'player');
    return Boolean(before.playerTechniques?.riposte && move && distance(move.from, move.to) > 1e-8
      && events.some(event => event.id === 'player' && event.action === 'crescent' && event.hits.length > 0));
  }
  return after.playerTechniques?.school === 'mirror'
    && !events.some(event => event.hits.some(hit => hit.id === 'player'))
    && !after.hazardHits?.some(hit => hit.id === 'player')
    && events.some(event => event.id !== 'player' && event.hits.some(hit => hit.id !== 'player'));
}
