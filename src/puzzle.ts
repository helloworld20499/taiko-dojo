import { createBout } from './journey';
import { faceToward, hazardDamage, hazardLane, type Action, type ActionEvent, type Battle, type Fighter, type Point } from './rules';

export function puzzleDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

const originals = [
  { title: '双锋相向', instruction: '一回合内让两名对手互相击倒，并且自己毫发无伤。' },
  { title: '一线穿阵', instruction: '一回合内用一文字同时击倒两人。' },
  { title: '擦肩回刃', instruction: '一回合内闪过本会命中的斩击，并用移动斩击击倒对手。' },
];

const alternatives = [
  { title: '借地破阵', instruction: '一回合内让震带击倒对手，自己不受任何伤害。' },
  { title: '满月三影', instruction: '一回合内用半月斩击倒三人。' },
  { title: '一息守关', instruction: '只剩 15 体力。原地挡住对手的一击并活下来。' },
  { title: '逆锋一线', instruction: '你已擦刃。侧移躲过蓄锋重刺，再用追风的一文字击倒对手。' },
];

const calendarDay = (date: string) => Math.floor(Date.parse(date) / 86_400_000) || 0;
const variant = (date: string) => ((calendarDay(date) % 2) + 2) % 2;
export const dailyPuzzles = (date: string) => variant(date) ? alternatives : originals;

type Setup = { player: Point; enemies: (Point & { face: Point; hp: number; action: 'attack' | 'defend' | 'thrust' })[] };

const setups: Setup[] = [
  { player: { x: 5, y: 4 }, enemies: [
    { x: 4.4, y: 4, face: { x: 6, y: 4 }, hp: 24, action: 'attack' },
    { x: 5.6, y: 4, face: { x: 4, y: 4 }, hp: 24, action: 'attack' },
  ] },
  { player: { x: 5, y: 5.8 }, enemies: [
    { x: 5, y: 4, face: { x: 5, y: 6 }, hp: 17, action: 'defend' },
    { x: 5, y: 3.2, face: { x: 5, y: 6 }, hp: 18, action: 'attack' },
  ] },
  { player: { x: 5, y: 4 }, enemies: [
    { x: 5, y: 2.8, face: { x: 5, y: 4 }, hp: 22, action: 'attack' },
  ] },
];

const alternateSetups: Setup[] = [
  { player: { x: 5, y: 4 }, enemies: [
    { x: 5, y: 3.2, face: { x: 5, y: 5 }, hp: hazardDamage, action: 'attack' },
  ] },
  { player: { x: 5, y: 4 }, enemies: [
    { x: 4.1, y: 4, face: { x: 5, y: 4 }, hp: 13, action: 'defend' },
    { x: 5.9, y: 4, face: { x: 5, y: 4 }, hp: 13, action: 'defend' },
    { x: 5, y: 5, face: { x: 5, y: 4 }, hp: 13, action: 'defend' },
  ] },
  { player: { x: 5, y: 4 }, enemies: [
    { x: 5, y: 3, face: { x: 5, y: 4 }, hp: 45, action: 'attack' },
  ] },
  { player: { x: 5, y: 4 }, enemies: [
    { x: 5, y: 2.2, face: { x: 5, y: 4 }, hp: 38, action: 'thrust' },
  ] },
];

