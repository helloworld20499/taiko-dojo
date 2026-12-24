import assert from 'node:assert/strict';
import test from 'node:test';
import { previewRound } from '../src/preview';
import { createPuzzle, dailyPuzzles } from '../src/puzzle';
import { createGauntletBattle } from '../src/journey';
import { commitRound, finishMove, lockFacing, movePlayer, resolveActions, selectAction } from '../src/rules';

test('tactical preview matches a guarded double kill without changing live state', () => {
  const date = ['2026-11-13', '2026-11-14'].find(day => dailyPuzzles(day)[1].title === '一线穿阵')!;
  const battle = createPuzzle(1, date);
  const before = structuredClone(battle);
  const preview = previewRound(battle, 'thrust')!;
  assert.deepEqual(battle, before);
  assert.equal(selectAction(battle, 'thrust'), null);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  assert.deepEqual(preview.outcomes.map(outcome => outcome.nextHp), [battle.player.hp, ...battle.enemies.map(enemy => enemy.hp)]);
  assert.equal(preview.outcomes.filter(outcome => outcome.nextHp === 0).length, 2);
});

test('preview accepts a moving slash and accounts for damage from the hazard', () => {
  const battle = createGauntletBattle(0, 0, null, [], 'wind');
  battle.hazard = { offset: 0 };
  battle.round = 2;
  assert.equal(movePlayer(battle, { x: 5, y: 5 }), true);
  const preview = previewRound(battle, 'attack')!;
  assert.equal(preview.outcomes[0].ground, 12);
  assert.equal(previewRound(battle, 'heal'), null);
  assert.equal(finishMove(battle), true);
  assert.equal(lockFacing(battle), true);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  assert.equal(preview.outcomes[0].nextHp, battle.player.hp);
});
