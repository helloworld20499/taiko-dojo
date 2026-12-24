import { actionNames, commitRound, finishMove, fighters, lockFacing, resolveActions, selectAction, type Action, type Battle } from './rules';

export function previewRound(battle: Battle, action: Action) {
  if (battle.phase !== 'planning') return null;
  const projected = structuredClone(battle);
  const before = fighters(battle);
  if (projected.planningStep === 'move' && (projected.moved || action === 'attack')) finishMove(projected);
  if (projected.planningStep === 'facing' && action === 'attack') {
    if (!lockFacing(projected)) return null;
  } else if (selectAction(projected, action)) return null;
  if (!commitRound(projected).ok) return null;
  const events = resolveActions(projected);
  const outcomes = before.map(fighter => {
    const after = fighter.id === 'player' ? projected.player : projected.enemies.find(enemy => enemy.id === fighter.id)!;
    const blade = events.reduce((total, event) => total + (event.hits.find(hit => hit.id === fighter.id)?.amount ?? 0), 0);
    const borrowed = fighter.id === 'player' ? 0 : events
      .filter(event => event.id !== 'player')
      .reduce((total, event) => total + (event.hits.find(hit => hit.id === fighter.id)?.amount ?? 0), 0);
    const ground = projected.hazardHits?.find(hit => hit.id === fighter.id)?.amount ?? 0;
    return { id: fighter.id, name: fighter.name, hp: fighter.hp, nextHp: after.hp, blade, borrowed, ground };
  });
  return { action: actionNames[action], outcomes };
}