export function createPuzzle(index: number, date: string): Battle {
  const battle = createBout(0, { records: [], training: [] });
  const alternate = variant(date) === 1;
  const setup = (alternate ? alternateSetups : setups)[index];
  const day = calendarDay(date) + 86_400;
  const groundTrial = alternate && index === 0;
  const chargedTrial = alternate && index === 3;
  const angle = groundTrial ? Math.floor(day / 2) % 4 * Math.PI / 2 : ((day + index) % 8) * Math.PI / 4;
  const spread = groundTrial ? 0 : ((day % 3) - 1) * .07;
  const transform = (p: Point) => ({
    x: 5 + (p.x - 5) * Math.cos(angle) - (p.y - 4) * Math.sin(angle),
    y: 4 + (p.x - 5) * Math.sin(angle) + (p.y - 4) * Math.cos(angle),
  });
  const player = { ...battle.player, ...transform(setup.player), facing: angle - Math.PI / 2 };
  const enemyPositions = setup.enemies.map((entry, i) => {
    const shifted = { x: entry.x + (index === 1 ? 0 : spread * (i % 2 ? -1 : 1)), y: entry.y + spread };
    return { ...transform(shifted), facing: faceToward(transform(shifted), transform(entry.face)) };
  });
  const enemies = setup.enemies.map((entry, i): Fighter => ({
    ...battle.enemies[0], ...enemyPositions[i], id: `ronin${i + 1}`, name: i ? '试合·玄' : '试合·赤',
    ...(chargedTrial ? { habit: 'charger' as const, charged: true } : {}),
    hp: entry.hp, maxHp: entry.hp, attack: alternate && index === 2 ? 24 : 32,
  }));
  if (groundTrial) {
    battle.round = 2;
    battle.hazard = { offset: Math.floor(day / 2) % 2 };
  }
  if (alternate && index === 2) player.hp = 15;
  if (chargedTrial) Object.assign(battle.playerTechniques!, { school: 'wind', flow: true });
  battle.player = player;
  battle.enemies = enemies;
  battle.playerPlan = { destination: transform(setup.player), facing: player.facing, action: null };
  battle.enemyPlans = Object.fromEntries(enemies.map((enemy, i) => [
    enemy.id, { destination: { x: enemy.x, y: enemy.y }, facing: enemy.facing, action: setup.enemies[i].action },
  ]));
  battle.log = [dailyPuzzles(date)[index].instruction];
  return battle;
}

export function puzzleGuide(index: number, date: string, battle: Battle): {
  clue: string; instruction: string; action: Action; destination?: Point; aim?: Point;
} {
  const [enemy] = battle.enemies;
  if (variant(date)) {
    if (index === 0) {
      const lane = hazardLane(battle)!;
      const destination = { x: 5, y: 4, [lane.axis]: lane.center + 2 };
      return {
        clue: '紫色区域只看最后站在哪。对手正停在震带里。',
        instruction: '走到绿色标记，再朝箭头方向出刀，把对手留给震带。',
        action: 'attack', destination, aim: { ...destination, [lane.axis]: lane.center + 3 },
      };
    }
    if (index === 1) return {
      clue: '三个对手分散在你身边。找一招不受朝向限制的攻击。',
      instruction: '留在原地使用半月斩。即使对手防御，剩余体力也挡不住。',
      action: 'crescent',
    };
    if (index === 3) {
      const angle = enemy.facing + Math.PI / 2;
      return {
        clue: '重刺的刀路很窄。追风在擦刃后可以移动接一文字。',
        instruction: '走到绿色标记，切换为一文字，再沿箭头刺向对手。',
        action: 'thrust',
        destination: { x: battle.player.x + Math.cos(angle), y: battle.player.y + Math.sin(angle) },
        aim: enemy,
      };
    }
    return {
      clue: '对手这一刀会打出 24 点伤害，防御可以减半。',
      instruction: '保持原位，选择防御。',
      action: 'defend',
    };
  }
  if (index === 0) {
    const angle = enemy.facing + Math.PI / 2;
    return {
      clue: '两把刀已经指向彼此。你只需要离开交叠的刀围。',
      instruction: '走到绿色标记，再朝箭头方向出刀，让两名对手互相击倒。',
      action: 'attack', destination: { x: 5 + 1.9 * Math.cos(angle), y: 4 + 1.9 * Math.sin(angle) },
      aim: { x: 5, y: 4 },
    };
  }
  if (index === 1) return {
    clue: '两名对手与你在同一条线上，近处的人正在防御。',
    instruction: '留在原地使用一文字，刀会穿过近处的对手。',
    action: 'thrust',
  };
  const angle = enemy.facing + Math.PI / 2;
  return {
    clue: '绕到对手侧面，既能躲过原来瞄准你的刀，也能留在斩击距离内。',
    instruction: '走到绿色标记，朝箭头所指的对手出刀。',
    action: 'attack', destination: { x: enemy.x + Math.cos(angle), y: enemy.y + Math.sin(angle) },
    aim: enemy,
  };
}

