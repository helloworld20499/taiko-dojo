import assert from 'node:assert/strict';
import test from 'node:test';
import { createPuzzle, dailyPuzzles, puzzleFromLink, puzzleLink, puzzleGuide, puzzleMedals, puzzleResult, recentPuzzleDates } from '../src/puzzle';
import { commitRound, faceToward, finishMove, forecast, hazardLane, lockFacing, movePlayer, resolveActions, selectAction, setFacing, type Battle, type Point } from '../src/rules';

function move(battle: Battle, target: Point, aim: Point) {
  assert.equal(movePlayer(battle, target), true);
  assert.equal(finishMove(battle), true);
  assert.equal(setFacing(battle, faceToward(target, aim)), true);
  assert.equal(lockFacing(battle), true);
}

test('every daily rotation is solvable and forecasts agree with borrowed hits', () => {
  for (let day = 1; day <= 24; day++) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    if (dailyPuzzles(date)[0].title === '借地破阵') {
      const ground = createPuzzle(0, date);
      const lane = hazardLane(ground)!;
      const target = { x: 5, y: 4, [lane.axis]: lane.center + 2 };
      move(ground, target, { ...target, [lane.axis]: lane.center + 3 });
      assert.equal(commitRound(ground).ok, true);
      assert.ok(puzzleResult(0, date, ground, resolveActions(ground)).every(condition => condition.met));
      for (const [index, action] of [[1, 'crescent'], [2, 'defend']] as const) {
        const battle = createPuzzle(index, date);
        assert.equal(selectAction(battle, action), null);
        assert.equal(commitRound(battle).ok, true);
        assert.ok(puzzleResult(index, date, battle, resolveActions(battle)).every(condition => condition.met));
      }
      continue;
    }
    const borrowed = createPuzzle(0, date);
    const across = borrowed.enemies[0].facing + Math.PI / 2;
    const target = { x: 5 + 1.9 * Math.cos(across), y: 4 + 1.9 * Math.sin(across) };
    move(borrowed, target, { x: 5, y: 4 });
    const prediction = forecast(borrowed).map(entry => entry.victims.map(victim => victim.id));
    assert.deepEqual(prediction, [['ronin2'], ['ronin1']]);
    assert.equal(commitRound(borrowed).ok, true);
    const actual = resolveActions(borrowed);
    assert.deepEqual(actual.slice(1).map(entry => entry.hits.map(hit => hit.id)), prediction);
    assert.equal(puzzleResult(0, date, borrowed, actual).every(condition => condition.met), true);

    const line = createPuzzle(1, date);
    assert.equal(selectAction(line, 'thrust'), null);
    assert.equal(commitRound(line).ok, true);
    assert.equal(puzzleResult(1, date, line, resolveActions(line)).every(condition => condition.met), true);

    const slip = createPuzzle(2, date);
    const enemy = slip.enemies[0];
    const flank = enemy.facing + Math.PI / 2;
    move(slip, { x: enemy.x + Math.cos(flank), y: enemy.y + Math.sin(flank) }, enemy);
    assert.equal(commitRound(slip).ok, true);
    assert.equal(puzzleResult(2, date, slip, resolveActions(slip)).every(condition => condition.met), true);
  }
});

test('merely winning a puzzle without the required action is insufficient', () => {
  const date = ['2026-11-13', '2026-11-14'].find(day => dailyPuzzles(day)[0].title === '双锋相向')!;
  const battle = createPuzzle(2, date);
  battle.enemies[0].hp = 1;
  assert.equal(selectAction(battle, 'thrust'), null);
  assert.equal(commitRound(battle).ok, true);
  const events = resolveActions(battle);
  assert.equal(battle.phase, 'won');
  assert.equal(puzzleResult(2, date, battle, events).every(condition => condition.met), false);
});

test('weekly puzzle archive keeps dates separate and migrates the last daily result', () => {
  const now = new Date(2026, 0, 2, 12);
  const [today, yesterday, lastYear] = recentPuzzleDates(now);
  assert.deepEqual([today, yesterday, lastYear], ['2026-01-02', '2026-01-01', '2025-12-31']);
  const values = new Map([['taiko-dojo.puzzle.v2', JSON.stringify({ date: yesterday, mask: 4 })]]);
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: values.set.bind(values) };
  assert.equal(puzzleMedals(today, 1, storage, now), 2);
  assert.equal(puzzleMedals(yesterday, 0, storage, now), 5);
  assert.equal(puzzleMedals(today, undefined, storage, now), 2);
  assert.equal(puzzleMedals('2025-12-26', 2, storage, now), 0);
  assert.equal(puzzleMedals(lastYear, 9, storage, now), 0);
});

test('each displayed operation hint solves its dated puzzle', () => {
  for (const date of recentPuzzleDates(new Date(2026, 10, 24)).concat(recentPuzzleDates(new Date(2026, 10, 17)))) {
    for (const index of dailyPuzzles(date).keys()) {
      const battle = createPuzzle(index, date);
      const guide = puzzleGuide(index, date, battle);
      assert.ok(guide.clue && guide.instruction);
      if (guide.destination && guide.aim) {
        if (guide.action === 'attack') move(battle, guide.destination, guide.aim);
        else {
          assert.equal(movePlayer(battle, guide.destination), true);
          assert.equal(finishMove(battle), true);
          assert.equal(setFacing(battle, faceToward(guide.destination, guide.aim)), true);
          assert.equal(selectAction(battle, guide.action), null);
        }
      }
      else assert.equal(selectAction(battle, guide.action), null);
      assert.equal(commitRound(battle).ok, true);
      assert.ok(puzzleResult(index, date, battle, resolveActions(battle)).every(condition => condition.met), `${date} #${index}`);
    }
  }
});

test('puzzle share links preserve the selected day and slot and reject invalid dates', () => {
  const base = new URL('https://example.test/dojo/?lang=zh#old');
  const url = puzzleLink(base, '2024-02-29', 2);
  assert.deepEqual(puzzleFromLink(url), { day: '2024-02-29', index: 2 });
  assert.equal(url.searchParams.get('lang'), 'zh');
  assert.equal(url.hash, '');
  assert.equal(base.hash, '#old');
  const dates = ['2026-11-13', '2026-11-14'];
  const bonus = dates.find(day => dailyPuzzles(day).length === 4)!;
  const standard = dates.find(day => dailyPuzzles(day).length === 3)!;
  assert.deepEqual(puzzleFromLink(puzzleLink(base, bonus, 3)), { day: bonus, index: 3 });
  assert.equal(puzzleFromLink(puzzleLink(base, standard, 3)), null);
  for (const [day, slot] of [['2026-02-29', '1'], ['2026-11-13', '01'], ['2026-11-13', '']]) {
    assert.equal(puzzleFromLink(new URL(`https://example.test/?puzzle=${day}&slot=${slot}`)), null);
  }
});
