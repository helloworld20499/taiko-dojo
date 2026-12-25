import { createBattle, planEnemies, inAttackRange, type ActionEvent, type Battle, type Fighter, type EnemyHabit, type School } from './rules';

type Opponent = {
  name: string;
  x: number;
  y: number;
  hp: number;
  move: number;
  attack: number;
  habit: EnemyHabit;
};
type Bout = { venue: string; title: string; briefing: string; par: number; opponents: Opponent[] };

const fighter = (name: string, x: number, y: number, hp: number, move: number, attack: number,
  habit: EnemyHabit = 'pursuer'): Opponent => ({ name, x, y, hp, move, attack, habit });

export const bouts: Bout[] = [
  { venue: '河津 · 渡口道场', title: '初试木刀', par: 5, briefing: '教习会朝你上一轮的位置逼近。试着等他踏进刀围。', opponents: [fighter('渡口·阿守', 5, 2.6, 45, 2.2, 10)] },
  { venue: '河津 · 渡口道场', title: '门前守势', par: 6, briefing: '守势对手会等你进身。绕到侧面，再选出刀方向。', opponents: [fighter('教习·久作', 5, 2.8, 54, 2.3, 13, 'sentinel')] },
  { venue: '河津 · 渡口道场', title: '渡口双刀', par: 7, briefing: '让两名追击者撞进彼此的刀围，或用半月斩同时击中他们。', opponents: [fighter('渡客·赤', 3, 2.8, 39, 2.1, 10), fighter('渡客·玄', 7, 2.6, 43, 2.6, 11)] },
  { venue: '石岭 · 山门', title: '横山一式', par: 7, briefing: '一名剑客从侧翼切入。他的「绕侧」表示移动会偏离直线。', opponents: [fighter('山门·小夜', 3.2, 2.4, 68, 3, 15, 'flanker')] },
  { venue: '石岭 · 山门', title: '松门双阵', par: 8, briefing: '守门人会拖住你，另一人会从侧面逼近。先决定要拆哪一边。', opponents: [fighter('山门·阿桐', 4, 3.2, 55, 2.4, 13, 'sentinel'), fighter('山门·藤吾', 7, 2.6, 48, 2.8, 14, 'flanker')] },
  { venue: '石岭 · 山门', title: '师范的考校', par: 8, briefing: '宗真举刀蓄力时可以抢攻。下一回合他会沿锁定方向刺出重击。', opponents: [fighter('师范·宗真', 5, 2.4, 92, 2.9, 19, 'charger')] },
  { venue: '临川 · 会武场', title: '会武初阵', par: 8, briefing: '三人起手距离不同。开局选一条路，避免被三面同时夹住。', opponents: [fighter('会武·青木', 2.2, 2.7, 44, 2.3, 12), fighter('会武·小春', 5, 1.9, 48, 2.1, 13, 'sentinel'), fighter('会武·源', 7.9, 3.4, 47, 2.7, 12, 'flanker')] },
  { venue: '临川 · 会武场', title: '细雪双刃', par: 9, briefing: '两名对手从相反方向包抄。用移动拉开两人的出招时机。', opponents: [fighter('细雪·夕', 3.1, 3.2, 62, 3.1, 15, 'flanker'), fighter('细雪·凛', 7, 2.7, 60, 2.9, 15, 'flanker')] },
  { venue: '临川 · 会武场', title: '三门会武', par: 10, briefing: '三种剑路同台。围攻时，防御回气能给半月斩创造机会。', opponents: [fighter('渡口·潮', 2.8, 2.5, 53, 2.6, 15), fighter('石岭·不动', 5, 2, 66, 2.6, 16, 'sentinel'), fighter('临川·风', 7.3, 2.9, 53, 3, 15, 'flanker')] },
  { venue: '无心道场 · 本堂', title: '一间道场', par: 11, briefing: '宗师带弟子登场。真澄半血破势，先蓄势再横扫。观察紫色范围，决定撤开或抢攻。', opponents: [fighter('无心·真澄', 5, 2.8, 112, 3.1, 21, 'sentinel'), fighter('门下·千代', 2.2, 3.8, 56, 3, 16, 'flanker'), fighter('门下·隼人', 8.1, 3.1, 56, 2.7, 16)] },
];

