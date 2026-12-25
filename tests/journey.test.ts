import assert from 'node:assert/strict';
import test from 'node:test';
import { availableStudy, awardBout, avoidedHeavyThrust, bouts, createBout, createGauntletBattle, earnsFeat, gauntletBout, gauntletLength, rewardOffer, routeOffer, unlockedBout, type Journey } from '../src/journey';
import { commitRound, finishMove, hazardLane, lockFacing, movePlayer, nextRound, planEnemies, playerDamageBonus, resolveActions, selectAction, type Action } from '../src/rules';

test('journey unlocks encounters and studies while keeping personal bests', () => {
  const journey: Journey = { records: [], training: [] };
  assert.equal(unlockedBout(journey), 0);
  assert.equal(availableStudy(journey), undefined);
  assert.equal(awardBout(journey, 0, 8, 80, 100), 2);
  assert.equal(awardBout(journey, 0, 3, 40, 100), 2);
  assert.deepEqual(journey.records[0], { rounds: 3, stars: 2 });
  awardBout(journey, 1, 5, 90, 100);
  const study = availableStudy(journey)!;
  journey.training.push(study[0].id);
  assert.equal(unlockedBout(journey), 2);
  assert.equal(createBout(2, journey).player.attack, 27);
  assert.equal(availableStudy(journey), undefined);
  for (let i = 2; i < bouts.length; i++) awardBout(journey, i, 5, 80, 100);
  assert.equal(unlockedBout(journey), bouts.length - 1);
});

test('guarding a real hit empowers the following slash only', () => {
  const battle = createBout(0, { records: [], training: [] });
  const enemy = battle.enemies[0];
  enemy.y = 5;
  battle.enemyPlans[enemy.id] = { destination: { x: enemy.x, y: enemy.y }, facing: enemy.facing, action: 'attack' };
  const act = (action: Action) => {
    assert.equal(selectAction(battle, action), null);
    assert.equal(commitRound(battle).ok, true);
    const result = resolveActions(battle);
    nextRound(battle);
    return result[0];
  };
  act('defend');
  assert.equal(battle.playerTechniques!.riposte, true);
  assert.equal(act('attack').hits[0].amount, 32);
  assert.equal(battle.playerTechniques!.riposte, false);
  assert.equal(act('attack').hits[0].amount, 22);
});

test('healing consumes a limited use only on successful resolution', () => {
  const battle = createBout(0, { records: [], training: [] });
  for (let i = 0; i < 2; i++) {
    battle.player.energy = 8;
    assert.equal(selectAction(battle, 'heal'), null);
    assert.equal(commitRound(battle).ok, true);
    assert.equal(battle.playerTechniques!.healsLeft, 2 - i);
    resolveActions(battle);
    nextRound(battle);
  }
  assert.equal(battle.playerTechniques!.healsLeft, 0);
  assert.match(selectAction(battle, 'heal')!, /用尽/);
});

test('seeded gauntlet retains its loadout and carries resources with a capped recovery', () => {
  const seed = 0x392;
  const route = Array.from({ length: gauntletLength }, (_, i) => gauntletBout(seed, i));
  assert.equal(route.at(-1), bouts.length - 1);
  const first = createGauntletBattle(seed, 0, null);
  const second = createGauntletBattle(seed, 1, { hp: 33, energy: 8 });
  assert.equal(first.player.maxHp, second.player.maxHp);
  assert.equal(first.player.move, second.player.move);
  assert.equal(second.player.hp, 59);
  assert.equal(second.player.energy, 8);
  assert.equal(second.playerTechniques!.healsLeft, 2);
});

test('optional feats survive a replay and evaluate the correct fight conditions', () => {
  const journey: Journey = { records: [], training: [] };
  const stats = {
    thrust: true, avoidedHeavyThrust: false, guard: false, crescentPair: false, safeMovingHit: false,
    riposte: false, multiHit: true, healed: false,
  };
  assert.equal(earnsFeat(0, stats, 60, 100), true);
  assert.equal(earnsFeat(2, stats, 60, 100), false);
  assert.equal(earnsFeat(6, stats, 60, 100), true);
  assert.equal(earnsFeat(9, stats, 75, 100), true);
  awardBout(journey, 0, 5, 70, 100, true);
  awardBout(journey, 0, 4, 85, 100);
  assert.deepEqual(journey.records[0], { rounds: 4, stars: 3, feat: true });
});

