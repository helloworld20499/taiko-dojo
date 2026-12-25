import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPracticeLayout, practiceLayout, practiceSetupFromLink, practiceSetupLink, practicePresets, reachedPracticeGoal } from '../src/practice-layout';
import { createBattle, planEnemies, selectAction, commitRound, resolveActions, nextRound, movePlayer, finishMove, lockFacing } from '../src/rules';

test('opening layouts update both teams and replan against the new starting positions', () => {
  const battle = createBattle({ mode: 'challenge', school: 'mirror' });
  const layout = practiceLayout(battle);
  layout.player = { ...layout.player, x: 2, y: 4, facing: 0, hp: 15, energy: 0 };
  layout.ronin3 = { ...layout.ronin3, x: 2, y: 3, facing: Math.PI, hp: 17, energy: 8 };
  assert.equal(applyPracticeLayout(battle, layout), true);
  assert.deepEqual(practiceLayout(battle), layout);
  assert.deepEqual(battle.playerPlan.destination, { x: 2, y: 4 });
  assert.equal(battle.playerPlan.facing, 0);
  assert.deepEqual(battle.enemyPlans, planEnemies(battle));
  assert.equal(battle.playerTechniques?.school, 'mirror');
});

test('an invalid layout leaves the entire starting battle intact', () => {
  const battle = createBattle({ mode: 'practice' });
  const before = structuredClone(battle);
  const layout = practiceLayout(battle);
  layout.player = { ...layout.player, x: 2, y: 4, facing: 0, hp: 15, energy: 0 };
  layout.ronin1 = { x: 12, y: 0 };
  assert.equal(applyPracticeLayout(battle, layout), false);
  assert.deepEqual(battle, before);
});

test('practice links restore the exact setup and reject out-of-bounds positions', () => {
  const battle = createBattle({ mode: 'practice', habit: 'charger', school: 'wind' });
  const setup = { mode: 'practice', habit: 'charger', school: 'wind', layout: practiceLayout(battle) } as const;
  setup.layout.ronin1 = { x: 6.25, y: 4, facing: Math.PI, hp: 24, energy: 1 };
  const url = practiceSetupLink(new URL('https://example.test/?puzzle=2026-11-14&slot=4'), setup);
  assert.equal(url.searchParams.has('puzzle'), false);
  assert.deepEqual(practiceSetupFromLink(url), setup);
  setup.layout.ronin1.x = 11;
  assert.equal(practiceSetupFromLink(practiceSetupLink(url, setup)), null);
});

test('older position-only share links use the original default facings', () => {
  const url = new URL('https://example.test/');
  url.searchParams.set('practice', JSON.stringify([1, 'practice', 'pursuer', null, [[5, 6], [6, 4]]]));
  const setup = practiceSetupFromLink(url)!;
  const battle = createBattle({ mode: setup.mode, habit: setup.habit });
  const facing = battle.enemies[0].facing;
  assert.equal(applyPracticeLayout(battle, setup.layout), true);
  assert.equal(battle.enemies[0].facing, facing);
});

test('custom resources must be whole and within each fighter’s starting limits', () => {
  const battle = createBattle({ mode: 'practice' });
  const layout = practiceLayout(battle);
  const before = structuredClone(battle);
  for (const [hp, energy] of [[0, 3], [73, 3], [72, 9], [72, 1.5]]) {
    Object.assign(layout.ronin1, { hp, energy });
    assert.equal(applyPracticeLayout(battle, layout), false);
    assert.deepEqual(battle, before);
  }
});

test('each preset exposes the advertised tactical interaction', () => {
  const [wind, moon, mirror] = practicePresets.map(({ setup }) => {
    const battle = createBattle(setup);
    assert.equal(applyPracticeLayout(battle, setup.layout), true);
    return battle;
  });
  assert.equal(wind.enemyPlans.ronin1.windup, true);
  assert.equal(selectAction(wind, 'defend'), null);
  assert.equal(commitRound(wind).ok, true);
  resolveActions(wind);
  nextRound(wind);
  assert.equal(wind.enemyPlans.ronin1.action, 'thrust');

  assert.equal(selectAction(moon, 'defend'), null);
  assert.equal(commitRound(moon).ok, true);
  resolveActions(moon);
  assert.equal(moon.player.hp, 7);
  assert.equal(moon.playerTechniques?.riposte, true);

  assert.equal(movePlayer(mirror, { x: 5, y: 4 }), true);
  assert.equal(finishMove(mirror), true);
  assert.equal(lockFacing(mirror), true);
  assert.equal(commitRound(mirror).ok, true);
  resolveActions(mirror);
  assert.equal(mirror.player.hp, 73);
});

test('the moon drill requires a moving crescent hit that the player survives', () => {
  const { setup } = practicePresets[1];
  const battle = createBattle(setup);
  assert.equal(applyPracticeLayout(battle, setup.layout), true);
  assert.equal(selectAction(battle, 'defend'), null);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  nextRound(battle);
  const before = structuredClone(battle);
  assert.equal(movePlayer(battle, { x: 6, y: 5 }), true);
  assert.equal(finishMove(battle), true);
  assert.equal(selectAction(battle, 'crescent'), null);
  const { moves } = commitRound(battle);
  const events = resolveActions(battle);
  assert.equal(reachedPracticeGoal('moon', before, battle, moves, events), true);
  battle.player.hp = 0;
  assert.equal(reachedPracticeGoal('moon', before, battle, moves, events), false);
});
