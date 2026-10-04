import Phaser from 'phaser';
import './style.css';
import { createBattle, alive, reachable, attackCells, same, movePlayer, undoMove, commitRound, resolveActions, nextRound, previewPlayer, selectAction as planAction, actionNames, vectors, costs, COLS, ROWS, type Point, type Direction, type Skill, type Action } from './rules';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
let battle = createBattle(), epoch = 0, sound = false;
let cursor: Point | null = null, hover: Point | null = null;
let audioContext: AudioContext | undefined, scene: Dojo;
const directionNames: Record<Direction, string> = { N: '北', S: '南', E: '东', W: '西' };
let stageMessage = '';
let lastSummary = '敌人已暗中定招。蓝色是移动范围，金色是预定攻击范围。';
const CELL = 60, LEFT = 80, TOP = 65;
const center = (p: Point) => ({ x: LEFT + p.x * CELL + CELL / 2, y: TOP + p.y * CELL + CELL / 2 });
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function tone(hit = false) {
  if (!sound) return;
  try { audioContext ??= new AudioContext(); void audioContext.resume(); const o = audioContext.createOscillator(), g = audioContext.createGain(); o.connect(g); g.connect(audioContext.destination); o.type = hit ? 'triangle' : 'sine'; o.frequency.setValueAtTime(hit ? 190 : 420, audioContext.currentTime); o.frequency.exponentialRampToValueAtTime(hit ? 65 : 300, audioContext.currentTime + .12); g.gain.setValueAtTime(.07, audioContext.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .16); o.start(); o.stop(audioContext.currentTime + .17); } catch { /* Audio is optional. */ }
}
function message(text: string) { $('#instruction').textContent = text; }
function refresh() {
  if (!scene?.ready) return;
  scene.draw();
  const p = battle.player, playerTurn = battle.phase === 'planning', mode = battle.playerPlan.action;
  $('#round').textContent = `第 ${battle.round} 回合`;
  $('#turn-label').textContent = playerTurn ? '规划行动' : battle.phase === 'moving' ? '同时移动' : battle.phase === 'resolving' ? '招式判定' : battle.phase === 'won' ? '试合胜利' : battle.phase === 'draw' ? '双方倒下' : '试合落败';
  $('#turn-label').classList.toggle('enemy-turn', !playerTurn);
  document.querySelectorAll<HTMLElement>('[data-stage]').forEach(el => el.classList.toggle('active', el.dataset.stage === battle.phase));
  $('#enemy-count').textContent = String(alive(battle).length);
  $('#player-movement').textContent = `刀剑 · 移动力 ${p.move}`;
  $('#movement-values').textContent = `抢位优先值：剑客 ${p.move} · ${battle.enemies.map(e => `${e.name.split('·')[1]} ${e.move}`).join(' · ')}（同值可同格）`;
  $('#hp-text').textContent = `${p.hp} / ${p.maxHp}`; $('#hp-fill').style.width = `${p.hp}%`; $('#hp-fill').classList.toggle('low', p.hp < 30);
  $('#energy-text').textContent = `${p.energy} / 8`;
  $('#energy-dots').innerHTML = Array.from({ length: 8 }, (_, i) => `<span class="${i < p.energy ? 'filled' : ''}"></span>`).join('');
  $('#stance').textContent = `预定朝向：${directionNames[battle.playerPlan.facing]} · ${p.defending ? '防御中，受到伤害减半' : '依据结算时的位置判定命中'}`;
  $('#undo').toggleAttribute('disabled', !playerTurn || !battle.moved);
  for (const action of ['attack', 'defend'] as const) { $(`#${action}`).toggleAttribute('disabled', !playerTurn); $(`#${action}`).classList.toggle('selected', mode === action); $(`#${action}`).setAttribute('aria-pressed', String(mode === action)); }
  document.querySelectorAll<HTMLButtonElement>('[data-skill]').forEach(btn => { const skill = btn.dataset.skill as Skill; btn.disabled = !playerTurn || p.energy < costs[skill]; btn.classList.toggle('selected', mode === skill); btn.setAttribute('aria-pressed', String(mode === skill)); });
  $('#log-round').textContent = `回合 ${battle.round}`;
  $('#battle-log').innerHTML = battle.log.slice(0, 8).map((line, i) => `<li class="${i === 0 ? 'latest' : ''}">${line}</li>`).join('');
  $('#round-summary').textContent = lastSummary;
  if (playerTurn) message(mode ? `已规划${actionNames[mode]}。可以继续调整走位与朝向，然后提交本回合。` : '先选择落点与朝向，再选择招式。双方计划完成后同时结算。');
  else message(stageMessage || (battle.phase === 'won' ? '三名浪人皆已倒下。试合胜利！' : battle.phase === 'draw' ? '双方在同一轮倒下。平局。' : '体力耗尽。调整走位，再挑战一次。'));
  const hint = $('#action-hint'); hint.replaceChildren();
  const bar = document.createElement('div'); bar.className = 'directions';
  const label = document.createElement('span'); label.textContent = '朝向'; bar.append(label);
  for (const dir of ['W', 'N', 'S', 'E'] as Direction[]) { const btn = document.createElement('button'); btn.textContent = directionNames[dir]; btn.setAttribute('aria-label', `朝向${directionNames[dir]}`); btn.setAttribute('aria-pressed', String(battle.playerPlan.facing === dir)); btn.disabled = !playerTurn; btn.onclick = () => face(dir); bar.append(btn); }
  hint.append(bar);
  const plan = document.createElement('p'); plan.className = 'plan-copy';
  const dest = battle.playerPlan.destination;
  plan.textContent = `${battle.moved ? `落点：第 ${dest.x + 1} 列、第 ${dest.y + 1} 行` : '落点：原地'} · ${mode ? actionNames[mode] : '尚未选择招式'}`; hint.append(plan);
  const confirm = document.createElement('button'); confirm.className = 'primary confirm-action'; confirm.id = 'commit-round'; confirm.textContent = playerTurn ? '提交计划 · 结算回合' : '回合结算中'; confirm.disabled = !playerTurn || !mode; confirm.onclick = () => void perform(); hint.append(confirm);
  const note = document.createElement('p'); note.className = 'plan-note'; note.textContent = '浪人已定招。空放也消耗气力，敌人可能进入或离开范围。'; hint.append(note);
}
function face(dir: Direction) { if (battle.phase !== 'planning') return; battle.playerPlan.facing = dir; refresh(); }
function showResult() {
  if (!['won', 'lost', 'draw'].includes(battle.phase)) return;
  $('#result-title').textContent = battle.phase === 'won' ? '剑锋所至，胜负已分。' : battle.phase === 'draw' ? '双刀俱落，试合平局。' : '此番落败，来日再战。';
  $('#result-label').textContent = battle.phase === 'won' ? '试合胜利' : battle.phase === 'draw' ? '试合平局' : '试合落败';
  $('#result-copy').textContent = `历经 ${battle.round} 回合，${battle.phase === 'won' ? `你以 ${battle.player.hp} 点剩余体力击败了三名浪人。` : battle.phase === 'draw' ? '双方同时出招，也在同一轮倒下。' : `仍有 ${alive(battle).length} 名浪人站在道场。预判走位、架刀防御，再试一次。`}`;
  const dialog = $<HTMLDialogElement>('#result'); if (!dialog.open) dialog.showModal();
}
async function perform() {
  const outcome = commitRound(battle); if (!outcome.ok) { message(outcome.message!); return; }
  const current = ++epoch; cursor = null; hover = null;
  stageMessage = '双方计划已锁定。所有人同时移动至预定落点…'; refresh();
  outcome.moves.forEach(m => { if (!same(m.from, m.to)) scene.animateMove(m.id, m.from, m.to); if (m.displaced) scene.popup(m.to, '落到邻格', '#e3c888'); });
  tone(); await delay(650); if (current !== epoch) return;
  const events = resolveActions(battle);
  stageMessage = '移动完成。按照最终站位，同时判定所有招式…'; refresh();
  for (const event of events) {
    if (event.heal) scene.popup(event.at, `+${event.heal}`, '#80d6bf');
    if (event.action === 'defend') scene.popup(event.at, '防御', '#80d6bf');
    if (!['defend', 'heal'].includes(event.action)) scene.slash(event.action, { ...event.at, facing: event.facing }, event.id === 'player');
    const caster = [battle.player, ...battle.enemies].find(f => f.id === event.id)!;
    if (event.missed) scene.popup(caster, `落空${event.energyCost ? ` −${event.energyCost}气` : ''}`, '#e3c888');
    else if (event.energyCost) scene.popup(caster, `−${event.energyCost}气`, '#e3c888', -25);
    event.hits.forEach(h => scene.popup([battle.player, ...battle.enemies].find(f => f.id === h.id)!, `−${h.amount}`, '#ffb9a8'));
  }
  const hits = events.reduce((n, e) => n + e.hits.length, 0), misses = events.filter(e => e.missed).length;
  const player = events.find(e => e.id === 'player')!;
  lastSummary = `第 ${battle.round} 回合：你的${actionNames[player.action]}${player.missed ? '落空' : player.hits.length ? `命中 ${player.hits.length} 人` : player.action === 'heal' ? `恢复 ${player.heal} 体力` : '生效'}${outcome.moves.find(m => m.id === 'player')?.displaced ? '（争位后改落邻格）' : ''}${player.energyCost ? `，消耗 ${player.energyCost} 气力（行动后回气 +1）` : ''}。全场 ${hits} 次命中、${misses} 次落空。`;
  tone(hits > 0); if (player.hits.length || events.some(e => e.hits.some(h => h.id === 'player'))) scene.cameras.main.shake(100, .002);
  await delay(1150); if (current !== epoch) return;
  stageMessage = ''; nextRound(battle); refresh(); showResult();
}
function selectAction(kind: Action) {
  const error = planAction(battle, kind); if (error) { message(error); return; }
  cursor = null; refresh();
}
function restart() { epoch++; scene?.tweens.killAll(); scene?.clearEffects(); battle = createBattle(); cursor = null; hover = null; stageMessage = ''; lastSummary = '敌人已暗中定招。蓝色是移动范围，金色是预定攻击范围。'; $<HTMLDialogElement>('#result').close(); refresh(); }
function boardClick(p: Point) {
  if (battle.phase !== 'planning') return;
  if (movePlayer(battle, p)) { cursor = null; tone(); refresh(); }
  else message(`请选择距回合起点 ${battle.player.move} 格以内的落点。提交之前可以反复调整。`);
}
class Dojo extends Phaser.Scene {
  ready = false; floor!: Phaser.GameObjects.Graphics; overlay!: Phaser.GameObjects.Graphics;
  units = new Map<string, Phaser.GameObjects.Container>(); labels: Phaser.GameObjects.Text[] = []; effects = new Set<Phaser.GameObjects.GameObject>(); ghost!: Phaser.GameObjects.Image;
  create() {
    scene = this; this.floor = this.add.graphics(); this.overlay = this.add.graphics(); this.makeTextures(); this.paintRoom();
    for (const f of [battle.player, ...battle.enemies]) { const sprite = this.add.image(0, -5, f.id === 'player' ? 'swordsman' : 'ronin'), ring = this.add.ellipse(0, 14, 39, 14, 0x182227, .25); this.units.set(f.id, this.add.container(0, 0, [ring, sprite])); }
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => { const p = this.tileAt(pointer); if (p?.x !== hover?.x || p?.y !== hover?.y) { hover = p; this.draw(); } });
    this.input.on('gameout', () => { hover = null; this.draw(); });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => { if (battle.phase !== 'planning') return; $('#game').focus({ preventScroll: true }); const c = center(previewPlayer(battle)); for (const [dir, v] of Object.entries(vectors)) if (Math.hypot(pointer.x - c.x - v.x * 26, pointer.y - c.y - v.y * 26) < 10) { face(dir as Direction); return; } const p = this.tileAt(pointer); if (p) boardClick(p); });
    this.ghost = this.add.image(0, 0, 'swordsman').setAlpha(.5).setDepth(3).setVisible(false);
    this.ready = true; refresh();
  }
  tileAt(p: Point): Point | null { const x = Math.floor((p.x - LEFT) / CELL), y = Math.floor((p.y - TOP) / CELL); return x >= 0 && x < COLS && y >= 0 && y < ROWS ? { x, y } : null; }
  makeTextures() {
    for (const [key, color] of [['swordsman', 0x345f75], ['ronin', 0x744139]] as const) {
      const g = this.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0x131b23); g.fillEllipse(27, 50, 11, 13); g.fillEllipse(43, 50, 11, 13);
      g.fillStyle(color); g.fillTriangle(35, 22, 17, 48, 53, 48); g.fillRoundedRect(23, 22, 24, 24, 5);
      g.lineStyle(2, 0x1c2b30); g.lineBetween(35, 33, 30, 46); g.lineBetween(35, 33, 40, 46);
      g.fillStyle(0xd9c494); g.fillRect(23, 31, 24, 4); g.fillStyle(color); g.fillEllipse(19, 29, 12, 22); g.fillEllipse(51, 29, 12, 22);
      g.fillStyle(0xe2c29a); g.fillCircle(18, 20, 4); g.fillCircle(51, 18, 4);
      g.lineStyle(3, 0x263131); g.lineBetween(50, 22, 50, 13); g.lineStyle(3, 0xeee9cc); g.lineBetween(50, 13, 50, 0); g.lineStyle(1, 0xffffff); g.lineBetween(49, 12, 49, 0); g.lineStyle(3, 0xa5946c); g.lineBetween(44, 14, 55, 14);
      g.fillStyle(0xe2c29a); g.fillCircle(35, 17, 9); g.fillStyle(0x1e2328); g.fillEllipse(35, 13, 19, 12); g.fillCircle(35, 5, 4);
      if (key === 'ronin') { g.fillStyle(0x303236); g.fillEllipse(35, 12, 28, 11); g.lineStyle(1, 0x9c8461); g.strokeEllipse(35, 12, 28, 11); }
      g.generateTexture(key, 70, 64); g.destroy();
    }
  }
  paintRoom() {
    const g = this.floor; g.fillStyle(0x2d2925); g.fillRect(0, 0, 820, 660);
    for (let x = 0; x < 820; x += 26) { g.fillStyle(x % 52 ? 0x40352b : 0x493c2e); g.fillRect(x, 0, 24, 660); }
    g.fillStyle(0x171d1e, .45); g.fillRect(LEFT - 10, TOP - 10, 680, 560); g.fillStyle(0x8a8665); g.fillRect(LEFT, TOP, 660, 540);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const px = LEFT + x * CELL, py = TOP + y * CELL; g.fillStyle((x + y) % 2 ? 0xa5a17b : 0xaaa67f); g.fillRect(px + 2, py + 2, CELL - 4, CELL - 4); g.lineStyle(1, 0x797851, .17); for (let i = 5; i < CELL - 3; i += 4) g.lineBetween(px + i, py + 4, px + i, py + CELL - 4); g.lineStyle(1, 0xe3d3a1, .14); g.strokeRect(px + 4, py + 4, CELL - 8, CELL - 8); }
    for (const side of [14, 770]) { g.fillStyle(0xc9c8ac); g.fillRect(side, TOP, 36, 540); g.lineStyle(3, 0x50473a); for (let y = TOP; y <= TOP + 540; y += 45) g.lineBetween(side, y, side + 36, y); g.lineBetween(side + 18, TOP, side + 18, TOP + 540); g.strokeRect(side, TOP, 36, 540); }
    g.fillStyle(0x201f1b); g.fillRect(310, 6, 200, 44); g.lineStyle(1, 0x938568); g.strokeRect(313, 9, 194, 38);
    this.add.text(410, 28, '無 心 道 場', { fontFamily: 'serif', fontSize: '20px', color: '#d2c29b' }).setOrigin(.5);
    this.add.text(410, 636, '一 人 一 刀   ·   三 人 試 合', { fontFamily: 'serif', fontSize: '14px', color: '#b3a58a' }).setOrigin(.5);
  }
  draw() {
    if (!this.ready) return;
    const g = this.overlay; g.clear(); this.labels.forEach(t => t.destroy()); this.labels = []; const playerTurn = battle.phase === 'planning', mode = battle.playerPlan.action, preview = previewPlayer(battle);
    if (playerTurn) for (const p of reachable(battle.player)) { g.fillStyle(0x2e7b9c, .24); g.fillRoundedRect(LEFT + p.x * CELL + 3, TOP + p.y * CELL + 3, CELL - 6, CELL - 6, 3); }
    if (playerTurn) for (const p of attackCells(preview, mode ?? 'attack')) { g.fillStyle(mode === 'crescent' ? 0xc67446 : 0xefc96f, mode ? .42 : .27); g.fillRect(LEFT + p.x * CELL + 3, TOP + p.y * CELL + 3, CELL - 6, CELL - 6); g.lineStyle(1, 0xf0cf83, .65); g.strokeRect(LEFT + p.x * CELL + 3, TOP + p.y * CELL + 3, CELL - 6, CELL - 6); }
    const planned = center(preview), origin = center(battle.player);
    this.ghost.setVisible(playerTurn && battle.moved).setPosition(planned.x, planned.y - 5).setRotation({ N: 0, E: Math.PI / 2, S: Math.PI, W: -Math.PI / 2 }[preview.facing]);
    if (playerTurn && battle.moved) { g.lineStyle(2, 0x9bd6eb, .7); g.lineBetween(origin.x, origin.y, planned.x, planned.y); g.strokeCircle(planned.x, planned.y, 22); this.labels.push(this.add.text(planned.x, planned.y + 35, '预定落点', {fontSize:'12px', color:'#163d4a', fontStyle:'bold'}).setOrigin(.5)); }
    const mark = cursor ?? hover; if (mark && playerTurn) { g.lineStyle(2, 0xf7ecd1, .85); g.strokeRoundedRect(LEFT + mark.x * CELL + 3, TOP + mark.y * CELL + 3, CELL - 6, CELL - 6, 2); }
    for (const f of [battle.player, ...battle.enemies]) {
      const unit = this.units.get(f.id)!, pos = this.visualPosition(f, f.id);
      const sharing = [battle.player, ...alive(battle)].filter(other => other.hp > 0 && same(other, f)).length; unit.setScale(sharing > 1 ? .66 : 1); unit.setVisible(f.hp > 0);
      if (!this.tweens.isTweening(unit)) unit.setPosition(pos.x, pos.y);
      (unit.list[1] as Phaser.GameObjects.Image).setRotation({ N: 0, E: Math.PI / 2, S: Math.PI, W: -Math.PI / 2 }[f.facing]);
      if (f.hp <= 0) continue;
      g.fillStyle(0x172527, .85); g.fillRoundedRect(pos.x - 20, pos.y + 24, 40, 5, 2); g.fillStyle(f.id === 'player' ? 0x5da5c2 : 0xbf6553); g.fillRoundedRect(pos.x - 20, pos.y + 24, 40 * f.hp / f.maxHp, 5, 2);
      this.labels.push(this.add.text(pos.x, pos.y + 34, f.id === 'player' ? `你 · ${f.move}` : `${f.name.split('·')[1]} · ${f.move}`, { fontFamily: 'sans-serif', fontSize: '12px', color: '#252d2d' }).setOrigin(.5));
      if (f.id === 'player') { g.lineStyle(2, f.defending ? 0x94d9c2 : 0x9bd6eb, .8); g.strokeEllipse(pos.x, pos.y + 8, 45, 23);
        if (playerTurn) for (const [dir, v] of Object.entries(vectors)) { const dx = planned.x + v.x * 26, dy = planned.y + v.y * 26; g.fillStyle(preview.facing === dir ? 0xf5d384 : 0x2d484b, .9); g.fillCircle(dx, dy, 7); g.lineStyle(1, preview.facing === dir ? 0x392e1e : 0x96bdc3); g.lineBetween(dx - v.x * 2 - v.y * 2, dy - v.y * 2 + v.x * 2, dx + v.x * 2, dy + v.y * 2); g.lineBetween(dx + v.x * 2, dy + v.y * 2, dx - v.x * 2 + v.y * 2, dy - v.y * 2 - v.x * 2); }
      }
    }
  }
  visualPosition(p: Point, id?: string): Point {
    const c = center(p); if (!id) return c;
    const sharing = [battle.player, ...alive(battle)].filter(f => f.hp > 0 && same(f, p));
    const index = sharing.findIndex(f => f.id === id);
    if (sharing.length < 2 || index < 0) return c;
    const angle = Math.PI * 2 * index / sharing.length;
    return { x: c.x + Math.cos(angle) * 16, y: c.y + Math.sin(angle) * 14 };
  }
  animateMove(id: string, from: Point, to: Point) { const unit = this.units.get(id)!; this.tweens.killTweensOf(unit); const start = center(from), end = this.visualPosition(to, id); unit.setPosition(start.x, start.y); this.tweens.add({ targets: unit, x: end.x, y: end.y, duration: 230, ease: 'Sine.easeInOut' }); }
  clearEffects() { this.effects.forEach(e => e.destroy()); this.effects.clear(); }
  fadeEffect(object: Phaser.GameObjects.Text | Phaser.GameObjects.Graphics, duration: number, y?: number) { this.effects.add(object); this.tweens.add({ targets: object, alpha: 0, ...(y !== undefined ? { y } : {}), duration, onComplete: () => { object.destroy(); this.effects.delete(object); } }); }
  popup(p: Point & { id?: string }, value: string, color: string, offset = 0) { const c = this.visualPosition(p, p.id), text = this.add.text(c.x, c.y - 24 + offset, value, { fontSize: '20px', fontFamily: 'sans-serif', fontStyle: 'bold', color, stroke: '#212b2c', strokeThickness: 4 }).setOrigin(.5).setDepth(100); this.fadeEffect(text, 850, c.y - 68 + offset); }
  slash(kind: Action, actor: Point & { facing: Direction }, player: boolean) { const g = this.add.graphics().setDepth(90), c = center(actor), v = vectors[actor.facing]; g.lineStyle(player ? 5 : 3, player ? 0xffebbd : 0xff9d82, .9); if (kind === 'crescent') g.strokeCircle(c.x, c.y, 65); else if (kind === 'thrust') g.lineBetween(c.x, c.y, c.x + v.x * 170, c.y + v.y * 170); else { const x = c.x + v.x * 50, y = c.y + v.y * 50; g.lineBetween(x - 24, y + 21, x + 24, y - 21); } this.fadeEffect(g, 500); }

}
new Phaser.Game({ type: Phaser.AUTO, width: 820, height: 660, parent: 'game', backgroundColor: '#2d2925', scene: Dojo, antialias: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, input: { keyboard: false } });
$('#attack').onclick = () => selectAction('attack'); $('#defend').onclick = () => selectAction('defend');
document.querySelectorAll<HTMLButtonElement>('[data-skill]').forEach(btn => btn.onclick = () => selectAction(btn.dataset.skill as Skill));
$('#undo').onclick = () => { if (undoMove(battle)) { refresh(); } };
$('#restart').onclick = restart; $('#play-again').onclick = restart; $('#view-board').onclick = () => $<HTMLDialogElement>('#result').close();
$('#help-toggle').onclick = () => $<HTMLDialogElement>('#help').showModal(); document.querySelectorAll<HTMLButtonElement>('.close-dialog,.close-help').forEach(btn => btn.onclick = () => $<HTMLDialogElement>('#help').close());
$('#sound-toggle').onclick = () => { sound = !sound; $('#sound-toggle').textContent = `音效：${sound ? '开' : '关'}`; $('#sound-toggle').setAttribute('aria-pressed', String(sound)); tone(); };
window.addEventListener('keydown', event => {
  if ($<HTMLDialogElement>('#help').open || $<HTMLDialogElement>('#result').open || battle.phase !== 'planning' || (event.target instanceof HTMLElement && event.target.tagName === 'BUTTON' && event.key === 'Enter')) return;
  const directions: Record<string, Direction> = { w: 'N', a: 'W', s: 'S', d: 'E' }; if (directions[event.key.toLowerCase()]) { face(directions[event.key.toLowerCase()]); event.preventDefault(); }
  const moves: Record<string, Point> = { ArrowUp: vectors.N, ArrowRight: vectors.E, ArrowDown: vectors.S, ArrowLeft: vectors.W };
  if (moves[event.key]) { event.preventDefault(); $('#game').focus({ preventScroll: true }); const p = cursor ?? previewPlayer(battle), v = moves[event.key]; cursor = { x: Phaser.Math.Clamp(p.x + v.x, 0, COLS - 1), y: Phaser.Math.Clamp(p.y + v.y, 0, ROWS - 1) }; scene.draw(); message(`已选择第 ${cursor.x + 1} 列、第 ${cursor.y + 1} 行，按回车确认。`); }
  if (event.key === 'Enter' && cursor) { event.preventDefault(); boardClick(cursor); }
  if (event.key === 'Escape') { battle.playerPlan.action = null; cursor = null; undoMove(battle); refresh(); }
});
Object.defineProperty(window, '__dojo', { get: () => JSON.parse(JSON.stringify({ ...battle, preview: previewPlayer(battle) })) });
