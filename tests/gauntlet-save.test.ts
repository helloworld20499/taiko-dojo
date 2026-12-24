import assert from 'node:assert/strict';
import test from 'node:test';
import { loadGauntlet, saveGauntlet, type GauntletCheckpoint } from '../src/gauntlet-save';
import { createGauntletBattle, gauntletBout, routeOffer } from '../src/journey';
import { commitRound, nextRound, resolveActions, selectAction } from '../src/rules';

test('a checkpoint retains the next planning turn and the preceding replay', () => {
  let stored: string | null = null;
  const storage = { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } };
  const seed = 11;
  const battle = createGauntletBattle(seed, 0, null, [], 'wind');
  assert.equal(selectAction(battle, 'defend'), null);
  const result = commitRound(battle);
  const events = resolveActions(battle);
  nextRound(battle);
  const checkpoint: GauntletCheckpoint = {
    run: { seed, school: 'wind', leg: 0, visited: [gauntletBout(seed, 0)], rewards: [], rounds: 0, carry: null },
    battle, events, moves: result.moves, summary: '回合结束',
  };
  assert.equal(saveGauntlet(checkpoint, storage), true);
  assert.equal(loadGauntlet(storage)?.battle.round, 2);
  assert.deepEqual(loadGauntlet(storage), JSON.parse(stored!));
  battle.player.hp = 0;
  assert.ok(loadGauntlet(storage)!.battle.player.hp > 0);
});

test('a saved victory retains the route offer, while invalid checkpoints are ignored', () => {
  const seed = 1;
  const opening = gauntletBout(seed, 0);
  const route = routeOffer(seed, 0, [opening])[2];
  const battle = createGauntletBattle(seed, 1, { hp: 70, energy: 6 }, [], 'mirror', route);
  battle.phase = 'won';
  battle.enemies.forEach(enemy => { enemy.hp = 0; });
  const checkpoint: GauntletCheckpoint = {
    run: { seed, school: 'mirror', leg: 1, visited: [opening, route.bout], route, rewards: [], rounds: 7,
      carry: { hp: battle.player.hp, energy: battle.player.energy } },
    battle, events: [], moves: [], summary: '已胜',
  };
  const storage = { getItem: () => JSON.stringify(checkpoint) };
  assert.deepEqual(loadGauntlet(storage)?.run.route, route);
  checkpoint.run.visited[1] = opening;
  assert.equal(loadGauntlet(storage), null);
  assert.equal(loadGauntlet({ getItem: () => '{' }), null);
  assert.equal(saveGauntlet(checkpoint, { setItem() { throw Error('storage unavailable'); } }), false);
});