const studies = [
  [{ id: 'edge', name: '磨刃', description: '斩击伤害 +5' }, { id: 'stance', name: '扎根', description: '体力上限 +20' }],
  [{ id: 'step', name: '轻身', description: '移动距离 +0.5' }, { id: 'breath', name: '纳气', description: '开场气力 +2' }],
  [{ id: 'moon', name: '满月', description: '半月斩伤害 +8' }, { id: 'needle', name: '穿云', description: '一文字伤害 +10' }],
] as const;
type Study = typeof studies[number][number]['id'];
const feats = [
  '一文字命中一次',
  '成功格挡一次攻击',
  '一次半月斩命中两人',
  '移动斩击命中且当回合未受伤',
  '反击斩命中一次',
  '侧移躲过宗真的重刺，再赢下试合',
  '一次攻击同时命中两人',
  '无调息取胜',
  '一次半月斩命中两人',
  '剩余至少四分之三体力取胜',
];
export const boutFeat = (index: number) => feats[index];

export type BoutStats = {
  thrust: boolean;
  avoidedHeavyThrust: boolean;
  guard: boolean;
  crescentPair: boolean;
  safeMovingHit: boolean;
  riposte: boolean;
  multiHit: boolean;
  healed: boolean;
};

export function earnsFeat(index: number, stats: BoutStats, hp: number, maxHp: number) {
  return [stats.thrust, stats.guard, stats.crescentPair, stats.safeMovingHit, stats.riposte,
    stats.avoidedHeavyThrust, stats.multiHit, !stats.healed, stats.crescentPair, hp * 4 >= maxHp * 3][index];
}

export function avoidedHeavyThrust(battle: Battle, events: ActionEvent[]) {
  const origin = battle.playerOrigin;
  if (!battle.moved || !origin || battle.hazardHits?.some(hit => hit.id === 'player')
    || events.some(event => event.hits.some(hit => hit.id === 'player'))) return false;
  return events.some(event => event.id !== 'player' && event.heavyThrust
    && inAttackRange({ ...event.at, facing: event.facing }, origin, event.action));
}

type Record = { rounds: number; stars: number; feat?: true };
export type Journey = { records: Record[]; training: Study[] };
const saveKey = 'taiko-dojo.journey.v1';
const thresholds = [2, 5, 8];

export function loadJourney(): Journey {
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey) ?? 'null');
    if (Array.isArray(saved?.records) && Array.isArray(saved?.training)) {
      const records: Record[] = [];
      for (const entry of saved.records.slice(0, bouts.length)) {
        if (!Number.isInteger(entry?.rounds) || entry.rounds < 1 || ![1, 2, 3].includes(entry.stars)) break;
        records.push({ rounds: entry.rounds, stars: entry.stars, ...(entry.feat === true ? { feat: true } : {}) });
      }
      const training: Study[] = [];
      for (const [index, id] of saved.training.slice(0, studies.length).entries()) {
        if (records.length < thresholds[index] || !studies[index].some(option => option.id === id)) break;
        training.push(id);
      }
      return { records, training };
    }
  } catch { /* Storage can be unavailable in private browsing or local previews. */ }
  return { records: [], training: [] };
}

export function saveJourney(journey: Journey) {
  try { localStorage.setItem(saveKey, JSON.stringify(journey)); return true; }
  catch { return false; }
}

export function availableStudy(journey: Journey) {
  return journey.records.length >= thresholds[journey.training.length] ? studies[journey.training.length] : undefined;
}

export function unlockedBout(journey: Journey) {
  return Math.min(journey.records.length, bouts.length - 1);
}

export function createBout(index: number, journey: Journey) {
  const battle = createBattle();
  const trained = (id: Study) => journey.training.includes(id);
  const player = battle.player;
  if (trained('edge')) player.attack += 5;
  if (trained('stance')) player.hp = player.maxHp += 20;
  if (trained('step')) player.move += .5;
  if (trained('breath')) player.energy += 2;
  battle.playerTechniques = {
    healsLeft: 2,
    riposte: false,
    crescentBonus: trained('moon') ? 8 : 0,
    thrustBonus: trained('needle') ? 10 : 0,
  };
  battle.enemies = bouts[index].opponents.map((enemy, i): Fighter => ({
    ...enemy, maxHp: enemy.hp, master: index === bouts.length - 1 && i === 0, id: `ronin${i + 1}`, energy: 3,
    facing: Math.atan2(player.y - enemy.y, player.x - enemy.x), defending: false,
  }));
  battle.log = ['敌人已定招。读招开启时，可以从头顶标签观察本轮意图。'];
  battle.enemyPlans = planEnemies(battle);
  return battle;
}