test('gauntlet rewards offer three distinct choices and stack across encounters', () => {
  for (const seed of [0, 23, 30000, 0xffffffff]) {
    for (let leg = 0; leg < gauntletLength - 1; leg++) {
      const choices = rewardOffer(seed, leg);
      assert.equal(new Set(choices).size, 3);
      assert.equal(choices[0], 'spring');
    }
  }
  const base = createGauntletBattle(4, 2, { hp: 40, energy: 1 });
  const rewarded = createGauntletBattle(4, 2, { hp: 40, energy: 1 }, ['forge', 'forge', 'reserve', 'arc']);
  assert.equal(rewarded.player.attack, base.player.attack + 8);
  assert.equal(rewarded.player.energy, base.player.energy + 1);
  assert.equal(rewarded.playerTechniques!.crescentBonus, base.playerTechniques!.crescentBonus + 7);
});

test('the final master telegraphs one sweep on crossing half health, then pursues', () => {
  const battle = createBout(bouts.length - 1, { records: [], training: [] });
  const master = battle.enemies[0];
  battle.enemies.slice(1).forEach(enemy => { enemy.hp = 0; });
  Object.assign(battle.player, { x: 5, y: 4, facing: -Math.PI / 2 });
  battle.playerPlan = { destination: { x: 5, y: 4 }, facing: -Math.PI / 2, action: null };
  master.hp = 65;
  battle.enemyPlans = { [master.id]: { destination: { x: master.x, y: master.y }, facing: master.facing, action: 'defend' } };
  const turn = (action: 'attack' | 'defend') => {
    assert.equal(selectAction(battle, action), null);
    assert.equal(commitRound(battle).ok, true);
    const events = resolveActions(battle);
    nextRound(battle);
    return events;
  };
  turn('attack');
  assert.equal(master.sweepPhase, 'windup');
  assert.equal(battle.enemyPlans[master.id].sweepWindup, true);
  const windup = turn('attack');
  assert.equal(windup[0].hits[0].amount, 22);
  assert.equal(master.sweepPhase, 'release');
  assert.equal(battle.enemyPlans[master.id].action, 'sweep');
  assert.equal(turn('defend')[1].hits[0].amount, 16);
  assert.equal(master.sweepPhase, undefined);
  assert.notEqual(battle.enemyPlans[master.id].action, 'sweep');
});

test('school moves use the intended window and cannot bypass the energy cost', () => {
  const battle = createGauntletBattle(0, 0, null, [], 'wind');
  battle.playerTechniques!.flow = true;
  battle.player.energy = 1;
  assert.equal(movePlayer(battle, { x: 5, y: 5 }), true);
  assert.equal(finishMove(battle), true);
  assert.match(selectAction(battle, 'crescent')!, /移动后/);
  assert.match(selectAction(battle, 'thrust')!, /气力不足/);
  battle.player.energy = 3;
  assert.equal(selectAction(battle, 'thrust'), null);
  assert.equal(commitRound(battle).ok, true);
  assert.equal(resolveActions(battle)[0].energyCost, 2);
  assert.equal(playerDamageBonus(battle, 'thrust'), battle.playerTechniques!.thrustBonus);
});

test('moon riposte grants mobile crescent with bonus damage', () => {
  const battle = createGauntletBattle(0, 0, null, [], 'moon');
  battle.playerTechniques!.riposte = true;
  assert.equal(movePlayer(battle, { x: 5, y: 5 }), true);
  assert.equal(finishMove(battle), true);
  assert.equal(selectAction(battle, 'crescent'), null);
  assert.equal(commitRound(battle).ok, true);
  const event = resolveActions(battle)[0];
  assert.equal(event.action, 'crescent');
  assert.equal(event.hits[0]?.amount, 44);
});

test('mirror converts safe enemy crossfire into capped recovery once per round', () => {
  const battle = createGauntletBattle(0, 1, null, [], 'mirror');
  const [left, right] = battle.enemies;
  battle.player.hp = 50;
  battle.player.energy = 0;
  Object.assign(left, { x: 4, y: 3, facing: 0 });
  Object.assign(right, { x: 5, y: 3, facing: Math.PI });
  for (const enemy of battle.enemies) {
    battle.enemyPlans[enemy.id] = { destination: { x: enemy.x, y: enemy.y }, facing: enemy.facing, action: 'attack' };
  }
  assert.equal(selectAction(battle, 'attack'), null);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  assert.equal(battle.player.hp, 58);
  assert.equal(battle.player.energy, 2);
  assert.deepEqual(resolveActions(battle), []);
  assert.equal(battle.player.hp, 58);
});

