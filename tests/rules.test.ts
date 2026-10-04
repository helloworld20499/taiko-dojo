import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, movePlayer, undoMove, selectAction, commitRound, resolveActions, nextRound, attackCells, actionTraits, same, distance, type Battle, type Action, type Direction } from '../src/rules';
function isolate(b: Battle) { b.enemies.slice(1).forEach(e => e.hp = 0); }
function enemyPlan(b: Battle, x: number, y: number, action: Action = 'attack', facing: Direction = 'S') { b.enemyPlans[b.enemies[0].id] = { destination: { x, y }, facing, action }; }
function resolve(b: Battle, action: Action) { assert.equal(selectAction(b, action), null); assert.equal(commitRound(b).ok, true); return resolveActions(b); }

test('planning is reversible and does not change actual position, HP or energy', () => {
  const b = createBattle(), plans = JSON.stringify(b.enemyPlans);
  assert.equal(movePlayer(b, { x: 5, y: 3 }), true); assert.equal(b.player.y, 6);
  assert.equal(movePlayer(b, { x: 8, y: 6 }), true); assert.equal(movePlayer(b, { x: 9, y: 6 }), false);
  assert.equal(movePlayer(b, { x: -1, y: 6 }), false); assert.equal(movePlayer(b, { x: 5.5, y: 6 }), false);
  selectAction(b, 'crescent'); selectAction(b, 'thrust');
  assert.equal(b.player.energy, 3); assert.equal(b.player.hp, 100); assert.equal(JSON.stringify(b.enemyPlans), plans);
  assert.equal(undoMove(b), true); assert.deepEqual(b.playerPlan.destination, { x: 5, y: 6 });
});
test('empty crescent can be committed and spends energy despite missing', () => {
  const b = createBattle(); b.enemies.forEach(e => e.hp = 0);
  const events = resolve(b, 'crescent'), event = events.find(e => e.id === 'player')!;
  assert.equal(event.missed, true); assert.equal(event.hits.length, 0); assert.equal(b.player.energy, 1);
  assert.ok(b.log.some(line => line.includes('半月斩落空')));
});
test('crescent hits an enemy entering the planned area even when initially empty', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 3 }); enemyPlan(b, 5, 5, 'defend');
  const events = resolve(b, 'crescent'); assert.equal(events[0].hits[0].id, 'ronin1'); assert.equal(events[0].hits[0].amount, 13); assert.equal(b.enemies[0].hp, 39);
});
test('an enemy leaving the area dodges; its locked attack can also miss a moving player', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 5 }); enemyPlan(b, 5, 3, 'attack', 'S');
  movePlayer(b, { x: 7, y: 6 }); const events = resolve(b, 'crescent');
  assert.equal(events.every(e => e.missed), true); assert.equal(b.player.hp, 100); assert.equal(b.enemies[0].hp, 52);
});
test('thrust hits final positions along the locked facing, not the old target position', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 8, y: 5 }); enemyPlan(b, 8, 6, 'attack', 'W'); b.playerPlan.facing = 'E';
  const events = resolve(b, 'thrust'); assert.equal(events[0].hits[0].amount, 34); assert.equal(b.enemies[0].hp, 18);
});
test('equal movement values share destinations and ordinary attacks miss same-cell opponents', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 4, move: 3 }); enemyPlan(b, 5, 5); movePlayer(b, { x: 5, y: 5 }); selectAction(b, 'crescent');
  const movement = commitRound(b); assert.deepEqual(movement.moves.map(m => m.to), [{ x: 5, y: 5 }, { x: 5, y: 5 }]);
  assert.equal(b.player.y, 5); assert.equal(b.enemies[0].y, 5);
  const events = resolveActions(b); assert.equal(events.every(e=>e.missed), true); assert.equal(events[0].energyCost, 3); assert.equal(b.player.energy,1); assert.equal(b.player.hp,100); assert.equal(b.enemies[0].hp,52);
});
test('movement into an occupied cell does not cancel other planned movements', () => {
  const b = createBattle(); b.enemies[2].hp = 0; Object.assign(b.enemies[0], { x: 5, y: 4 }); Object.assign(b.enemies[1], { x: 4, y: 6 });
  movePlayer(b, { x: 5, y: 5 }); selectAction(b, 'defend'); enemyPlan(b, 5, 5);
  b.enemyPlans.ronin2 = { destination: { x: 5, y: 6 }, facing: 'N', action: 'attack' };
  const moves = commitRound(b).moves; assert.equal(b.player.y, 5); assert.equal(moves.find(m=>m.id==='ronin1')!.displaced,true); assert.equal(distance(b.player,b.enemies[0]),1); assert.deepEqual({x:b.enemies[1].x,y:b.enemies[1].y},{x:5,y:6});
});
test('movement permits simultaneous swaps', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], { x: 5, y: 5 }); enemyPlan(b, 5, 6); movePlayer(b, { x: 5, y: 5 }); selectAction(b, 'defend');
  commitRound(b); assert.equal(b.player.y, 5); assert.equal(b.enemies[0].y, 6);
});
test('a missed skill does not revert either side movement, facing, or energy expenditure', () => {
  const b = createBattle(); isolate(b); Object.assign(b.enemies[0], {x:5,y:5}); enemyPlan(b,5,3,'thrust','N');
  movePlayer(b,{x:7,y:6}); b.playerPlan.facing='E';
  const events=resolve(b,'crescent'); assert.equal(events.every(e=>e.missed),true);
  assert.deepEqual({x:b.player.x,y:b.player.y},{x:7,y:6}); assert.equal(b.player.facing,'E'); assert.equal(b.player.energy,1);
  assert.deepEqual({x:b.enemies[0].x,y:b.enemies[0].y},{x:5,y:3}); assert.equal(b.enemies[0].energy,2);
  assert.equal(events[0].energyCost,3); assert.equal(events[1].energyCost,2);
  nextRound(b); assert.deepEqual(b.playerPlan.destination,{x:7,y:6});
});
test('defense is active for simultaneous attacks; recovery is capped and clears on next round', () => {
  const b = createBattle(); isolate(b); b.player.energy = 7; Object.assign(b.enemies[0], { x: 5, y: 5 }); enemyPlan(b, 5, 5);
  resolve(b, 'defend'); assert.equal(b.player.hp, 94); assert.equal(b.player.energy, 8); assert.equal(b.player.defending, true);
  nextRound(b); assert.equal(b.player.defending, false); assert.equal(b.round, 2); assert.equal(b.phase, 'planning');
  b.player.hp = 85; enemyPlan(b, 5, 5, 'defend'); const events = resolve(b, 'heal'); assert.equal(events[0].heal, 15); assert.equal(b.player.hp, 100);
});
test('all committed strikes execute, including simultaneous lethal attacks producing a draw', () => {
  const b = createBattle(); isolate(b); Object.assign(b.player, { hp: 10 }); Object.assign(b.enemies[0], { x: 5, y: 5, hp: 22 }); enemyPlan(b, 5, 5);
  const events = resolve(b, 'attack'); assert.equal(events.every(e => e.hits.length === 1), true); assert.equal(b.player.hp, 0); assert.equal(b.enemies[0].hp, 0); assert.equal(b.phase, 'draw'); nextRound(b); assert.equal(b.phase, 'draw');
});
test('insufficient energy and missing action reject commits without mutation; double resolve is inert', () => {
  const b = createBattle(); b.player.energy = 1;
  assert.equal(selectAction(b, 'crescent')?.includes('气力不足'), true); assert.equal(commitRound(b).ok, false); assert.equal(b.phase, 'planning');
  resolve(b, 'attack'); const snapshot = JSON.stringify(b); assert.deepEqual(resolveActions(b), []); assert.equal(JSON.stringify(b), snapshot); assert.equal(commitRound(b).ok, false);
});
test('enemy plans remain fixed while player revises plan; enemies can use skills and miss', () => {
  const b = createBattle(), before = JSON.stringify(b.enemyPlans); movePlayer(b, { x: 8, y: 6 }); b.playerPlan.facing = 'E'; selectAction(b, 'defend');
  assert.equal(JSON.stringify(b.enemyPlans), before); const events = resolve(b, 'defend');
  assert.ok(events.some(e => e.id !== 'player' && e.action === 'crescent')); assert.ok(events.some(e => e.id !== 'player' && e.missed));
});
test('higher movement value occupies the requested cell, lower values use reachable neighbors', () => {
  const b=createBattle(); isolate(b); b.player.move=2; Object.assign(b.enemies[0],{x:5,y:3,move:4}); enemyPlan(b,5,5); movePlayer(b,{x:5,y:5}); selectAction(b,'crescent');
  const from={x:b.player.x,y:b.player.y}; const result=commitRound(b);
  assert.deepEqual({x:b.enemies[0].x,y:b.enemies[0].y},{x:5,y:5}); assert.equal(result.moves[0].displaced,true);
  assert.ok(distance(b.player,{x:5,y:5})===1); assert.ok(distance(b.player,from)<=2);
  const events=resolveActions(b);assert.equal(events[0].energyCost,3);assert.equal(events[0].at.x,b.player.x);assert.equal(events[0].at.y,b.player.y);
});
test('three equal-value fighters can all share a cell, but a slower one cannot', () => {
  const b=createBattle(); b.enemies[0].move=3; b.enemies[1].move=3; b.enemies[2].move=2;
  movePlayer(b,{x:5,y:3});selectAction(b,'defend');
  for(const e of b.enemies)b.enemyPlans[e.id]={destination:{x:5,y:3},facing:'S',action:'attack'};
  commitRound(b); assert.ok([b.player,b.enemies[0],b.enemies[1]].every(f=>same(f,{x:5,y:3})));assert.equal(same(b.enemies[2],b.player),false);
  assert.ok(Math.max(Math.abs(b.enemies[2].x-5),Math.abs(b.enemies[2].y-3))===1);
});
test('edge displacement stays in bounds and within the slower fighter allowance', () => {
  const b=createBattle();isolate(b);Object.assign(b.player,{x:0,y:1,move:1});Object.assign(b.enemies[0],{x:1,y:0,move:3});
  movePlayer(b,{x:0,y:0});enemyPlan(b,0,0);selectAction(b,'defend');commitRound(b);
  assert.deepEqual({x:b.player.x,y:b.player.y},{x:0,y:1});assert.equal(same(b.player,b.enemies[0]),false);
});
test('priority resolution does not depend on enemy array order', () => {
  const make=()=>{const b=createBattle();movePlayer(b,{x:5,y:3});selectAction(b,'defend');for(const e of b.enemies)b.enemyPlans[e.id]={destination:{x:5,y:3},facing:'S',action:'defend'};return b;};
  const a=make(),b=make();b.enemies.reverse();
  const positions=(battle:Battle)=>Object.fromEntries(commitRound(battle).moves.sort((x,y)=>x.id.localeCompare(y.id)).map(m=>[m.id,m.to]));
  assert.deepEqual(positions(a),positions(b));
});
test('current attacks exclude own cell; an explicitly configured martial art can include it', () => {
  const b=createBattle();isolate(b);Object.assign(b.enemies[0],{x:5,y:5,move:3});enemyPlan(b,5,5,'defend');movePlayer(b,{x:5,y:5});
  for(const action of ['attack','crescent','thrust'] as const)assert.equal(attackCells(b.player,action).some(p=>same(p,b.player)),false);
  try{actionTraits.crescent.affectsOwnCell=true;const events=resolve(b,'crescent');assert.equal(events[0].hits[0].id,'ronin1');assert.equal(b.player.hp,100);}finally{actionTraits.crescent.affectsOwnCell=false;}
});
test('a full encounter is winnable with valid movement allowances and independent energy', () => {
  const b = createBattle();
  for (let i = 0; i < 40 && b.phase === 'planning'; i++) {
    const action: Action = b.player.hp < 40 && b.player.energy >= 3 ? 'heal' : b.player.energy >= 3 ? 'crescent' : 'defend';
    selectAction(b,action);const result=commitRound(b);assert.equal(result.ok,true);
    for(const move of result.moves){const f=[b.player,...b.enemies].find(f=>f.id===move.id)!;assert.ok(distance(move.from,move.to)<=f.move);}
    resolveActions(b);
    assert.ok([b.player,...b.enemies].every(e=>e.energy>=0&&e.energy<=8));nextRound(b);
  }
  assert.equal(b.phase, 'won');
});
