import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, movePlayer, finishMove, setFacing, lockFacing, editMove, undoMove, selectAction, commitRound, resolveActions, nextRound, inAttackRange, distance, clampDestination, inside, planEnemies, ranges, type Battle, type Action, type Point } from '../src/rules';
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function isolate(b: Battle) { b.enemies.slice(1).forEach(e => e.hp = 0); }
function enemyPlan(b: Battle, destination: Point, action: Action = 'defend', facing = b.enemies[0].facing) { b.enemyPlans.ronin1 = { destination, action, facing }; }
function prepare(b: Battle, action: Action, destination?: Point, facing?: number) {
  if (!destination) { assert.equal(selectAction(b, action), null); return; }
  assert.equal(movePlayer(b, destination), true);
  assert.equal(finishMove(b), true);
  if (b.planningStep === 'facing') { if (facing !== undefined) assert.equal(setFacing(b, facing), true); assert.equal(lockFacing(b), true); }
  assert.equal(b.playerPlan.action, 'attack');
  assert.equal(action, 'attack');
}
function resolve(b: Battle) { assert.equal(commitRound(b).ok, true); return resolveActions(b); }

test('continuous Euclidean movement accepts fractional and diagonal positions', () => {
  const b = createBattle(); assert.equal(movePlayer(b, { x: 6.75, y: 4.25 }), true);
  assert.equal(movePlayer(b, { x: 7.5, y: 3.5 }), false);
  assert.equal(movePlayer(b, { x: NaN, y: 6 }), false); assert.equal(movePlayer(b, { x: Infinity, y: 6 }), false);
  close(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});
test('drag projection clamps to movement circle and arena for all edges', () => {
  const b = createBattle(); const p = clampDestination(b.player, { x: 100, y: -100 });
  close(distance(p, b.player), b.player.move); assert.ok(inside(p));
  for (const pos of [{ x: 0, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }, { x: 10, y: 0 }]) {
    const f = { ...b.player, ...pos };
    for (const target of [{ x: -500, y: 500 }, { x: 500, y: -500 }]) { const q = clampDestination(f, target); assert.ok(inside(q)); assert.ok(distance(f, q) <= f.move + 1e-8); }
  }
});
test('movement preview never mutates actual position, energy or enemy plans', () => {
  const b = createBattle(), plans = JSON.stringify(b.enemyPlans);
  movePlayer(b, { x: 6.2, y: 5.6 }); finishMove(b); setFacing(b, .43); lockFacing(b);
  assert.equal(b.player.x, 5); assert.equal(b.player.energy, 3); assert.equal(JSON.stringify(b.enemyPlans), plans);
  undoMove(b); assert.deepEqual(b.playerPlan.destination, { x: 5, y: 6 }); assert.equal(b.planningStep, 'move'); assert.equal(b.playerPlan.action, null); close(b.playerPlan.facing, b.player.facing);
});
test('only moved fighters can choose facing; locking prevents turns and movement', () => {
  const b = createBattle(); assert.equal(setFacing(b, 0), false); assert.equal(b.playerPlan.action, null);
  movePlayer(b, { x: 5.5, y: 6 }); finishMove(b); assert.equal(b.planningStep, 'facing');
  assert.equal(setFacing(b, .63), true); assert.equal(selectAction(b, 'attack') !== null, true); assert.equal(commitRound(b).ok, false);
  lockFacing(b); assert.equal(setFacing(b, 2), false); assert.equal(movePlayer(b, { x: 6, y: 6 }), false); close(b.playerPlan.facing, .63);
  editMove(b); assert.equal(b.playerPlan.action, null); movePlayer(b, { x: 6, y: 6 }); finishMove(b); assert.equal(setFacing(b, 2), true);
});
test('stationary action retains current facing and rejects a tampered stationary turn', () => {
  const b = createBattle(); prepare(b, 'attack'); assert.equal(b.planningStep, 'action'); assert.equal(setFacing(b, 0), false);
  b.playerPlan.facing = 0; assert.equal(commitRound(b).ok, false); assert.equal(b.phase, 'planning'); assert.equal(b.player.x, 5);
});
test('all movement values can share exactly the requested destination without displacement', () => {
  const b = createBattle(); const destination = { x: 5, y: 3.3 }; prepare(b, 'attack', destination, .3);
  Object.assign(b.enemies[0], { x: 4, y: 3.3, move: 1 }); Object.assign(b.enemies[1], { x: 6, y: 3.3, move: 2 }); Object.assign(b.enemies[2], { x: 5, y: 2.3, move: 3 });
  for (const e of b.enemies) b.enemyPlans[e.id] = { destination, facing: 0, action: 'attack' };
  const moves = commitRound(b).moves; assert.equal(moves.length, 4); for (const m of moves) assert.deepEqual(m.to, destination);
  const event = resolveActions(b)[0]; assert.equal(event.hits.length, 3); assert.equal(b.player.hp, 68);
});
test('ordinary slash hits every overlapping opponent while caster remains immune', () => {
  const b = createBattle(); for (const e of b.enemies) { Object.assign(e, { x: 5, y: 6 }); b.enemyPlans[e.id] = { destination: { x: 5, y: 6 }, facing: e.facing, action: 'defend' }; }
  prepare(b, 'attack'); const events = resolve(b); assert.equal(events[0].hits.length, 3); assert.equal(b.player.hp, 100); assert.ok(events[0].hits.every(h => h.id !== 'player'));
});
test('circle includes coincident targets, boundaries and excludes beyond radius', () => {
  const f = { x: 4, y: 4, facing: 0 };
  for (const action of ['attack', 'crescent', 'thrust'] as const) assert.equal(inAttackRange(f, f, action), true);
  assert.equal(inAttackRange(f, { x: 4, y: 5.5 }, 'crescent'), true); assert.equal(inAttackRange(f, { x: 4, y: 5.501 }, 'crescent'), false);
});
test('slash is a directional 120 degree sector with consistent distance boundaries', () => {
  const f = { x: 4, y: 4, facing: .37 }, at = (d: number, offset: number) => ({ x: f.x + d * Math.cos(f.facing + offset), y: f.y + d * Math.sin(f.facing + offset) });
  assert.equal(inAttackRange(f, at(ranges.attack.radius, ranges.attack.halfAngle), 'attack'), true);
  assert.equal(inAttackRange(f, at(1, ranges.attack.halfAngle + .001), 'attack'), false);
  assert.equal(inAttackRange(f, at(1.601, 0), 'attack'), false); assert.equal(inAttackRange(f, at(1, Math.PI), 'attack'), false);
});
test('thrust uses a rotated rectangle and does not hit behind the caster', () => {
  const f = { x: 4, y: 4, facing: Math.PI / 2 };
  assert.equal(inAttackRange(f, { x: 4.3, y: 7 }, 'thrust'), true); assert.equal(inAttackRange(f, { x: 4.301, y: 6 }, 'thrust'), false);
  assert.equal(inAttackRange(f, { x: 4, y: 3.99 }, 'thrust'), false); assert.equal(inAttackRange(f, { x: 4, y: 7.01 }, 'thrust'), false);
});
test('missed movement attack retains fractional destination and facing', () => {
  const b = createBattle(); isolate(b); enemyPlan(b, { x: 3, y: 2 }); prepare(b, 'attack', { x: 6.25, y: 6.5 }, .4);
  const events = resolve(b); assert.equal(events[0].missed, true); close(b.player.x, 6.25); close(b.player.y, 6.5); close(b.player.facing, .4);
  assert.equal(events[0].action, 'attack'); assert.equal(events[0].energyCost, 0);
  nextRound(b); assert.deepEqual(b.playerPlan.destination, { x: 6.25, y: 6.5 }); close(b.playerPlan.facing, .4);
});
test('stationary missed skill spends energy and never moves or turns', () => {
  const b=createBattle(); isolate(b); prepare(b,'thrust'); const event=resolve(b)[0];
  assert.equal(event.missed,true); assert.equal(event.energyCost,2); assert.equal(b.player.energy,2);
  assert.equal(b.player.x,5); assert.equal(b.player.y,6); close(b.player.facing,-Math.PI/2);
});
test('movement prevents selecting defense or skills; resetting restores stationary selection', () => {
  const b=createBattle(); movePlayer(b,{x:6,y:6});
  for(const action of ['defend','crescent','thrust','heal'] as const) assert.ok(selectAction(b,action)?.includes('移动后'));
  finishMove(b); lockFacing(b); assert.equal(b.playerPlan.action,'attack');
  for(const action of ['defend','crescent','thrust','heal'] as const) assert.ok(selectAction(b,action)?.includes('移动后'));
  undoMove(b); assert.equal(selectAction(b,'crescent'),null); assert.equal(commitRound(b).ok,true);
});
test('tampered moved skills are rejected for player and enemies without mutation', () => {
  const b=createBattle(); prepare(b,'attack',{x:6,y:6},0); b.playerPlan.action='heal';
  assert.equal(commitRound(b).ok,false); assert.equal(b.player.x,5);
  b.playerPlan.action='attack'; b.enemyPlans.ronin1.action='crescent';
  assert.equal(commitRound(b).ok,false); assert.equal(b.phase,'planning');
});
test('final positions decide hits for entering and leaving opponents', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 3.5, move: 3 }); enemyPlan(b, { x: 5, y: 5 }, 'attack'); prepare(b, 'crescent');
  assert.equal(resolve(b)[0].hits.length, 1);
  const c = createBattle(); isolate(c); Object.assign(c.enemies[0], { x: 5, y: 5 }); enemyPlan(c, { x: 5, y: 3 }, 'attack'); prepare(c, 'crescent'); assert.equal(resolve(c)[0].missed, true);
});
test('defense and healing activate before simultaneous damage; energy is capped', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 5 }); enemyPlan(b, { x: 5, y: 5 }, 'attack'); b.player.energy = 7; prepare(b, 'defend'); resolve(b);
  assert.equal(b.player.hp, 94); assert.equal(b.player.energy, 8); nextRound(b); assert.equal(b.player.defending, false);
  b.player.hp = 85; enemyPlan(b, { x: 5, y: 5 }); prepare(b, 'heal'); assert.equal(resolve(b)[0].heal, 15); assert.equal(b.player.hp, 100);
});
test('simultaneous lethal attacks both execute and produce draw', () => {
  const b = createBattle(); isolate(b); b.player.hp = 10; Object.assign(b.enemies[0], { x: 5, y: 5, hp: 22 }); enemyPlan(b, { x: 5, y: 5 }, 'attack'); prepare(b, 'attack');
  const events = resolve(b); assert.equal(events.every(e => e.hits.length === 1), true); assert.equal(b.phase, 'draw'); nextRound(b); assert.equal(b.phase, 'draw');
});
test('invalid enemy move rejects all movement atomically and insufficient energy rejects actions', () => {
  const b = createBattle(); prepare(b, 'attack', { x: 6, y: 6 }, 0); b.enemyPlans.ronin1.destination = { x: 10, y: 8 };
  assert.equal(commitRound(b).ok, false); assert.equal(b.player.x, 5); assert.equal(b.phase, 'planning');
  undoMove(b); b.player.energy = 1; assert.ok(selectAction(b, 'crescent')?.includes('气力不足'));
});
test('AI plans are legal, fixed before player input, and stationary enemies retain facing', () => {
  const b = createBattle(); for (let i = 0; i < 30; i++) {
    b.player.x = (i * .73) % 10; b.player.y = (i * .41) % 8;
    const plans = planEnemies(b);
    for (const e of b.enemies) { const plan = plans[e.id]; assert.ok(inside(plan.destination)); assert.ok(distance(e, plan.destination) <= e.move + 1e-8); if (distance(e, plan.destination) < 1e-8) close(plan.facing, e.facing); else assert.equal(plan.action, 'attack'); }
  }
  const plans = JSON.stringify(b.enemyPlans); movePlayer(b, clampDestination(b.player, { x: 7, y: 6 })); assert.equal(JSON.stringify(b.enemyPlans), plans);
});
test('repeated commit and resolve cannot spend energy or deal damage twice', () => {
  const b = createBattle(); prepare(b, 'thrust'); assert.equal(commitRound(b).ok, true); assert.equal(commitRound(b).ok, false); resolveActions(b);
  const snapshot = JSON.stringify(b); assert.deepEqual(resolveActions(b), []); assert.equal(JSON.stringify(b), snapshot);
});
test('a complete encounter remains winnable with valid movement and energy', () => {
  const b = createBattle();
  for (let i = 0; i < 40 && b.phase === 'planning'; i++) {
    const nearest = b.enemies.filter(e => e.hp > 0).sort((a,c) => distance(a,b.player)-distance(c,b.player))[0];
    if (distance(nearest,b.player) > 1.5) prepare(b,'attack',clampDestination(b.player,nearest),Math.atan2(nearest.y-b.player.y,nearest.x-b.player.x));
    else prepare(b, b.player.hp < 40 && b.player.energy >= 3 ? 'heal' : b.player.energy >= 3 ? 'crescent' : 'defend');
    const movement = commitRound(b); assert.equal(movement.ok, true);
    for (const m of movement.moves) assert.ok(distance(m.from, m.to) <= [b.player, ...b.enemies].find(f => f.id === m.id)!.move + 1e-8);
    resolveActions(b); assert.ok([b.player, ...b.enemies].every(f => f.energy >= 0 && f.energy <= 8)); nextRound(b);
  }
  assert.equal(b.phase, 'won');
});