test('every branching route reaches the final without revisiting a fight', () => {
  for (const seed of [0, 8, 0xffffffff]) {
    const walk = (visited: number[]) => {
      if (visited.length === gauntletLength) {
        assert.equal(visited.at(-1), bouts.length - 1);
        assert.equal(new Set(visited).size, gauntletLength);
        return;
      }
      const leg = visited.length - 1;
      const offer = routeOffer(seed, leg, visited);
      assert.equal(offer.length, 3);
      assert.equal(new Set(offer.map(route => route.reward)).size, 3);
      if (leg === gauntletLength - 2) assert.ok(offer.every(route => !route.fierce));
      for (const route of offer) {
        const battle = createGauntletBattle(seed, leg + 1, { hp: 50, energy: 3 }, [], 'wind', route);
        const opponents = bouts[route.bout].opponents;
        assert.equal(battle.enemies.length, opponents.length);
        assert.equal(battle.enemies[0].hp, opponents[0].hp + (route.fierce ? 10 : 0));
        assert.equal(battle.enemies[0].attack, opponents[0].attack + (route.fierce ? 3 : 0));
        walk([...visited, route.bout]);
      }
    };
    walk([gauntletBout(seed, 0)]);
  }
});

test('danger lanes rotate, damage both sides after movement, and ignore guard', () => {
  const seed = 0;
  const route = routeOffer(seed, 0, [gauntletBout(seed, 0)])[2];
  const battle = createGauntletBattle(seed, 1, { hp: 50, energy: 3 }, [], 'moon', route);
  assert.equal(hazardLane(battle), null);
  battle.round = 2;
  const lane = hazardLane(battle)!;
  assert.notEqual(hazardLane(battle, 3)!.axis, lane.axis);
  const [enemy] = battle.enemies;
  battle.player[lane.axis] = lane.center;
  enemy[lane.axis] = lane.center + lane.halfWidth;
  battle.playerPlan.destination = { x: battle.player.x, y: battle.player.y };
  battle.enemyPlans[enemy.id] = { destination: { x: enemy.x, y: enemy.y }, facing: enemy.facing, action: 'defend' };
  const hp = battle.player.hp;
  assert.equal(selectAction(battle, 'defend'), null);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  assert.equal(battle.player.hp, hp - 12);
  assert.equal(battle.playerTechniques!.riposte, false);
  assert.deepEqual(battle.hazardHits, [{ id: 'player', amount: 12 }, { id: enemy.id, amount: 12 }]);
});

test('crossing a danger lane is safe when both final positions are outside it', () => {
  const battle = createGauntletBattle(0, 0, null, [], 'wind');
  battle.hazard = { offset: 0 };
  battle.round = 2;
  battle.player.x = 4;
  assert.equal(movePlayer(battle, { x: 6, y: 6 }), true);
  assert.equal(finishMove(battle), true);
  assert.equal(lockFacing(battle), true);
  assert.equal(commitRound(battle).ok, true);
  resolveActions(battle);
  assert.equal(battle.hazardHits?.some(hit => hit.id === 'player'), false);
});

test('the heavy thrust feat requires moving out of a strike aimed at the old position', () => {
  const battle = createBout(5, { records: [], training: [] });
  const act = () => {
    assert.equal(selectAction(battle, 'defend'), null);
    assert.equal(commitRound(battle).ok, true);
    resolveActions(battle);
    nextRound(battle);
  };
  act();
  act();
  assert.equal(battle.enemies[0].charged, true);
  assert.equal(movePlayer(battle, { x: 6, y: 6 }), true);
  assert.equal(finishMove(battle), true);
  assert.equal(lockFacing(battle), true);
  assert.equal(commitRound(battle).ok, true);
  const events = resolveActions(battle);
  assert.equal(avoidedHeavyThrust(battle, events), true);
  assert.equal(avoidedHeavyThrust({ ...battle, playerOrigin: { x: 6, y: 6 } }, events), false);
  assert.equal(avoidedHeavyThrust({ ...battle, moved: false }, events), false);
});
