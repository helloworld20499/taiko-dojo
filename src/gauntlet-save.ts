import { bouts, gauntletBout, gauntletLength, gauntletRewards, routeOffer, type GauntletReward, type GauntletRoute } from './journey';
import { actionNames, inside, schools, type ActionEvent, type Battle, type MoveEvent, type School } from './rules';

export type GauntletRun = {
  seed: number;
  school?: School;
  leg: number;
  visited: number[];
  route?: GauntletRoute;
  rounds: number;
  rewards: GauntletReward[];
  carry: { hp: number; energy: number } | null;
};

export type GauntletCheckpoint = {
  run: GauntletRun;
  battle: Battle;
  events: ActionEvent[];
  moves: MoveEvent[];
  summary: string;
};

const key = 'taiko-dojo.gauntlet.checkpoint.v1';
const integer = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

function validFighter(fighter: Battle['player']) {
  return fighter && inside(fighter) && Number.isFinite(fighter.facing)
    && integer(fighter.maxHp, 1, 999) && integer(fighter.hp, 0, fighter.maxHp)
    && integer(fighter.energy, 0, 8) && Number.isFinite(fighter.move) && fighter.move > 0
    && integer(fighter.attack, 1, 999) && typeof fighter.name === 'string';
}

function validPlan(plan: Battle['playerPlan']) {
  return plan && plan.destination && inside(plan.destination) && Number.isFinite(plan.facing)
    && (plan.action === null || Object.hasOwn(actionNames, plan.action));
}

export function loadGauntlet(storage?: Pick<Storage, 'getItem'>): GauntletCheckpoint | null {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(key) ?? 'null') as GauntletCheckpoint | null;
    if (!value) return null;
    const { run, battle, events, moves, summary } = value;
    if (!run?.school || !Object.hasOwn(schools, run.school) || !integer(run.seed, 0, 0xffffffff)
      || !integer(run.leg, 0, gauntletLength - 1) || !integer(run.rounds, 0, Number.MAX_SAFE_INTEGER)
      || !Array.isArray(run.visited) || run.visited.length !== run.leg + 1
      || run.visited[0] !== gauntletBout(run.seed, 0) || new Set(run.visited).size !== run.visited.length
      || (run.leg > 0 && (!run.carry || !integer(run.carry.hp, 1, 150) || !integer(run.carry.energy, 0, 8)))
      || !Array.isArray(run.rewards) || !run.rewards.every(reward => Object.hasOwn(gauntletRewards, reward))
      || typeof summary !== 'string' || !Array.isArray(events) || !Array.isArray(moves)) return null;
    for (let leg = 1; leg <= run.leg; leg++) {
      const valid = routeOffer(run.seed, leg - 1, run.visited.slice(0, leg)).some(route =>
        route.bout === run.visited[leg] && (leg !== run.leg || (run.route?.bout === route.bout
          && run.route.fierce === route.fierce && run.route.reward === route.reward)));
      if (!valid) return null;
    }
    if (run.leg === 0 && run.route) return null;
    const bout = bouts[run.visited.at(-1)!];
    if (!battle || !['planning', 'won', 'lost', 'draw'].includes(battle.phase)
      || battle.player?.id !== 'player' || !validFighter(battle.player) || battle.playerTechniques?.school !== run.school
      || !Array.isArray(battle.enemies) || battle.enemies.length !== bout.opponents.length
      || !battle.enemies.every((enemy, index) => validFighter(enemy) && enemy.id === `ronin${index + 1}`)
      || !Array.isArray(battle.log) || !battle.log.every(line => typeof line === 'string')
      || !validPlan(battle.playerPlan) || !battle.enemyPlans || !integer(battle.round, 1, Number.MAX_SAFE_INTEGER)) return null;
    if (battle.phase === 'planning' && (battle.planningStep !== 'move' || !battle.player.hp
      || !battle.enemies.some(enemy => enemy.hp) || battle.enemies.some(enemy => enemy.hp && !validPlan(battle.enemyPlans[enemy.id])))) return null;
    if (battle.phase === 'won' && (!run.carry || run.carry.hp !== battle.player.hp || run.carry.energy !== battle.player.energy)) return null;
    return value;
  } catch { return null; }
}

export function saveGauntlet(value: GauntletCheckpoint, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? localStorage).setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
