import Phaser from 'phaser';
import './style.css';
import { createBattle, alive, fighters, same, distance, clampDestination, inAttackRange, movePlayer, finishMove, setFacing, lockFacing, undoMove, commitRound, resolveActions, nextRound, previewPlayer, selectAction as planAction, actionNames, costs, ranges, habitInfo, type EnemyHabit, type BattleMode, type Point, type Skill, type Action, type ActionEvent, type MoveEvent } from './rules';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
let battle = createBattle({ mode: 'practice' }), epoch = 0, sound = false, dragging = false, reviewing = false;
let rangePreview: Action | null = null;
let pressedActionPointer: number | null = null;
let dragOffset: Point = { x: 0, y: 0 };
let audioContext: AudioContext | undefined, scene: Dojo;
let lastEvents: ActionEvent[] = [], lastMoves: MoveEvent[] = [];
const CELL = 60, LEFT = 80, TOP = 65;
const center = (p: Point) => ({ x: LEFT + (p.x + .5) * CELL, y: TOP + (p.y + .5) * CELL });
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const bearing = (angle: number) => `${Math.round(((angle * 180 / Math.PI + 90) % 360 + 360) % 360)}°`;
let stageMessage = '', lastSummary = '拖动剑客选择落点。蓝色圆圈表示本回合的移动距离。';
function tone(hit = false) {
  if (!sound) return;
  try { audioContext ??= new AudioContext(); void audioContext.resume(); const o = audioContext.createOscillator(), g = audioContext.createGain(); o.connect(g); g.connect(audioContext.destination); o.type = hit ? 'triangle' : 'sine'; o.frequency.setValueAtTime(hit ? 190 : 420, audioContext.currentTime); o.frequency.exponentialRampToValueAtTime(hit ? 65 : 300, audioContext.currentTime + .12); g.gain.setValueAtTime(.07, audioContext.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .16); o.start(); o.stop(audioContext.currentTime + .17); } catch { /* Optional audio. */ }
}
function message(text: string) { $('#instruction').textContent = text; }
function aim(angle: number) {
  if (!setFacing(battle, angle)) return;
  scene.draw(); $('#stance').textContent = `到达朝向：${bearing(battle.playerPlan.facing)} · 选定方向即出刀（正北为 0°）`;
  const slider = document.querySelector<HTMLInputElement>('#facing-angle'); if (slider) slider.value = String((angle * 180 / Math.PI + 90 + 360) % 360);
}
function refresh() {
  if (!scene?.ready) return;
  scene.draw();
  const p = battle.player, planning = battle.phase === 'planning', step = battle.planningStep, mode = battle.playerPlan.action;
  const canAct = planning && !battle.moved && step !== 'facing' && !dragging && !reviewing;
  $('#round').textContent = `第 ${battle.round} 回合`;
  $('#turn-label').textContent = planning ? ({ move: '准备 · 移动', facing: '选方向 · 普攻', action: '准备 · 出招' }[step]) : battle.phase === 'moving' ? '同时移动' : battle.phase === 'resolving' ? '招式判定' : battle.phase === 'won' ? '试合胜利' : battle.phase === 'draw' ? '双方倒下' : '试合落败';
  $('#turn-label').classList.toggle('enemy-turn', !planning);
  document.querySelectorAll<HTMLElement>('[data-stage]').forEach(el => el.classList.toggle('active', el.dataset.stage === battle.phase));
  $('#battle-title').textContent = battle.mode === 'practice' ? '一对一练习' : '以一敌三';
  $('#habit-control').hidden = battle.mode !== 'practice';
  $('#habit-description').textContent = battle.mode === 'practice' ? habitInfo[battle.practiceHabit].description : '赤、玄主动追击，灰偏向守势。切换模式会重新开始。';
  $('#arena-goal').textContent = battle.mode === 'practice' ? '击败练习对手' : '击败所有浪人';
  $('#enemy-count').textContent = String(alive(battle).length);
  $('#player-movement').textContent = `刀剑 · 移动距离 ${p.move}`;
  $('#movement-values').textContent = `移动距离：你 ${p.move} · ${battle.enemies.map(e => `${e.name} ${e.move}`).join(' · ')} ｜ 自由落点 · 允许重叠`;
  $('#hp-text').textContent = `${p.hp} / ${p.maxHp}`; $('#hp-fill').style.width = `${p.hp / p.maxHp * 100}%`; $('#hp-fill').classList.toggle('low', p.hp < 30);
  $('#energy-text').textContent = `${p.energy} / 8`;
  $('#energy-dots').innerHTML = Array.from({ length: 8 }, (_, i) => `<span class="${i < p.energy ? 'filled' : ''}"></span>`).join('');
  $('#stance').textContent = `到达朝向：${bearing(battle.playerPlan.facing)} · ${planning && step === 'move' ? '移动后可转向' : step === 'facing' && planning ? '选方向即普攻' : '已锁定'}（正北为 0°）`;
  $('#undo').toggleAttribute('disabled', !planning);
  for (const action of ['attack', 'defend'] as const) { $(`#${action}`).toggleAttribute('disabled', !canAct); $(`#${action}`).classList.toggle('selected', mode === action); $(`#${action}`).setAttribute('aria-pressed', String(mode === action)); }
  document.querySelectorAll<HTMLButtonElement>('[data-skill], [data-quick-skill]').forEach(btn => { const skill = (btn.dataset.skill ?? btn.dataset.quickSkill) as Skill; btn.disabled = !canAct || p.energy < costs[skill]; btn.classList.toggle('selected', mode === skill); btn.setAttribute('aria-pressed', String(mode === skill)); });
  $('#log-round').textContent = `回合 ${battle.round}`;
  $('#battle-log').innerHTML = battle.log.slice(0, 12).map((line, i) => `<li class="${i === 0 ? 'latest' : ''}">${line}</li>`).join('');
  $('#round-summary').textContent = lastSummary;
  $('#review-round').toggleAttribute('disabled', !lastEvents.length || !planning);
  $('#review-round').textContent = reviewing ? '返回本轮规划' : '查看上轮范围';
  if (rangePreview && canAct) message(`${actionNames[rangePreview]}范围预览 · 保持当前朝向。敌人可能移动，以最终位置判定。`);
  else if (reviewing) message('上轮复盘：蓝线表示走位，金色是你的攻击范围，红色是敌人的攻击范围。');
  else if (planning) message(step === 'facing' ? '移动鼠标或拖动设置攻击方向，选定方向即普通攻击；Esc 返回原地。' : '拖动落点后选方向即普攻；点击防御或技能，原地立即行动。');
  else message(stageMessage || '试合结束，可查看战场或重新挑战。');
  const hint = $('#action-hint'); hint.replaceChildren();
  if (step === 'facing' && planning) {
    const label = document.createElement('label'); label.className = 'angle-control'; label.textContent = '选择攻击方向 · 松开滑条即出刀';
    const slider = document.createElement('input'); slider.id = 'facing-angle'; slider.type = 'range'; slider.min = '0'; slider.max = '359'; slider.step = '1'; slider.value = String((battle.playerPlan.facing * 180 / Math.PI + 90 + 360) % 360); slider.disabled = reviewing;
    slider.setAttribute('aria-label', '攻击方向角度'); slider.oninput = () => aim(Number(slider.value) * Math.PI / 180 - Math.PI / 2); slider.onchange = () => finishAttack(); label.append(slider); hint.append(label);
  }
  const plan = document.createElement('p'); plan.className = 'plan-copy'; plan.textContent = `${battle.moved ? `移动 ${distance(p, battle.playerPlan.destination).toFixed(2)} / ${p.move}` : '原地'} · 朝向 ${bearing(battle.playerPlan.facing)} · ${mode ? actionNames[mode] : '尚未选招'}`; hint.append(plan);
  const note = document.createElement('p'); note.className = 'plan-note'; note.textContent = '敌人已暗中定招。按最终位置判定，范围内敌人全部命中；落空也消耗气力。'; hint.append(note);
}
function selectAction(kind: Action) { if (reviewing || dragging) return; const error = planAction(battle, kind); if (error) message(error); else void perform(); }
function finishAttack() { if (reviewing || !lockFacing(battle)) return; void perform(); }
async function perform() {
  if (reviewing) return;
  const outcome = commitRound(battle); if (!outcome.ok) { message(outcome.message!); return; }
  rangePreview = null; pressedActionPointer = null;
  const current = ++epoch; lastMoves = outcome.moves;
  stageMessage = '计划已锁定。所有人同时移动，允许交叉与重叠。'; refresh();
  outcome.moves.forEach(m => scene.animateMove(m.id, m.from, m.to)); tone();
  await delay(320); if (current !== epoch) return;
  stageMessage = '落点与朝向已确定。亮出双方攻击范围…'; refresh(); scene.showPlannedRanges();
  await delay(180); if (current !== epoch) return;
  lastEvents = resolveActions(battle); stageMessage = '所有招式同时判定。范围内敌人全部命中。'; refresh();
  for (const event of lastEvents) {
    if (event.action === 'heal') scene.popup(event.at, `调息 +${event.heal}`, '#80d6bf', event.id);
    else if (event.action === 'defend') scene.popup(event.at, '防御', '#80d6bf', event.id);
    else scene.strike(event);
    if (event.missed) scene.popup(event.at, `落空${event.energyCost ? ` −${event.energyCost}气` : ''}`, '#e3c888', event.id);
    else if (event.energyCost) scene.popup(event.at, `−${event.energyCost}气`, '#e3c888', event.id, -20);
    event.hits.forEach(h => { const target = [battle.player, ...battle.enemies].find(f => f.id === h.id)!; scene.popup(target, `−${h.amount}`, '#ffb9a8', h.id); const unit = scene.units.get(h.id)!; scene.tweens.add({ targets: unit, alpha: .3, duration: 85, yoyo: true, repeat: 2 }); });
  }
  const player = lastEvents.find(e => e.id === 'player')!, hits = lastEvents.reduce((n, e) => n + e.hits.length, 0);
  lastSummary = `第 ${battle.round} 回合：你的${actionNames[player.action]}${player.missed ? '落空' : player.hits.length ? `命中 ${player.hits.length} 人` : player.action === 'heal' ? `恢复 ${player.heal} 体力` : '生效'}${player.energyCost ? `，消耗 ${player.energyCost} 气力` : ''}。全场 ${hits} 次命中。行动后回气 +1，受击额外回气。`;
  tone(hits > 0); if (hits) scene.cameras.main.shake(100, .002);
  await delay(650); if (current !== epoch) return;
  stageMessage = ''; nextRound(battle); refresh(); showResult();
}
function showResult() {
  if (!['won', 'lost', 'draw'].includes(battle.phase)) return;
  $('#result-title').textContent = battle.phase === 'won' ? '剑锋所至，胜负已分。' : battle.phase === 'draw' ? '双刀俱落，试合平局。' : '此番落败，来日再战。';
  $('#result-label').textContent = battle.phase === 'won' ? '试合胜利' : battle.phase === 'draw' ? '试合平局' : '试合落败';
  $('#result-copy').textContent = `历经 ${battle.round} 回合，${battle.phase === 'won' ? `你以 ${battle.player.hp} 点体力击败了${battle.enemies.length === 1 ? '练习对手' : '三名浪人'}。` : battle.phase === 'draw' ? '双方在同一轮倒下。' : '体力耗尽。试着预判走位、绕到敌人侧面。'}`;
  const dialog = $<HTMLDialogElement>('#result'); if (!dialog.open) dialog.showModal();
}
function restart() { epoch++; dragging = false; reviewing = false; lastEvents = []; lastMoves = []; scene?.tweens.killAll(); scene?.clearEffects(); rangePreview = null; pressedActionPointer = null; battle = createBattle({ mode: $<HTMLSelectElement>('#battle-mode').value as BattleMode, habit: $<HTMLSelectElement>('#enemy-habit').value as EnemyHabit }); stageMessage = ''; lastSummary = '拖动剑客选择落点。蓝色圆圈表示本回合的移动距离。'; $<HTMLDialogElement>('#result').close(); refresh(); }
class Dojo extends Phaser.Scene {
  ready = false; floor!: Phaser.GameObjects.Graphics; overlay!: Phaser.GameObjects.Graphics; directions!: Phaser.GameObjects.Graphics; floorMask!: Phaser.Display.Masks.GeometryMask;
  units = new Map<string, Phaser.GameObjects.Container>(); labels: Phaser.GameObjects.Text[] = []; effects = new Set<Phaser.GameObjects.GameObject>(); ghost!: Phaser.GameObjects.Image;
  create() {
    scene = this; this.floor = this.add.graphics(); this.makeTextures(); this.paintRoom(); this.overlay = this.add.graphics().setDepth(1); this.directions = this.add.graphics().setDepth(5);
    const bounds = this.make.graphics({ x: 0, y: 0 }); bounds.fillStyle(0xffffff); bounds.fillRect(LEFT, TOP, 660, 540); this.floorMask = bounds.createGeometryMask(); this.overlay.setMask(this.floorMask);
    for (const f of [battle.player, ...createBattle().enemies]) { const sprite = this.add.image(0, -22, f.id === 'player' ? 'swordsman' : 'ronin'), ring = this.add.ellipse(0, 14, 39, 14, 0x182227, .25); this.units.set(f.id, this.add.container(0, 0, [ring, sprite]).setDepth(3)); }
    this.ghost = this.add.image(0, 0, 'swordsman').setAlpha(.5).setDepth(4).setVisible(false);
    const canvas = this.game.canvas;
    const world = (event: PointerEvent): Point => { const r = canvas.getBoundingClientRect(); return { x: ((event.clientX - r.left) * 820 / r.width - LEFT) / CELL - .5, y: ((event.clientY - r.top) * 660 / r.height - TOP) / CELL - .5 }; };
    const pointFacing = (p: Point) => { if (distance(p, battle.playerPlan.destination) > .15) aim(Math.atan2(p.y - battle.playerPlan.destination.y, p.x - battle.playerPlan.destination.x)); };
    canvas.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || battle.phase !== 'planning' || reviewing) return;
      rangePreview = null;
      e.preventDefault(); $('#game').focus({ preventScroll: true }); canvas.setPointerCapture(e.pointerId);
      const p = world(e);
      if (battle.planningStep === 'move') {
        const targets = [battle.playerPlan.destination, battle.player];
        const grab = targets.find(target => distance(target, p) < .8);
        dragOffset = grab ? { x: p.x - grab.x, y: p.y - grab.y } : { x: 0, y: 0 };
        dragging = true; movePlayer(battle, clampDestination(battle.player, { x: p.x - dragOffset.x, y: p.y - dragOffset.y })); refresh();
      }
      else if (battle.planningStep === 'facing') pointFacing(p);
    });
    canvas.addEventListener('pointermove', e => {
      if (!e.isPrimary || battle.phase !== 'planning' || reviewing) return;
      const p = world(e);
      if (dragging) { movePlayer(battle, clampDestination(battle.player, { x: p.x - dragOffset.x, y: p.y - dragOffset.y })); this.draw(); }
      else if (battle.planningStep === 'facing') pointFacing(p);
    });
    canvas.addEventListener('pointerup', e => {
      if (!e.isPrimary || battle.phase !== 'planning' || reviewing) return;
      if (dragging) { dragging = false; const p = world(e); movePlayer(battle, clampDestination(battle.player, { x: p.x - dragOffset.x, y: p.y - dragOffset.y })); finishMove(battle); tone(); if (!battle.moved) void perform(); else refresh(); }
      else if (battle.planningStep === 'facing') { pointFacing(world(e)); finishAttack(); }
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    });
    const cancelDrag = () => { if (dragging) { dragging = false; undoMove(battle); refresh(); } };
    canvas.addEventListener('pointercancel', cancelDrag); canvas.addEventListener('lostpointercapture', cancelDrag);
    this.ready = true; refresh();
  }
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
    g.fillStyle(0x171d1e, .45); g.fillRect(LEFT - 10, TOP - 10, 680, 560); g.fillStyle(0xaaa67f); g.fillRect(LEFT, TOP, 660, 540);
    // Fine floor texture, without tactical grid lines.
    g.lineStyle(1, 0x797851, .12); for (let x = LEFT + 4; x < LEFT + 660; x += 5) g.lineBetween(x, TOP + 4, x, TOP + 536);
    for (const side of [14, 770]) { g.fillStyle(0xc9c8ac); g.fillRect(side, TOP, 36, 540); g.lineStyle(3, 0x50473a); for (let y = TOP; y <= TOP + 540; y += 45) g.lineBetween(side, y, side + 36, y); g.lineBetween(side + 18, TOP, side + 18, TOP + 540); g.strokeRect(side, TOP, 36, 540); }
    g.fillStyle(0x201f1b); g.fillRect(310, 6, 200, 44); g.lineStyle(1, 0x938568); g.strokeRect(313, 9, 194, 38);
    this.add.text(410, 28, '無 心 道 場', { fontFamily: 'serif', fontSize: '20px', color: '#d2c29b' }).setOrigin(.5);
    this.add.text(410, 636, '自 由 走 位   ·   同 时 出 招', { fontFamily: 'serif', fontSize: '14px', color: '#b3a58a' }).setOrigin(.5);
  }
  range(g: Phaser.GameObjects.Graphics, actor: Point & { facing: number }, action: Action, color: number, alpha = .22) {
    const c = center(actor);
    if (action === 'defend' || action === 'heal') { g.lineStyle(2, 0x80d6bf, .9); g.strokeCircle(c.x, c.y, 25); return; } g.fillStyle(color, alpha); g.lineStyle(1.5, color, .8);
    if (action === 'crescent') { g.fillCircle(c.x, c.y, ranges.crescent.radius * CELL); g.strokeCircle(c.x, c.y, ranges.crescent.radius * CELL); return; }
    const local = (forward: number, side: number) => ({ x: c.x + CELL * (Math.cos(actor.facing) * forward - Math.sin(actor.facing) * side), y: c.y + CELL * (Math.sin(actor.facing) * forward + Math.cos(actor.facing) * side) });
    let points: Point[];
    if (action === 'thrust') { const { length, halfWidth } = ranges.thrust; points = [local(0, -halfWidth), local(length, -halfWidth), local(length, halfWidth), local(0, halfWidth)]; }
    else { points = [c]; for (let i = 0; i <= 32; i++) { const angle = actor.facing - ranges.attack.halfAngle + i / 32 * ranges.attack.halfAngle * 2; points.push({ x: c.x + Math.cos(angle) * ranges.attack.radius * CELL, y: c.y + Math.sin(angle) * ranges.attack.radius * CELL }); } }
    g.fillPoints(points, true); g.strokePoints(points, true);
  }
  arrow(g: Phaser.GameObjects.Graphics, p: Point, angle: number, color: number) {
    const c = center(p), v = { x: Math.cos(angle), y: Math.sin(angle) }, end = { x: c.x + v.x * 38, y: c.y + v.y * 38 };
    g.lineStyle(3, color, .95); g.lineBetween(c.x + v.x * 19, c.y + v.y * 19, end.x, end.y);
    g.lineBetween(end.x, end.y, end.x - v.x * 8 - v.y * 5, end.y - v.y * 8 + v.x * 5); g.lineBetween(end.x, end.y, end.x - v.x * 8 + v.y * 5, end.y - v.y * 8 - v.x * 5);
  }
  draw() {
    if (!this.ready) return;
    const g = this.overlay; g.clear(); this.directions.clear(); this.labels.forEach(t => t.destroy()); this.labels = [];
    const planning = battle.phase === 'planning', preview = previewPlayer(battle), origin = center(battle.player), planned = center(preview);
    // All ranges are clipped to the floor. Positions are ground-center coordinates.
    if (planning && !reviewing) {
      if (battle.planningStep === 'move') { g.fillStyle(0x6cb6df, .14); g.fillCircle(origin.x, origin.y, battle.player.move * CELL); g.lineStyle(2, 0x9bd6eb, .8); g.strokeCircle(origin.x, origin.y, battle.player.move * CELL); }
      if (rangePreview && !battle.moved && !dragging) this.range(g, battle.player, rangePreview, 0xefc96f);
      if (battle.planningStep !== 'move') this.range(g, preview, battle.playerPlan.action ?? 'attack', 0xefc96f);
      if (battle.moved) { g.lineStyle(2, 0x76c7ec, .8); g.lineBetween(origin.x, origin.y, planned.x, planned.y); g.strokeCircle(planned.x, planned.y, 22); this.labels.push(this.add.text(planned.x, planned.y + 40, battle.planningStep === 'facing' ? '设置朝向' : '预定落点', { fontSize: '12px', color: '#173d4a', fontStyle: 'bold' }).setOrigin(.5).setDepth(6)); }
      this.arrow(this.directions, preview, preview.facing, 0xf1cd79);
    }
    this.ghost.setVisible(planning && battle.moved && !reviewing).setPosition(planned.x, planned.y - 22).setFlipX(Math.cos(preview.facing) < -.1);
    if (reviewing) {
      for (const move of lastMoves) { const a = center(move.from), c = center(move.to); g.lineStyle(2, move.id === 'player' ? 0x76c7ec : 0xc77c67, .75); g.lineBetween(a.x, a.y, c.x, c.y); }
      for (const event of lastEvents) { this.range(g, { ...event.at, facing: event.facing }, event.action, event.id === 'player' ? 0xefc96f : 0xda7965, .14); this.arrow(g, event.at, event.facing, event.id === 'player' ? 0xefc96f : 0xda7965); }
    }
    this.units.forEach((unit, id) => { if (![battle.player, ...battle.enemies].some(f => f.id === id)) unit.setVisible(false); });
    for (const f of [battle.player, ...battle.enemies]) {
      const unit = this.units.get(f.id)!, pos = center(f); unit.setVisible(f.hp > 0); unit.setAlpha(1);
      if (!this.tweens.isTweening(unit)) unit.setPosition(pos.x, pos.y);
      (unit.list[1] as Phaser.GameObjects.Image).setFlipX(Math.cos(f.facing) < -.1);
      if (f.hp <= 0 || battle.phase === 'moving') continue;
      const overlap = fighters(battle).filter(other => distance(other, f) < .7).sort((a, b) => a.id.localeCompare(b.id));
      const labelOffset = overlap.length > 1 ? overlap.findIndex(other => other.id === f.id) * 20 : 0;
      unit.setDepth(3 + f.y / 20 + (f.id === 'player' ? .01 : 0));
      const color = f.id === 'player' ? 0x76b9d5 : 0xd18470;
      g.lineStyle(2, color, .85); g.strokeCircle(pos.x, pos.y + 8, 19 + labelOffset / 5);
      this.arrow(this.directions, f, f.facing, color);
      g.fillStyle(0x172527, .85); g.fillRoundedRect(pos.x - 20, pos.y + 26 + labelOffset, 40, 5, 2); g.fillStyle(color); g.fillRoundedRect(pos.x - 20, pos.y + 26 + labelOffset, 40 * f.hp / f.maxHp, 5, 2);
      this.labels.push(this.add.text(pos.x, pos.y + 38 + labelOffset, `${f.id === 'player' ? '你' : f.name.split('·')[1]} · ${f.hp}`, { fontSize: '12px', color: '#252d2d', backgroundColor: '#c3ba9499' }).setOrigin(.5).setDepth(8));
    }
    const shownAction = rangePreview ?? (battle.planningStep !== 'move' ? battle.playerPlan.action : null);
    if (planning && !reviewing && shownAction) {
      for (const e of alive(battle)) if (inAttackRange(preview, e, shownAction)) { const c = center(e); g.lineStyle(2, 0xefc96f, .9); g.strokeCircle(c.x, c.y, 26); }
    }
  }
  showPlannedRanges() {
    for (const f of fighters(battle)) { const action = (f.id === 'player' ? battle.playerPlan : battle.enemyPlans[f.id]).action!; const g = this.add.graphics().setDepth(2).setMask(this.floorMask); this.range(g, f, action, f.id === 'player' ? 0xefc96f : 0xda7965, .2); this.fadeEffect(g, 300); }
  }
  animateMove(id: string, from: Point, to: Point) { const unit = this.units.get(id)!; this.tweens.killTweensOf(unit); const a = center(from), c = center(to); unit.setPosition(a.x, a.y); this.tweens.add({ targets: unit, x: c.x, y: c.y, duration: 280, ease: 'Sine.easeInOut' }); }
  clearEffects() { this.effects.forEach(e => e.destroy()); this.effects.clear(); }
  fadeEffect(object: Phaser.GameObjects.Text | Phaser.GameObjects.Graphics, duration: number, y?: number) { this.effects.add(object); this.tweens.add({ targets: object, alpha: 0, ...(y !== undefined ? { y } : {}), duration, onComplete: () => { object.destroy(); this.effects.delete(object); } }); }
  popup(p: Point, value: string, color: string, id: string, offset = 0) { const c = center(p), index = [battle.player, ...battle.enemies].findIndex(f => f.id === id); const text = this.add.text(c.x, c.y - 30 - index * 17 + offset, value, { fontSize: '18px', fontStyle: 'bold', color, stroke: '#212b2c', strokeThickness: 4 }).setOrigin(.5).setDepth(100); this.fadeEffect(text, 650, text.y - 35); }
  strike(event: ActionEvent) {
    const g = this.add.graphics().setDepth(90).setMask(this.floorMask), actor = { ...event.at, facing: event.facing }, c = center(actor), color = event.id === 'player' ? 0xffebbd : 0xff9d82;
    this.range(g, actor, event.action, color, .12); g.lineStyle(4, color, .95);
    if (event.action === 'crescent') g.strokeCircle(c.x, c.y, ranges.crescent.radius * CELL);
    else if (event.action === 'thrust') g.lineBetween(c.x, c.y, c.x + Math.cos(actor.facing) * CELL * ranges.thrust.length, c.y + Math.sin(actor.facing) * CELL * ranges.thrust.length);
    else g.arc(c.x, c.y, ranges.attack.radius * CELL * .85, actor.facing - ranges.attack.halfAngle, actor.facing + ranges.attack.halfAngle, false).strokePath();
    this.fadeEffect(g, 600);
  }
}
new Phaser.Game({ type: Phaser.AUTO, width: 820, height: 660, parent: 'game', backgroundColor: '#2d2925', scene: Dojo, antialias: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, input: { keyboard: false } });
function previewAction(action: Action | null) {
  if (battle.phase !== 'planning' || battle.moved || dragging || reviewing) return;
  rangePreview = action; scene.draw();
  message(action ? `${actionNames[action]}范围预览 · 点击或松开出招，移出取消。敌人可能移动。` : '拖动落点后选方向即普攻；点击防御或技能，原地立即行动。');
}
const actionButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#attack, #defend, [data-skill], [data-quick-skill]'));
for (const btn of actionButtons) {
  const action = (btn.dataset.skill ?? btn.dataset.quickSkill ?? btn.id) as Action;
  btn.addEventListener('pointerenter', () => { if (!btn.disabled) previewAction(action); });
  btn.addEventListener('pointerleave', () => previewAction(null));
  btn.addEventListener('focus', () => { if (!btn.disabled) previewAction(action); });
  btn.addEventListener('blur', () => previewAction(null));
  btn.addEventListener('pointerdown', e => {
    if (btn.disabled || !e.isPrimary) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      pressedActionPointer = e.pointerId; btn.setPointerCapture(e.pointerId); previewAction(action);
    }
  });
  btn.addEventListener('pointermove', e => {
    if (pressedActionPointer !== e.pointerId) return;
    const r = btn.getBoundingClientRect(), within = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    previewAction(within ? action : null);
  });
  btn.addEventListener('pointerup', e => {
    if (pressedActionPointer !== e.pointerId) return;
    const r = btn.getBoundingClientRect(), within = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    pressedActionPointer = null; if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    if (within) selectAction(action); else previewAction(null);
  });
  btn.addEventListener('pointercancel', () => { pressedActionPointer = null; previewAction(null); });
  btn.addEventListener('click', e => { if ((e as PointerEvent).pointerType === 'touch' || (e as PointerEvent).pointerType === 'pen') return; selectAction(action); });
}
$('#battle-mode').onchange = restart; $('#enemy-habit').onchange = restart;
$('#undo').onclick = () => { reviewing = false; dragging = false; rangePreview = null; undoMove(battle); refresh(); };
$('#review-round').onclick = () => { rangePreview = null; reviewing = !reviewing; refresh(); };
$('#restart').onclick = restart; $('#play-again').onclick = restart; $('#view-board').onclick = () => $<HTMLDialogElement>('#result').close();
$('#help-toggle').onclick = () => $<HTMLDialogElement>('#help').showModal(); document.querySelectorAll<HTMLButtonElement>('.close-dialog,.close-help').forEach(btn => btn.onclick = () => $<HTMLDialogElement>('#help').close());
$('#sound-toggle').onclick = () => { sound = !sound; $('#sound-toggle').textContent = `音效：${sound ? '开' : '关'}`; $('#sound-toggle').setAttribute('aria-pressed', String(sound)); tone(); };
window.addEventListener('keydown', event => {
  if ($<HTMLDialogElement>('#help').open || $<HTMLDialogElement>('#result').open || battle.phase !== 'planning' || reviewing || (event.target instanceof HTMLElement && ['BUTTON', 'INPUT', 'SELECT'].includes(event.target.tagName))) return;
  const arrows: Record<string, Point> = { ArrowUp: { x: 0, y: -.25 }, ArrowRight: { x: .25, y: 0 }, ArrowDown: { x: 0, y: .25 }, ArrowLeft: { x: -.25, y: 0 } };
  if (arrows[event.key]) { event.preventDefault(); const v = arrows[event.key]; if (battle.planningStep === 'move') { const p = battle.playerPlan.destination; movePlayer(battle, clampDestination(battle.player, { x: p.x + v.x, y: p.y + v.y })); refresh(); } else if (battle.planningStep === 'facing') aim(battle.playerPlan.facing + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -.1 : .1)); }
  if (event.key === 'Enter') { event.preventDefault(); if (battle.planningStep === 'move') { finishMove(battle); if (!battle.moved) void perform(); else refresh(); } else if (battle.planningStep === 'facing') finishAttack(); }
  if (event.key === 'Escape') { undoMove(battle); refresh(); }
});
Object.defineProperty(window, '__dojo', { get: () => JSON.parse(JSON.stringify({ ...battle, preview: previewPlayer(battle), reviewing, rangePreview, lastMoves, lastEvents })) });