export function puzzleResult(index: number, date: string, battle: Battle, events: ActionEvent[]) {
  const player = events.find(event => event.id === 'player');
  const noDamage = !events.some(event => event.hits.some(hit => hit.id === 'player'))
    && !battle.hazardHits?.some(hit => hit.id === 'player');
  const won = battle.phase === 'won';
  const condition = (label: string, met: boolean) => ({ label, met });
  if (variant(date)) {
    if (index === 0) return [
      condition('自身毫发无伤', noDamage),
      condition('由震带击倒对手', won && Boolean(battle.hazardHits?.some(hit => hit.id !== 'player'))
        && !player?.hits.length),
    ];
    if (index === 1) return [
      condition('使用半月斩', player?.action === 'crescent'),
      condition('击倒三名对手', won && player?.hits.length === 3),
    ];
    if (index === 3) return [
      condition('侧移闪过重刺', noDamage && battle.playerTechniques?.flow === true),
      condition('用移动一文字击倒对手', won && battle.moved && player?.action === 'thrust' && player.hits.length === 1),
    ];
    return [
      condition('原地防御并挡住一刀', player?.action === 'defend' && Boolean(battle.playerTechniques?.riposte)),
      condition('回合结束仍有体力', battle.player.hp > 0),
    ];
  }
  if (index === 0) return [
    condition('自身毫发无伤', noDamage),
    condition('两名对手互相击倒', won && !player?.hits.length && events
      .filter(event => event.id !== 'player' && event.hits.some(hit => hit.id !== 'player')).length === 2),
  ];
  if (index === 1) return [
    condition('使用一文字', player?.action === 'thrust'),
    condition('击倒两名对手', won && player?.hits.length === 2),
  ];
  return [
    condition('擦刃躲过原位的攻击', battle.playerTechniques?.flow === true),
    condition('用移动斩击击倒对手', won && battle.moved && player?.action === 'attack' && player.hits.length === 1),
  ];
}

export function recentPuzzleDates(now = new Date()) {
  return Array.from({ length: 7 }, (_, offset) =>
    puzzleDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12)));
}

const archiveKey = 'taiko-dojo.puzzle.v3';
type PuzzleStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function puzzleMedals(date: string, award?: number, storage?: PuzzleStorage, now = new Date()) {
  const dates = recentPuzzleDates(now);
  if (!dates.includes(date)) return 0;
  let mask = 0;
  try {
    const backend = storage ?? localStorage;
    const parse = (key: string) => {
      try { return JSON.parse(backend.getItem(key) ?? 'null'); }
      catch { return null; }
    };
    const current = parse(archiveKey);
    const previous = parse('taiko-dojo.puzzle.v2');
    const legacy = parse('taiko-dojo.puzzle.v1');
    const valid = (value: unknown): value is number =>
      typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 15;
    const archive = Object.fromEntries(dates.map(day => {
      const saved = current?.[day];
      const old = previous?.date === day ? previous.mask
        : legacy?.date === day && !variant(day) ? legacy.mask : 0;
      return [day, valid(saved) ? saved : valid(old) ? old : 0];
    }));
    mask = archive[date];
    if (award === undefined || !Number.isInteger(award) || award < 0 || award >= dailyPuzzles(date).length) return mask;
    mask |= 1 << award;
    archive[date] = mask;
    backend.setItem(archiveKey, JSON.stringify(archive));
    return mask;
  } catch { return mask | (award !== undefined && Number.isInteger(award) && award >= 0 && award < dailyPuzzles(date).length ? 1 << award : 0); }
}

export function puzzleFromLink(url: URL) {
  const day = url.searchParams.get('puzzle');
  const slot = url.searchParams.get('slot');
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !slot || !/^[1-4]$/.test(slot)) return null;
  const timestamp = Date.parse(day);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day) return null;
  if (day < '2000-01-01' || day > '2099-12-31') return null;
  const index = Number(slot) - 1;
  return index < dailyPuzzles(day).length ? { day, index } : null;
}

export function puzzleLink(base: URL, day: string, index: number) {
  const url = new URL(base);
  url.searchParams.delete('practice');
  url.searchParams.set('puzzle', day);
  url.searchParams.set('slot', String(index + 1));
  url.hash = '';
  return url;
}