export function awardBout(journey: Journey, index: number, rounds: number, hp: number, maxHp: number, feat = false) {
  const stars = 1 + Number(rounds <= bouts[index].par) + Number(hp * 2 >= maxHp);
  const best = journey.records[index];
  journey.records[index] = { rounds: Math.min(best?.rounds ?? rounds, rounds), stars: Math.max(best?.stars ?? 0, stars), ...(feat || best?.feat ? { feat: true } : {}) };
  return stars;
}

export const gauntletLength = 6;
const gauntletPools = [[0, 1], [2, 3], [4, 5], [6, 7], [7, 8], [9]];

export function gauntletBout(seed: number, leg: number) {
  const pool = gauntletPools[leg];
  return pool[(seed >>> (leg * 3)) % pool.length];
}

export type GauntletRoute = { bout: number; fierce: boolean; reward: GauntletReward };

export function routeOffer(seed: number, leg: number, visited: readonly number[]): GauntletRoute[] {
  const nextLeg = leg + 1;
  const pool = gauntletPools[nextLeg].filter(index => !visited.includes(index));
  const [recovery, ...upgrades] = rewardOffer(seed, leg);
  if (nextLeg === gauntletLength - 1) {
    return [recovery, ...upgrades].map(reward => ({ bout: pool[0], fierce: false, reward }));
  }
  const preferred = gauntletBout(seed, nextLeg);
  const safe = pool.includes(preferred) ? preferred : pool[0];
  const alternate = pool.find(index => index !== safe) ?? safe;
  return [
    { bout: safe, fierce: false, reward: recovery },
    { bout: alternate, fierce: false, reward: upgrades[0] },
    { bout: alternate, fierce: true, reward: upgrades[1] },
  ];
}

function gauntletTraining(seed: number) {
  return studies.map((pair, index) => pair[(seed >> index) & 1]);
}

export function gauntletLoadout(seed: number) {
  return gauntletTraining(seed).map(study => study.name).join('、');
}

export function createGauntletBattle(seed: number, leg: number, carry: { hp: number; energy: number } | null, rewards: GauntletReward[] = [], school?: School, route?: GauntletRoute) {
  const index = route?.bout ?? gauntletBout(seed, leg);
  const training = gauntletTraining(seed).map(study => study.id);
  const battle = createBout(index, { records: [], training });
  battle.playerTechniques!.school = school;
  if (route?.fierce) {
    battle.hazard = { offset: (seed >>> (leg * 3)) % 6 };
    for (const enemy of battle.enemies) {
      enemy.hp = enemy.maxHp += 10;
      enemy.attack += 3;
    }
    battle.enemyPlans = planEnemies(battle);
  }
  for (const reward of rewards) {
    if (reward === 'forge') battle.player.attack += 4;
    else if (reward === 'arc') battle.playerTechniques!.crescentBonus += 7;
    else if (reward === 'point') battle.playerTechniques!.thrustBonus += 8;
    else if (reward === 'stride') battle.player.move += .35;
  }
  if (carry) {
    battle.player.hp = Math.min(battle.player.maxHp, carry.hp + 26);
    battle.player.energy = Math.min(8, carry.energy + 1 + rewards.filter(reward => reward === 'reserve').length);
  }
  return battle;
}

const recordKey = 'taiko-dojo.gauntlet.best.v5';
export function gauntletBest(rounds?: number) {
  try {
    const value = Number(localStorage.getItem(recordKey));
    const best = Number.isInteger(value) && value > 0 ? value : 0;
    if (rounds && (!best || rounds < best)) {
      localStorage.setItem(recordKey, String(rounds));
      return rounds;
    }
    return best;
  } catch { return 0; }
}

export const gauntletRewards = {
  spring: { name: '回春', description: '额外回复 30 体力；立即生效' },
  forge: { name: '铸锋', description: '此后斩击 +4 伤害' },
  reserve: { name: '藏气', description: '以后每场开始时额外回 1 气' },
  arc: { name: '月轮', description: '此后半月斩 +7 伤害' },
  point: { name: '针芒', description: '此后一文字 +8 伤害' },
  stride: { name: '疾步', description: '此后移动距离 +0.35' },
} as const;
export type GauntletReward = keyof typeof gauntletRewards;

export function rewardOffer(seed: number, leg: number): GauntletReward[] {
  const options = Object.keys(gauntletRewards) as GauntletReward[];
  const choices: GauntletReward[] = ['spring'];
  for (let roll = 0; choices.length < 3; roll++) {
    const index = 1 + ((seed >>> (leg * 4)) + leg * 7 + roll * 3) % (options.length - 1);
    const option = options[index];
    if (!choices.includes(option)) choices.push(option);
  }
  return choices;
}