test('practice creates exactly one opponent with selected habit and challenge retains three', () => {
  for(const habit of ['pursuer','sentinel'] as const) {
    const b=createBattle({mode:'practice',habit}); assert.equal(b.enemies.length,1); assert.equal(b.enemies[0].habit,habit); assert.equal(b.enemies[0].hp,72); assert.equal(b.round,1); assert.equal(b.player.energy,3);
  }
  assert.equal(createBattle({mode:'challenge'}).enemies.length,3);
});
test('pursuer approaches while sentinel waits at the same distance', () => {
  const chase=createBattle({mode:'practice',habit:'pursuer'}),guard=createBattle({mode:'practice',habit:'sentinel'});
  assert.ok(distance(chase.enemyPlans.ronin1.destination,chase.player)<distance(chase.enemies[0],chase.player));
  assert.equal(chase.enemyPlans.ronin1.action,'attack'); assert.deepEqual(guard.enemyPlans.ronin1.destination,{x:5,y:2}); assert.equal(guard.enemyPlans.ronin1.action,'defend');
});
test('sentinel defends close on first beat and counters on next beat', () => {
  const b=createBattle({mode:'practice',habit:'sentinel'}); b.player.y=3;
  b.enemyPlans=planEnemies(b); assert.equal(b.enemyPlans.ronin1.action,'defend');
  b.round=2; const plan=planEnemies(b).ronin1; assert.equal(plan.action,'thrust'); assert.deepEqual(plan.destination,{x:5,y:2}); close(plan.facing,b.enemies[0].facing);
});
test('sentinel legally repositions to face an opponent behind it', () => {
  const b=createBattle({mode:'practice',habit:'sentinel'}); b.player.y=1; b.round=2;
  const plan=planEnemies(b).ronin1; assert.equal(plan.action,'attack'); assert.ok(distance(plan.destination,b.enemies[0])>0); assert.ok(distance(plan.destination,b.enemies[0])<=b.enemies[0].move);
});
test('preview geometry checks never mutate state, cost energy or reveal enemy plans', () => {
  const b=createBattle({mode:'practice'}),snapshot=JSON.stringify(b);
  for(const action of ['attack','crescent','thrust','heal','defend'] as const) for(const e of b.enemies) inAttackRange(b.player,e,action);
  assert.equal(JSON.stringify(b),snapshot);
});
test('both practice opponents can be defeated through legal play', () => {
  for(const habit of ['pursuer','sentinel'] as const) {
    const b=createBattle({mode:'practice',habit});
    for(let i=0;i<30&&b.phase==='planning';i++) {
      const target=b.enemies[0];
      if(distance(target,b.player)>1.5) prepare(b,'attack',clampDestination(b.player,target),Math.atan2(target.y-b.player.y,target.x-b.player.x));
      else prepare(b,b.player.hp<40&&b.player.energy>=3?'heal':b.player.energy>=3?'crescent':'defend');
      resolve(b); nextRound(b);
    }
    assert.equal(b.phase,'won',habit);
  }
});

test('charged enemies expose their guard, then thrust along the locked direction', () => {
  const battle = createBattle({ mode: 'practice', habit: 'charger' });
  const act = (action: 'defend' | 'attack') => {
    assert.equal(selectAction(battle, action), null);
    assert.equal(commitRound(battle).ok, true);
    const events = resolveActions(battle);
    nextRound(battle);
    return events;
  };
  act('defend');
  const windup = battle.enemyPlans.ronin1;
  assert.equal(windup.windup, true);
  assert.equal(act('attack')[0].hits[0].amount, 22);
  assert.equal(battle.enemyPlans.ronin1.action, 'thrust');
  assert.equal(battle.enemyPlans.ronin1.facing, windup.facing);
  assert.equal(act('defend')[1].hits[0].amount, 15);
  assert.equal(battle.enemies[0].charged, false);
});

test('practice can opt into school techniques without changing the default rules', () => {
  assert.equal(createBattle({ mode: 'practice' }).playerTechniques, undefined);
  const practice = createBattle({ mode: 'practice', school: 'moon', habit: 'charger' });
  assert.equal(practice.playerTechniques?.school, 'moon');
  assert.equal(practice.enemies[0].habit, 'charger');
  const group = createBattle({ mode: 'challenge', school: 'mirror' });
  assert.equal(group.playerTechniques?.school, 'mirror');
  assert.equal(group.enemies.length, 3);
});
