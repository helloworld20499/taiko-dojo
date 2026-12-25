import { applyPracticeLayout, practicePresets, reachedPracticeGoal, practiceLayout, loadPracticeSetup, savePracticeSetup, practiceSetupFromLink, practiceSetupLink, type PracticeSetup, type PracticeLayout } from './practice-layout';
import { previewRound } from './preview';
import { loadGauntlet, saveGauntlet, type GauntletRun } from './gauntlet-save';
import { createPuzzle, puzzleDate, puzzleMedals, dailyPuzzles, puzzleGuide, puzzleResult, recentPuzzleDates, puzzleFromLink, puzzleLink } from './puzzle';
import { DojoView } from './dojo';
import './style.css';
import { availableStudy, awardBout, avoidedHeavyThrust, boutFeat, bouts, earnsFeat, createBout, createGauntletBattle, gauntletBest, gauntletBout, gauntletLength, gauntletLoadout, gauntletRewards, routeOffer, loadJourney, saveJourney, unlockedBout, type BoutStats } from './journey';
import { createBattle, COLS, ROWS, inside, alive, fighters, forecast, hazardLane, hazardDamage, inHazard, same, distance, clampDestination, inAttackRange, movePlayer, finishMove, setFacing, lockFacing, undoMove, commitRound, resolveActions, nextRound, previewPlayer, selectAction as planAction, actionNames, costs, habitInfo, movingSkill, playerDamageBonus, schools, type School, type EnemyHabit, type BattleMode, type Battle, type Fighter, type Point, type Skill, type Action, type ActionEvent, type MoveEvent } from './rules';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
let journey = loadJourney(), boutIndex = unlockedBout(journey);
let checkpoint = loadGauntlet();
let gauntlet: GauntletRun = { visited: [], seed: 0, leg: 0, rounds: 0, rewards: [], carry: null };
let checkpointStored = Boolean(checkpoint);
const inGauntlet = () => $<HTMLSelectElement>('#battle-mode').value === 'gauntlet';
const inPuzzle = () => $<HTMLSelectElement>('#battle-mode').value === 'puzzle';
let puzzleDay = puzzleDate(), puzzleIndex = 0, puzzleMask = puzzleMedals(puzzleDay);
let hintLevel = 0;
const sessionMedals = new Map<string, number>();
const puzzles = () => dailyPuzzles(puzzleDay);
function startPuzzles(day = puzzleDate(), index?: number) {
  hintLevel = 0;
  puzzleDay = day;
  puzzleMask = puzzleMedals(day) | (sessionMedals.get(day) ?? 0);
  const next = puzzles().findIndex((_, index) => !(puzzleMask & (1 << index)));
  puzzleIndex = index ?? (next < 0 ? 0 : next);
  restart();
}
function refreshPuzzles() {
  $('#puzzle-panel').hidden = !inPuzzle();
  if (!inPuzzle()) return;
  const selector = $<HTMLSelectElement>('#puzzle-date');
  const dates = recentPuzzleDates();
  if (!dates.includes(puzzleDay)) dates.push(puzzleDay);
  selector.replaceChildren(...dates.map((day, index) => {
    const mask = puzzleMedals(day) | (sessionMedals.get(day) ?? 0);
    const count = dailyPuzzles(day).filter((_, puzzle) => mask & (1 << puzzle)).length;
    return new Option(`${index === 0 ? '今天 · ' : ''}${day} · ${count}/${dailyPuzzles(day).length}`, day);
  }));
  selector.value = puzzleDay;
  const link = puzzleLink(new URL(location.href), puzzleDay, puzzleIndex);
  $<HTMLInputElement>('#puzzle-share-url').value = link.href;
  $('#puzzle-share-status').textContent = '';
  $('#puzzle-list').replaceChildren(...puzzles().map((entry, index) => {
    const button = document.createElement('button');
    button.className = 'bout-button';
    button.textContent = `${entry.title}${puzzleMask & (1 << index) ? ' ✓' : ''}`;
    button.setAttribute('aria-current', index === puzzleIndex ? 'step' : 'false');
    button.onclick = () => { puzzleIndex = index; hintLevel = 0; restart(); };
    return button;
  }));
}
function storeGauntlet(advance = false) {
  checkpoint = structuredClone({ run: gauntlet, battle, events: lastEvents, moves: lastMoves, summary: lastSummary });
  if (advance) nextRound(checkpoint.battle);
  checkpointStored = saveGauntlet(checkpoint);
}

function enterGauntlet() {
  if (!checkpoint) { startGauntlet(); return; }
  gauntlet = structuredClone(checkpoint.run);
  restart(true);
}

function startGauntlet() {
  const dialog = $<HTMLDialogElement>('#gauntlet-school');
  const result = $<HTMLDialogElement>('#result');
  const returnToResult = result.open;
  result.close();
  $('#school-cancel').hidden = !checkpoint;
  $('#school-cancel').onclick = () => {
    dialog.close();
    if (returnToResult) result.showModal();
  };
  dialog.oncancel = event => {
    event.preventDefault();
    if (checkpoint) $('#school-cancel').click();
  };
  $('#school-options').replaceChildren(...(Object.keys(schools) as School[]).map(school => {
    const button = document.createElement('button');
    button.className = 'study-choice';
    const name = document.createElement('b');
    const description = document.createElement('span');
    name.textContent = schools[school].name;
    description.textContent = schools[school].description;
    button.append(name, description);
    button.onclick = () => {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      gauntlet = { route: undefined, visited: [gauntletBout(seed, 0)], school, seed, leg: 0, rounds: 0, rewards: [], carry: null };
      dialog.close();
      restart();
    };
    return button;
  }));
  dialog.showModal();
}
let battle = createBout(boutIndex, journey), epoch = 0, sound = true, dragging = false, reviewing = false;
// 看破：花 1 气看清本回合敌人的落点与刀围。明镜开启时始终显示。
let insightRound = 0;
let assist = false;
try { assist = localStorage.getItem('taiko-dojo.assist') === '1'; } catch { /* Optional setting. */ }
const seesThrough = () => assist || inPuzzle() || insightRound === battle.round;
const newBoutStats = (): BoutStats => ({
  thrust: false, avoidedHeavyThrust: false, guard: false, crescentPair: false, safeMovingHit: false,
  riposte: false, multiHit: false, healed: false,
});
let boutStats = newBoutStats();
let settling = false;
let rangePreview: Action | null = null;
let moveWithTechnique = false;
let pressedActionPointer: number | null = null;
let dragOffset: Point = { x: 0, y: 0 };
let audioContext: AudioContext | undefined, scene: DojoView | undefined;
let lastEvents: ActionEvent[] = [], lastMoves: MoveEvent[] = [];
let savedLayout = loadPracticeSetup();
let customLayout: PracticeLayout | null = null;
let layoutDraft: PracticeLayout | null = null;
const editorUnit = () => $<HTMLSelectElement>('#layout-unit').value;
function inputPosition() {
  const unit = fighters(practiceBattle()).find(unit => unit.id === editorUnit());
  if (!unit) return null;
  const degrees = $<HTMLInputElement>('#layout-facing').valueAsNumber;
  const position = {
    x: $<HTMLInputElement>('#layout-x').valueAsNumber,
    y: $<HTMLInputElement>('#layout-y').valueAsNumber,
    facing: (degrees - 90) * Math.PI / 180,
    hp: $<HTMLInputElement>('#layout-hp').valueAsNumber,
    energy: $<HTMLInputElement>('#layout-energy').valueAsNumber,
  };
  return inside(position) && degrees >= 0 && degrees < 360
    && Number.isInteger(position.hp) && position.hp >= 1 && position.hp <= unit.maxHp
    && Number.isInteger(position.energy) && position.energy >= 0 && position.energy <= 8 ? position : null;
}

function showDraftPosition() {
  const position = layoutDraft?.[editorUnit()];
  if (!position) return;
  $<HTMLInputElement>('#layout-x').value = String(position.x);
  $<HTMLInputElement>('#layout-y').value = String(position.y);
  const unit = fighters(practiceBattle()).find(unit => unit.id === editorUnit())!;
  const hp = $<HTMLInputElement>('#layout-hp');
  hp.max = String(unit.maxHp);
  hp.value = String(position.hp ?? unit.hp);
  $<HTMLInputElement>('#layout-energy').value = String(position.energy ?? unit.energy);
  const degrees = ((position.facing ?? unit.facing) * 180 / Math.PI + 90 + 360) % 360;
  $<HTMLInputElement>('#layout-facing').value = String(Number(degrees.toFixed(6)) % 360);
}

let lastPracticeTurn: Battle | null = null;
let activePreset: typeof practicePresets[number] | null = null;
let presetComplete = false;
let presetCompleteBeforeTurn = false;
type PracticeAttempt = { action: Action; hp: number; energy: number; distance: number; hits: string[]; fighters: Fighter[]; moves: MoveEvent[]; events: ActionEvent[] };
let practiceAttempts: PracticeAttempt[] = [];
let comparingRound: number | null = null;
let reviewedAttempt: number | null = null;

function renderPracticeComparison() {
  const panel = $('#practice-comparison');
  panel.hidden = comparingRound === null;
  if (panel.hidden) return;
  $('#comparison-title').textContent = `第 ${comparingRound} 回合 · 走法对比`;
  $('#comparison-attempts').replaceChildren(...practiceAttempts.map((attempt, index) => {
    const card = document.createElement('li');
    const title = document.createElement('strong');
    const resources = document.createElement('span');
    const hits = document.createElement('span');
    title.textContent = `走法 ${index + 1} · ${actionNames[attempt.action]}`;
    resources.textContent = `剩余体力 ${attempt.hp} · 气力 ${attempt.energy} · 移动 ${attempt.distance.toFixed(2)}`;
    hits.textContent = attempt.hits.length ? `命中 ${attempt.hits.join('、')}` : '未命中对手';
    const inspect = document.createElement('button');
    inspect.type = 'button';
    inspect.className = 'text-button attempt-inspect';
    const selected = reviewedAttempt === index;
    inspect.textContent = selected ? '关闭棋盘回放' : '在棋盘查看';
    inspect.setAttribute('aria-pressed', String(selected));
    inspect.setAttribute('aria-label', `${inspect.textContent} · 走法 ${index + 1}`);
    inspect.disabled = settling || dragging;
    inspect.onclick = () => {
      reviewedAttempt = selected ? null : index;
      reviewing = !selected;
      rangePreview = null;
      refresh();
      $('#comparison-attempts').querySelectorAll('button')[index]?.focus({ preventScroll: true });
      if (reviewing) $('#game').scrollIntoView({ block: 'nearest' });
    };
    card.append(title, resources, hits, inspect);
    return card;
  }));
}
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const bearing = (angle: number) => `${Math.round(((angle * 180 / Math.PI + 90) % 360 + 360) % 360)}°`;
let stageMessage = '', lastSummary = '拖动剑客选择落点。蓝色圆圈表示本回合的移动距离。';
function tone(kind: 'move' | 'swing' | 'hit' | 'guard' | 'kill' | 'insight' = 'move') {
  if (!sound) return;
  try {
    audioContext ??= new AudioContext();
    const ctx = audioContext;
    void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const presets = {
      move: [130, 52, .05, .12],
      swing: [520, 140, .05, .16],
      hit: [190, 42, .2, .3],
      guard: [980, 420, .09, .32],
      kill: [120, 30, .26, .55],
      insight: [520, 1040, .05, .3],
    };
    const [start, end, volume, length] = presets[kind];
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = kind === 'guard' || kind === 'hit' || kind === 'kill' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + length);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + length);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(now + length);
    if (kind === 'move' || kind === 'insight') return;
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = kind === 'hit' ? 1250 : kind === 'kill' ? 800 : kind === 'guard' ? 3400 : 2600;
    level.gain.value = kind === 'hit' ? .26 : kind === 'kill' ? .34 : .14;
    source.connect(filter).connect(level).connect(ctx.destination);
    source.start(now);
  } catch { /* Optional audio. */ }
}
function message(text: string) { $('#instruction').textContent = text; }
function aim(angle: number) {
  if (!setFacing(battle, angle)) return;
  draw(); $('#stance').textContent = `到达朝向：${bearing(battle.playerPlan.facing)} · 选定方向即出招（正北为 0°）`;
  const slider = document.querySelector<HTMLInputElement>('#facing-angle'); if (slider) slider.value = String((angle * 180 / Math.PI + 90 + 360) % 360);
}
const canRewind = () => !inPuzzle() && !inGauntlet() && !inJourney();
const inJourney = () => $<HTMLSelectElement>('#battle-mode').value === 'journey';
function recordJourney() {
  $('#save-note').textContent = saveJourney(journey) ? '进度已存于此浏览器' : '浏览器无法保存进度';
}
function refreshBoutFeat() {
  const badge = $('#bout-feat');
  const earned = journey.records[boutIndex]?.feat;
  const ready = earnsFeat(boutIndex, boutStats, battle.player.hp, battle.player.maxHp);
  badge.textContent = `武印 · ${boutFeat(boutIndex)}${earned ? ' · 已获得' : ready ? ' · 条件已达成' : ''}`;
  badge.classList.toggle('ready', Boolean(earned || ready));
}

function refreshJourney() {
  const panel = $('#journey-panel');
  panel.hidden = !inJourney();
  if (panel.hidden) return;
  const bout = bouts[boutIndex];
  $('#venue').textContent = bout.venue;
  refreshBoutFeat();
  $('#journey-progress').textContent = `已胜 ${journey.records.length} / ${bouts.length} 场 · ${journey.records.reduce((n, r) => n + r.stars, 0)} / ${bouts.length * 3} 星 · ${journey.records.filter(r => r.feat).length} 武印`;
  const list = $('#bout-list');
  list.replaceChildren(...bouts.map((entry, index) => {
    const button = document.createElement('button');
    button.className = 'bout-button';
    const record = journey.records[index];
    button.textContent = String(index + 1).padStart(2, '0');
    button.disabled = index > unlockedBout(journey);
    button.setAttribute('aria-current', index === boutIndex ? 'step' : 'false');
    button.setAttribute('aria-label', `${entry.title}${record ? `，${record.stars} 星，最快 ${record.rounds} 回合` : button.disabled ? '，未解锁' : ''}`);
    button.title = button.getAttribute('aria-label')!;
    if (record) button.dataset.stars = '✦'.repeat(record.stars) + (record.feat ? ' •' : '');
    button.onclick = () => { if (index !== boutIndex) { boutIndex = index; restart(); } };
    return button;
  }));
  $('#resume-journey').hidden = boutIndex === unlockedBout(journey);
}
function showTraining() {
  const choices = availableStudy(journey);
  if (!choices || !inJourney()) return;
  const dialog = $<HTMLDialogElement>('#training');
  $('#study-options').replaceChildren(...choices.map(choice => {
    const button = document.createElement('button');
    button.className = 'study-choice';
    const title = document.createElement('b');
    title.textContent = choice.name;
    const description = document.createElement('span');
    description.textContent = choice.description;
    button.append(title, description);
    button.onclick = () => {
      journey.training.push(choice.id);
      recordJourney();
      dialog.close();
      restart();
    };
    return button;
  }));
  if (!dialog.open) dialog.showModal();
}
function puzzleStatus() {
  if (!inPuzzle() || settling || battle.phase === 'planning') return;
  return puzzleResult(puzzleIndex, puzzleDay, battle, lastEvents).every(condition => condition.met) ? '解局成功' : '本局未解';
}
function refresh() {
  if (!scene) return;
  draw();
  const p = battle.player, planning = battle.phase === 'planning', step = battle.planningStep, mode = battle.playerPlan.action;
  const canAct = planning && !layoutDraft && !battle.moved && step !== 'facing' && !dragging && !reviewing;
  $('#round').textContent = inPuzzle() ? '单回合挑战' : `第 ${battle.round} 回合`;
  $('#turn-label').textContent = puzzleStatus() ?? (planning ? ({ move: '准备 · 移动', facing: '选方向 · 普攻', action: '准备 · 出招' }[step]) : battle.phase === 'moving' ? '同时移动' : battle.phase === 'resolving' ? '招式判定' : battle.phase === 'won' ? '试合胜利' : battle.phase === 'draw' ? '双方倒下' : '试合落败');
  $('#turn-label').classList.toggle('enemy-turn', !planning);
  document.querySelectorAll<HTMLElement>('[data-stage]').forEach(el => el.classList.toggle('active', el.dataset.stage === battle.phase));
  const story = inJourney(), running = inGauntlet(), puzzle = inPuzzle();
  const bout = bouts[running ? (gauntlet.route?.bout ?? gauntletBout(gauntlet.seed, gauntlet.leg)) : boutIndex];
  const best = running ? gauntletBest() : 0;
  $('#chapter-label').textContent = puzzle ? '每日残局 · 一回合' : running ? `修罗连战 · ${gauntlet.leg + 1} / ${gauntletLength}${gauntlet.route?.fierce ? ' · 险路' : ''}` : story ? bout.venue : '道场试合';
  $('#battle-title').textContent = puzzle ? puzzles()[puzzleIndex].title : story || running ? bout.title : battle.mode === 'practice' ? '一对一练习' : '以一敌三';
  const goal = $('#practice-goal');
  goal.hidden = !activePreset;
  if (activePreset) {
    goal.textContent = `练习目标 · ${activePreset.objective} · ${presetComplete ? '已达成' : '进行中'}`;
    goal.classList.toggle('ready', presetComplete);
  }
  $('#practice-presets-open').hidden = !canRewind() || Boolean(layoutDraft);
  $('#practice-presets-open').toggleAttribute('disabled', settling || dragging);
  $('#layout-open').hidden = !canRewind() || Boolean(layoutDraft);
  $('#layout-open').toggleAttribute('disabled', settling || dragging);
  $('#layout-editor').hidden = !layoutDraft;
  $('#layout-load').hidden = !canRewind() || !savedLayout || Boolean(layoutDraft);
  $('#layout-share').hidden = !canRewind() || !customLayout || Boolean(layoutDraft);
  for (const id of ['#layout-load', '#layout-share']) $(id).toggleAttribute('disabled', settling || dragging);
  $('#layout-clear').hidden = !canRewind() || !customLayout || Boolean(layoutDraft);
  $('#layout-clear').toggleAttribute('disabled', settling || dragging);
  $('#practice-school-control').hidden = !canRewind();
  const school = battle.playerTechniques?.school;
  $('#practice-school-tip').hidden = !canRewind() || !school;
  $('#practice-school-tip').textContent = school ? schools[school].description : '';
  $('#habit-control').hidden = story || running || puzzle || battle.mode !== 'practice';
  $('#habit-description').textContent = puzzle ? puzzles()[puzzleIndex].instruction : running ? `修行：${gauntletLoadout(gauntlet.seed)} · 场间回复 26 体力与 1 气力 · 已用 ${gauntlet.rounds} 回合${gauntlet.rewards.length ? ` · ${gauntlet.rewards.map(reward => gauntletRewards[reward].name).join('、')}` : ''}${best ? ` · 最佳 ${best} 回合` : ''}` : story ? bout.briefing : battle.mode === 'practice' ? habitInfo[battle.practiceHabit].description : '赤、玄主动追击，灰偏向守势。切换模式会重新开始。';
  $('#arena-goal').textContent = puzzle ? '一步定胜负' : running ? bout.venue : story ? `三星条件 · ${bout.par} 回合内取胜、剩余至少半血` : battle.mode === 'practice' ? '击败练习对手' : '击败所有浪人';
  const resumeButton = $('#resume-gauntlet');
  resumeButton.hidden = running || !checkpoint;
  if (checkpoint) resumeButton.textContent = `返回连战 · ${checkpoint.run.leg + 1} / ${gauntletLength}`;
  $('#gauntlet-save-status').hidden = !running;
  $('#gauntlet-save-status').textContent = checkpointStored ? '连战已保存' : '连战仅在当前页面保留';
  const lane = hazardLane(battle);
  $('#hazard-rule').hidden = !battle.hazard;
  $('#hazard-rule').textContent = lane
    ? `震带 · 紫色区域在回合末对所有留在其中的人造成 ${hazardDamage} 伤害`
    : '震带将在第 2 回合出现';
  $('#enemy-count').textContent = String(alive(battle).length);
  $('#player-movement').textContent = `刀剑 · 移动距离 ${p.move}`;
  $('#movement-values').textContent = `移动距离：你 ${p.move} · ${battle.enemies.map(e => `${e.name} ${e.move}`).join(' · ')} ｜ 自由落点 · 允许重叠`;
  $('#hp-text').textContent = `${p.hp} / ${p.maxHp}`; $('#hp-fill').style.width = `${p.hp / p.maxHp * 100}%`; $('#hp-fill').classList.toggle('low', p.hp < 30);
  $('#energy-text').textContent = `${p.energy} / 8`;
  $('#energy-dots').innerHTML = Array.from({ length: 8 }, (_, i) => `<span class="${i < p.energy ? 'filled' : ''}"></span>`).join('');
  $('#stance').textContent = `到达朝向：${bearing(battle.playerPlan.facing)} · ${planning && step === 'move' ? '移动后可转向' : step === 'facing' && planning ? '选方向即出招' : '已锁定'}（正北为 0°）`;
  $('#undo').toggleAttribute('disabled', !planning || Boolean(layoutDraft));
  $('#reopen-result').hidden = settling || (!puzzle && !['won', 'lost', 'draw'].includes(battle.phase)) || planning;
  const techniques = battle.playerTechniques;
  const flowBonus = techniques?.flow ? 6 : 0;
  const mobileTechnique = movingSkill(battle);
  $('#school-name').hidden = !techniques?.school;
  $('#school-name').textContent = techniques?.school ? schools[techniques.school].name : '';
  $('#riposte').textContent = techniques?.school === 'moon' ? '反击就绪 · 斩击和半月斩 +10' : '反击就绪 · 本回合斩击伤害 +10';
  const slashDamage = p.attack + playerDamageBonus(battle, 'attack');
  $('#flow').hidden = !flowBonus;
  $('#attack small').textContent = `前方扇形 · ${slashDamage} 伤害`;
  $('#riposte').hidden = !techniques?.riposte;
  $('#defend small').textContent = techniques ? '伤害减半 · 挡住可反击' : '伤害减半 · 气力 +2';
  $('[data-skill=crescent] small').textContent = `周围圆形 · ${26 + playerDamageBonus(battle, 'crescent')} 伤害`;
  $('[data-skill=thrust] small').textContent = `前方长条 · ${34 + playerDamageBonus(battle, 'thrust')} 伤害`;
  $('[data-skill=heal] small').textContent = `恢复 30 体力${techniques ? ` · 剩 ${techniques.healsLeft} 次` : ''}`;
  for (const button of actionButtons) {
    const action = buttonAction(button);
    const cost = costs[action as Skill] ?? 0;
    const canUseMoving = planning && !layoutDraft && !dragging && !reviewing && step === 'facing' && action === mobileTechnique;
    button.disabled = !(canAct || canUseMoving) || p.energy < cost || (action === 'heal' && techniques?.healsLeft === 0);
    button.classList.toggle('selected', mode === action);
    button.setAttribute('aria-pressed', String(mode === action));
  }
  const insight = $<HTMLButtonElement>('#insight');
  insight.hidden = assist || inPuzzle();
  insight.disabled = !planning || settling || dragging || reviewing || Boolean(layoutDraft) || insightRound === battle.round || p.energy < 1;
  insight.classList.toggle('used', insightRound === battle.round);
  insight.querySelector('b')!.textContent = insightRound === battle.round ? '已看破' : '看破';
  $('#assist-toggle').textContent = `明镜：${assist ? '开' : '关'}`;
  $('#assist-toggle').setAttribute('aria-pressed', String(assist));
  $('#log-round').textContent = `回合 ${battle.round}`;
  $('#battle-log').replaceChildren(...battle.log.slice(0, 12).map((line, index) => {
    const item = document.createElement('li');
    if (index === 0) item.className = 'latest';
    item.textContent = line;
    return item;
  }));
  $('#round-summary').textContent = lastSummary;
  renderPracticeComparison();
  $('#review-round').toggleAttribute('disabled', settling || Boolean(layoutDraft) || (!reviewing && (!lastEvents.length || dragging)));
  const rewindReady = canRewind() && !settling && Boolean(lastPracticeTurn);
  $('#rewind-round').hidden = !reviewing || !rewindReady;
  $('#rewind-result').hidden = !rewindReady;
  $('#review-round').textContent = reviewing ? '退出复盘' : '查看上轮范围';
  const activeAttempt = reviewedAttempt === null ? null : practiceAttempts[reviewedAttempt];
  const escape = reviewing ? reviewEscapes(activeAttempt?.moves ?? lastMoves, activeAttempt?.events ?? lastEvents) : null;
  const reviewNote = $('#review-escape');
  reviewNote.hidden = !escape;
  if (escape) {
    const names = escape.avoided.map(event => event.heavyThrust ? '重刺' : actionNames[event.action]);
    reviewNote.textContent = `橙圈是原位，绿圈是落点。留在原位会被${names.join('、')}击中，这次走位离开了刀围。`;
  }
  if (layoutDraft) message('选择角色后点棋盘摆放，也可以输入坐标。开始后按新位置重新计算对手行动。');
  else if (rangePreview && canAct) message(`${actionNames[rangePreview]}范围预览 · 保持当前朝向。`);
  else if (reviewedAttempt !== null) message(`正在回放走法 ${reviewedAttempt + 1}。黄色圆环标出你命中的对手。`);
  else if (reviewing) message('上轮复盘：蓝线表示走位，金色是你的攻击范围，红色是敌人的攻击范围，紫色是震带。');
  else if (planning) message(step === 'facing' ? mobileTechnique ? `点战场选择${moveWithTechnique ? actionNames[mobileTechnique] : '斩击'}方向。可切换本次出招。` : '移动鼠标或拖动设置攻击方向，选定方向即普通攻击；Esc 返回原地。' : '拖动落点后选方向即普攻；点击防御或技能，原地立即行动。');
  else message(stageMessage || '试合结束，可查看战场或重新挑战。');
  const movingButton = $<HTMLButtonElement>('#moving-technique');
  movingButton.hidden = Boolean(layoutDraft) || !planning || step !== 'facing' || !mobileTechnique;
  if (mobileTechnique) {
    movingButton.setAttribute('aria-pressed', String(moveWithTechnique));
    movingButton.textContent = moveWithTechnique ? '切回普通斩击' : `改用${actionNames[mobileTechnique]} · ${costs[mobileTechnique]} 气`;
    movingButton.disabled = Boolean(layoutDraft) || reviewing || p.energy < costs[mobileTechnique];
  }
  const hint = $('#action-hint'); hint.replaceChildren();
  if (step === 'facing' && planning) {
    const label = document.createElement('label'); label.className = 'angle-control'; label.textContent = '选择攻击方向 · 松开滑条即出招';
    const slider = document.createElement('input'); slider.id = 'facing-angle'; slider.type = 'range'; slider.min = '0'; slider.max = '359'; slider.step = '1'; slider.value = String((battle.playerPlan.facing * 180 / Math.PI + 90 + 360) % 360); slider.disabled = reviewing;
    slider.setAttribute('aria-label', '攻击方向角度'); slider.oninput = () => aim(Number(slider.value) * Math.PI / 180 - Math.PI / 2); slider.onchange = () => finishAttack(); label.append(slider); hint.append(label);
  }
  const selected = moveWithTechnique && mobileTechnique ? mobileTechnique : mode;
  const plan = document.createElement('p');
  plan.className = 'plan-copy';
  plan.textContent = `${battle.moved ? `移动 ${distance(p, battle.playerPlan.destination).toFixed(2)} / ${p.move}` : '原地'} · 朝向 ${bearing(battle.playerPlan.facing)} · ${selected ? actionNames[selected] : '尚未选招'}`;
  hint.append(plan);

}
function selectAction(kind: Action) { if (reviewing || dragging || layoutDraft) return; const error = planAction(battle, kind); if (error) message(error); else void perform(); }
function finishAttack() {
  if (reviewing) return;
  const technique = moveWithTechnique ? movingSkill(battle) : null;
  if (technique) selectAction(technique);
  else if (lockFacing(battle)) void perform();
}
async function perform() {
  if (reviewing || !scene) return;
  const view = scene;
  const before = canRewind() ? structuredClone(battle) : null;
  const outcome = commitRound(battle); if (!outcome.ok) { message(outcome.message!); return; }
  if (before) {
    undoMove(before);
    lastPracticeTurn = before;
    presetCompleteBeforeTurn = presetComplete;
    if (comparingRound !== battle.round) {
      comparingRound = null;
      practiceAttempts = [];
    }
  }
  rangePreview = null; moveWithTechnique = false; pressedActionPointer = null;
  settling = true;
  const current = ++epoch; lastMoves = outcome.moves;
  stageMessage = '计划已锁定。所有人同时移动，允许交叉与重叠。'; refresh();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  outcome.moves.forEach(m => view.move(m.id, m.from, m.to, 300)); tone();
  await delay(calm ? 120 : 330); if (current !== epoch) return;
  stageMessage = '落点与朝向已确定。亮出双方攻击范围…'; refresh(); fighters(battle).forEach(f => {
    const plan = f.id === 'player' ? battle.playerPlan : battle.enemyPlans[f.id];
    view.reveal(f, f.facing, plan.action!, f.id === 'player' ? 0xf4ca74 : 0xff927b, 300);
  });
  tone('swing');
  await delay(calm ? 80 : 260); if (current !== epoch) return;
  const land = calm ? 0 : 130;
  const master = battle.enemies.find(enemy => enemy.master);
  const aboveHalf = master && master.hp * 2 > master.maxHp;
  const hadRiposte = battle.playerTechniques?.riposte;
  lastEvents = resolveActions(battle);
  if (activePreset && before) presetComplete ||= reachedPracticeGoal(activePreset.goal, before, battle, lastMoves, lastEvents);
  stageMessage = '所有招式同时判定。范围内敌人全部命中。'; refresh();
  for (const event of lastEvents) {
    if (event.action === 'heal') view.popup(event.at, `调息 +${event.heal}`, '#80d6bf');
    else if (battle.enemyPlans[event.id]?.windup) view.popup(event.at, battle.enemyPlans[event.id].sweepWindup ? '蓄势 · 下回合横扫' : '蓄锋 · 下回合重刺', '#efbdff');
    else if (event.action === 'defend') view.popup(event.at, event.id === 'player' && battle.playerTechniques?.riposte ? '格挡 · 反击就绪' : '防御', '#80d6bf');
    else view.strike(event);
    if (event.missed) view.popup(event.at, `落空${event.energyCost ? ` −${event.energyCost}气` : ''}`, '#e3c888');
    else if (event.energyCost) view.popup(event.at, `−${event.energyCost}气`, '#e3c888', -22);
  }
  const player = lastEvents.find(e => e.id === 'player')!, hits = lastEvents.reduce((n, e) => n + e.hits.length, 0);
  lastSummary = `第 ${battle.round} 回合：你的${actionNames[player.action]}${player.missed ? '落空' : player.hits.length ? `命中 ${player.hits.length} 人` : player.action === 'heal' ? `恢复 ${player.heal} 体力` : '生效'}${player.energyCost ? `，消耗 ${player.energyCost} 气力` : ''}。全场 ${hits} 次命中。行动后回气 +1，受击额外回气。${battle.playerTechniques?.riposte ? ' 格挡成功，下回合斩击 +10。' : ''}`;
  if (before) {
    const move = outcome.moves.find(entry => entry.id === 'player')!;
    practiceAttempts.push({
      action: player.action,
      hp: battle.player.hp,
      energy: battle.player.energy,
      distance: distance(move.from, move.to),
      fighters: structuredClone([battle.player, ...battle.enemies].filter(fighter => outcome.moves.some(move => move.id === fighter.id))),
      moves: outcome.moves,
      events: lastEvents,
      hits: player.hits.map(hit => {
        const target = battle.enemies.find(enemy => enemy.id === hit.id);
        return `${target?.name ?? hit.id} −${hit.amount}`;
      }),
    });
  }
  const borrowed = lastEvents.filter(event => event.id !== 'player')
    .flatMap(event => event.hits).filter(hit => hit.id !== 'player');
  if (aboveHalf && master && master.hp && master.hp * 2 <= master.maxHp) {
    view.popup(master, '破势 · 真澄准备横扫', '#ffe4ad', -56);
    lastSummary += ' 真澄将先蓄势，再横扫周围。';
  }
  const hazardHits = battle.hazardHits ?? [];
  if (hazardHits.length) lastSummary += ` 震带击中 ${hazardHits.length} 人。`;
  if (borrowed.length && !hazardHits.some(hit => hit.id === 'player') && battle.playerTechniques?.school === 'mirror'
    && !lastEvents.some(event => event.hits.some(hit => hit.id === 'player'))) {
    view.popup(battle.player, '借镜 · 回春', '#aef4dd', 10);
    lastSummary += ' 借镜回复体力与气力。';
  }
  if (borrowed.length) lastSummary += ` 借刀 · 敌人误伤 ${borrowed.length} 次。`;
  if (battle.playerTechniques?.flow) {
    lastSummary += ' 擦刃 · 回气 +1，下回合攻击 +6。';
    view.popup(battle.player, '擦刃', '#aef4dd', 6);
  }
  const guarded = new Set(lastEvents.filter(event => event.action === 'defend' && !battle.enemyPlans[event.id]?.windup).map(event => event.id));
  for (const [index, target] of [battle.player, ...battle.enemies].entries()) {
    const damage = lastEvents.flatMap(event => event.hits).filter(hit => hit.id === target.id).reduce((sum, hit) => sum + hit.amount, 0);
    const groundDamage = hazardHits.find(hit => hit.id === target.id)?.amount ?? 0;
    if (groundDamage) view.popup(target, `−${groundDamage} 震带`, '#dfbdff', -56 - index * 7, land);
    if (!damage && !groundDamage) continue;
    const style = !damage ? 'hazard' : borrowed.some(hit => hit.id === target.id) ? 'borrowed' : guarded.has(target.id) ? 'guard' : 'hit';
    const feedback = {
      borrowed: { label: ' 借刀', color: '#ffc092' },
      guard: { label: ' 格挡', color: '#aee6ff' },
      hit: { label: '', color: '#fff3e6' },
      hazard: { label: ' 震带', color: '#dfbdff' },
    }[style];
    if (damage) view.popup(target, `−${damage}${feedback.label}`, feedback.color, -30 - index * 7, land);
    view.impact(target.id, target, target.hp <= 0, style, land);
  }
  if (inJourney()) {
    const hitPlayer = hazardHits.some(hit => hit.id === 'player') || lastEvents.some(event => event.hits.some(hit => hit.id === 'player'));
    boutStats.avoidedHeavyThrust ||= avoidedHeavyThrust(battle, lastEvents);
    boutStats.thrust ||= player.action === 'thrust' && player.hits.length > 0;
    boutStats.guard ||= player.action === 'defend' && hitPlayer;
    boutStats.crescentPair ||= player.action === 'crescent' && player.hits.length >= 2;
    boutStats.safeMovingHit ||= battle.moved && player.hits.length > 0 && !hitPlayer;
    boutStats.riposte ||= Boolean(hadRiposte && player.action === 'attack' && player.hits.length);
    boutStats.multiHit ||= player.hits.length >= 2;
    boutStats.healed ||= player.action === 'heal';
    refreshBoutFeat();
  }
  const fell = [battle.player, ...battle.enemies].some(unit => unit.hp <= 0 && (lastEvents.some(event => event.hits.some(hit => hit.id === unit.id)) || hazardHits.some(hit => hit.id === unit.id)));
  const impactTone = fell ? 'kill' : hits ? lastEvents.some(event => event.hits.some(hit => guarded.has(hit.id))) ? 'guard' : 'hit' : null;
  if (impactTone) setTimeout(() => tone(impactTone), land);
  const over = ['won', 'lost', 'draw'].includes(battle.phase);
  if (over && !inPuzzle()) setTimeout(() => { if (current === epoch) view.banner(battle.phase === 'won' ? '胜' : battle.phase === 'draw' ? '相讨' : '败', battle.phase === 'won' ? 'win' : 'lose'); }, land + 260);
  else if (player.hits.length >= 2) view.banner(`一刀 ${player.hits.length} 人`, 'call');
  else if (battle.playerTechniques?.flow) view.banner('擦刃', 'call');
  if (inGauntlet() && battle.phase === 'won') {
    gauntlet.rounds += battle.round;
    gauntlet.carry = { hp: battle.player.hp, energy: battle.player.energy };
    if (gauntlet.leg === gauntletLength - 1) gauntletBest(gauntlet.rounds);
  }
  const solved = inPuzzle() && puzzleResult(puzzleIndex, puzzleDay, battle, lastEvents).every(condition => condition.met);
  if (solved) {
    puzzleMask |= (1 << puzzleIndex) | puzzleMedals(puzzleDay, puzzleIndex);
    sessionMedals.set(puzzleDay, puzzleMask);
  }
  const feat = inJourney() && battle.phase === 'won'
    && earnsFeat(boutIndex, boutStats, battle.player.hp, battle.player.maxHp);
  const stars = inJourney() && battle.phase === 'won'
    ? awardBout(journey, boutIndex, battle.round, battle.player.hp, battle.player.maxHp, feat) : 0;
  if (stars) { recordJourney(); refreshJourney(); }
  if (inGauntlet()) storeGauntlet(true);
  await delay(calm ? 260 : over ? 1150 : fell ? 820 : hits || hazardHits.length ? 600 : 420); if (current !== epoch) return;
  settling = false;
  stageMessage = '';
  if (inPuzzle() && battle.phase === 'resolving') battle.phase = solved ? 'won' : 'lost';
  else nextRound(battle);
  refresh();
  if (inPuzzle()) refreshPuzzles();
  showResult(stars, feat, solved);
}
function showResult(stars: number, feat: boolean, solved: boolean) {
  if (!['won', 'lost', 'draw'].includes(battle.phase)) return;
  const won = battle.phase === 'won', final = stars > 0 && boutIndex === bouts.length - 1;
  const next = $<HTMLButtonElement>('#next-bout');
  $('#puzzle-conditions').hidden = !inPuzzle();
  $('#review-result').hidden = lastEvents.length === 0;
  const running = inGauntlet(), gauntletFinal = running && won && gauntlet.leg === gauntletLength - 1;
  if (inPuzzle()) {
    next.hidden = !solved || puzzleIndex === puzzles().length - 1;
    next.textContent = '下一道残局';
    $('#play-again').textContent = '重摆残局';
    $('#result-label').textContent = '每日残局';
    $('#result-title').textContent = solved ? '解局成功' : '还差一步';
    $('#result-copy').textContent = solved ? `当天已解 ${puzzles().filter((_, i) => puzzleMask & (1 << i)).length} / ${puzzles().length} 局。` : puzzles()[puzzleIndex].instruction;
    const conditions = puzzleResult(puzzleIndex, puzzleDay, battle, lastEvents);
    $('#puzzle-conditions').replaceChildren(...conditions.map(condition => {
      const item = document.createElement('li');
      item.textContent = `${condition.met ? '已达成' : '未达成'} · ${condition.label}`;
      item.classList.toggle('met', condition.met);
      return item;
    }));
    $('#result-feat').hidden = true;
    $<HTMLDialogElement>('#result').showModal();
    return;
  }
  next.hidden = running ? !won || gauntletFinal : !stars || final;
  $('#play-again').textContent = running ? '开始新连战' : '再战一场';
  next.textContent = running ? '选择下一站' : availableStudy(journey) ? '选修一门武艺' : '前往下一场';
  $('#result-title').textContent = gauntletFinal ? '六阵皆破' : final ? '无心道场，开门授艺' : won ? '此番试合，你赢了' : battle.phase === 'draw' ? '双刀俱落，试合平局' : '此番落败，来日再战';
  $('#result-label').textContent = gauntletFinal ? '连战通关' : final ? '旅程完成' : stars ? '✦'.repeat(stars) + '✧'.repeat(3 - stars) : won ? '试合胜利' : battle.phase === 'draw' ? '试合平局' : '试合落败';
  $('#result-copy').textContent = gauntletFinal
    ? `六场连战共 ${gauntlet.rounds} 回合，终局剩余 ${battle.player.hp} 点体力。路线：${gauntlet.visited.map(index => bouts[index].title).join(' → ')}。`
    : running && won ? `本场用时 ${battle.round} 回合，剩余 ${battle.player.hp} 体力。下一场开始前回复 26 体力与 1 气力。`
    : final
    ? `真澄将本堂的钥匙交给了你。明日来学剑的人，会先在这片木地板上学会站稳。十场试合已全部开放，你可以重打，争取集齐三十星。`
    : won ? `${battle.round} 回合取胜，剩余 ${battle.player.hp} 点体力。`
    : battle.phase === 'draw' ? '双方在同一轮倒下。' : '体力耗尽。试着预判走位、绕到敌人侧面。';
  $('#result-feat').hidden = !stars;
  $('#result-feat').textContent = feat ? `获得武印 · ${boutFeat(boutIndex)}` : `武印条件 · ${boutFeat(boutIndex)}`;
  const dialog = $<HTMLDialogElement>('#result');
  if (!dialog.open) dialog.showModal();
}
function rewindPracticeTurn() {
  if (!canRewind() || settling || !lastPracticeTurn) return;
  battle = lastPracticeTurn;
  presetComplete = presetCompleteBeforeTurn;
  comparingRound = battle.round;
  reviewedAttempt = null;
  lastPracticeTurn = null;
  reviewing = false;
  dragging = false;
  moveWithTechnique = false;
  rangePreview = null;
  pressedActionPointer = null;
  lastEvents = [];
  lastMoves = [];
  lastSummary = `回到第 ${battle.round} 回合。敌方行动已锁定，可以试试另一种走法。`;
  scene?.reset();
  $<HTMLDialogElement>('#result').close();
  refresh();
  $('#game').focus({ preventScroll: true });
}

function practiceBattle() {
  return createBattle({
    mode: $<HTMLSelectElement>('#battle-mode').value as BattleMode,
    habit: $<HTMLSelectElement>('#enemy-habit').value as EnemyHabit,
    school: ($<HTMLSelectElement>('#practice-school').value || undefined) as School | undefined,
  });
}

function restart(resume = false) {
  presetComplete = false;
  presetCompleteBeforeTurn = false;
  lastPracticeTurn = null;
  practiceAttempts = [];
  comparingRound = null;
  reviewedAttempt = null;
  epoch++;
  insightRound = 0;
  settling = false;
  moveWithTechnique = false;
  boutStats = newBoutStats();
  $('#bout-feat').classList.remove('ready');
  dragging = false;
  reviewing = false;
  lastEvents = [];
  lastMoves = [];
  scene?.reset();
  rangePreview = null;
  pressedActionPointer = null;
  battle = inPuzzle() ? createPuzzle(puzzleIndex, puzzleDay) : inGauntlet() ? createGauntletBattle(gauntlet.seed, gauntlet.leg, gauntlet.carry, gauntlet.rewards, gauntlet.school, gauntlet.route) : inJourney() ? createBout(boutIndex, journey) : practiceBattle();
  if (canRewind() && customLayout) applyPracticeLayout(battle, customLayout);
  layoutDraft = null;
  if (resume && checkpoint) {
    battle = structuredClone(checkpoint.battle);
    lastEvents = structuredClone(checkpoint.events);
    lastMoves = structuredClone(checkpoint.moves);
  }
  const venueIndex = inGauntlet() ? (gauntlet.route?.bout ?? gauntletBout(gauntlet.seed, gauntlet.leg)) : inJourney() ? boutIndex : 0;
  scene?.setVenue(inPuzzle() ? (puzzleIndex + 1) % 4 : Math.floor(venueIndex / 3));
  $('#restart').textContent = inPuzzle() ? '重摆残局' : inGauntlet() ? '开始新连战' : '重新挑战';
  stageMessage = '';
  lastSummary = resume && checkpoint ? checkpoint.summary : '拖动剑客选择落点。蓝色圆圈表示本回合的移动距离。';
  if (inGauntlet() && !resume) storeGauntlet();
  $<HTMLDialogElement>('#result').close();
  refreshJourney();
  refreshPuzzles();
  refresh();
  if (resume) showResult(0, false, false);
  else if (boutIndex === unlockedBout(journey)) showTraining();
  if (!resume && !inPuzzle() && !document.querySelector('dialog[open]')) scene?.banner(inJourney() || inGauntlet() ? $('#battle-title').textContent ?? '' : '试合开始', 'round');
}
const blue = 0x8bd5f4, gold = 0xf4ca74, red = 0xff927b;
function refreshPuzzleHint() {
  const hint = $('#puzzle-hint');
  const visible = inPuzzle() && battle.phase === 'planning' && !reviewing;
  hint.hidden = !visible;
  if (!visible) return;
  const guide = puzzleGuide(puzzleIndex, puzzleDay, battle);
  $('#puzzle-hint-toggle').textContent = ['看一条线索', '显示操作提示', '收起提示'][hintLevel];
  $('#puzzle-hint-copy').textContent = hintLevel === 2 ? guide.instruction : hintLevel === 1 ? guide.clue : '';
}

function renderForecast(action: Action | null, enabled: boolean) {
  const panel = $('#turn-forecast');
  panel.hidden = !enabled;
  if (!enabled) return;
  const result = action && previewRound(battle, action);
  $('#forecast-title').textContent = result ? `若此时${result.action}` : '本回合预演';
  const list = $('#forecast-list');
  if (!result) {
    const prompt = document.createElement('li');
    prompt.textContent = '选落点或预览招式，即可比较回合结果。';
    list.replaceChildren(prompt);
    return;
  }
  list.replaceChildren(...result.outcomes.map(outcome => {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    const details = document.createElement('span');
    name.textContent = outcome.id === 'player' ? '你' : outcome.name;
    details.textContent = [
      `体力 ${outcome.hp} → ${outcome.nextHp}`,
      outcome.blade > outcome.borrowed ? `刀伤 ${outcome.blade - outcome.borrowed}` : '',
      outcome.borrowed ? `误伤 ${outcome.borrowed}` : '',
      outcome.ground ? `震带 ${outcome.ground}` : '',
      outcome.nextHp === 0 ? '倒下' : '',
    ].filter(Boolean).join(' · ');
    row.classList.toggle('forecast-danger', outcome.id === 'player' && outcome.nextHp < outcome.hp);
    row.append(name, details);
    return row;
  }));
}

function reviewEscapes(moves: MoveEvent[], events: ActionEvent[]) {
  const playerMove = moves.find(move => move.id === 'player');
  if (!playerMove || same(playerMove.from, playerMove.to)) return null;
  const avoided = events.filter(event => {
    const attacker = { ...event.at, facing: event.facing };
    return event.id !== 'player' && inAttackRange(attacker, playerMove.from, event.action)
      && !inAttackRange(attacker, playerMove.to, event.action);
  });
  return avoided.length ? { from: playerMove.from, to: playerMove.to, avoided } : null;
}

function draw() {
  if (!scene) return;
  refreshPuzzleHint();
  if (layoutDraft) {
    const units = fighters(practiceBattle()).map(unit => ({ ...unit, ...layoutDraft![unit.id] }));
    scene.draw(units, null, {});
    scene.ring(layoutDraft[editorUnit()], .55, 0x80e6aa, .2);
    renderForecast(null, false);
    return;
  }
  const planning = battle.phase === 'planning' && !reviewing && !layoutDraft;
  const preview = previewPlayer(battle);
  const tells: Record<string, string> = {};
  const reading = planning && $('#read-tells').getAttribute('aria-pressed') === 'true';
  const action = rangePreview ?? (moveWithTechnique ? movingSkill(battle) : null) ?? battle.playerPlan.action;
  const clear = planning && seesThrough();
  renderForecast(action ?? (battle.moved ? 'attack' : null), clear);
  if (reading) {
    for (const enemy of alive(battle)) {
      const plan = battle.enemyPlans[enemy.id];
      const tell = plan.sweepWindup ? '蓄势横扫' : plan.windup ? '蓄锋' : enemy.charged ? '重刺' : !same(enemy, plan.destination) ? enemy.habit === 'flanker' ? '绕侧' : '趋近' : actionNames[plan.action ?? 'defend'];
      tells[enemy.id] = enemy.master && enemy.hp * 2 <= enemy.maxHp ? `破势 · ${tell}` : tell;
    }
  }
  const attempt = reviewedAttempt === null ? null : practiceAttempts[reviewedAttempt];
  const replayFighters = reviewing
    ? lastMoves.flatMap(move => {
      const fighter = [battle.player, ...battle.enemies].find(unit => unit.id === move.id);
      return fighter ? [{ ...fighter, ...move.to, facing: move.facing }] : [];
    })
    : fighters(battle);
  scene.draw(attempt?.fighters ?? replayFighters, planning && battle.moved ? preview : null, tells);
  const lane = hazardLane(battle, reviewing && battle.phase === 'planning' ? battle.round - 1 : battle.round);
  if (lane && (planning || reviewing || settling)) scene.hazardBand(lane);
  if (lane && planning && inHazard(preview, lane)) scene.ring(preview, .51, 0xc096ff, .27);
  if (planning) {
    const predicted = clear ? forecast(battle) : [];
    if (reading) {
      for (const enemy of alive(battle)) {
        if (battle.enemyPlans[enemy.id].windup) scene.range(enemy, enemy.facing, battle.enemyPlans[enemy.id].sweepWindup ? 'sweep' : 'thrust', 0xc096ff, .12);
        else if (enemy.charged && !clear) scene.range(enemy, enemy.facing, 'thrust', red, .14);
      }
    }
    if (battle.moved && predicted.some(entry => entry.victims.some(victim => victim.id === 'player'))) {
      scene.ring(preview, .45, red, .33);
    }
    for (const { enemy, victims } of predicted) {
      const source = battle.enemies.find(fighter => fighter.id === enemy.id)!;
      if (!same(source, enemy)) scene.path(source, enemy, red);
      scene.ring(enemy, .3, red, .3);
      if (lane && inHazard(enemy, lane)) scene.ring(enemy, .48, 0xc096ff);
      if (enemy.action !== 'defend' && enemy.action !== 'heal') {
        scene.range(enemy, enemy.facing, enemy.action, red, .26);
      }
      for (const victim of victims) {
        scene.ring(victim, .42, victim.id === 'player' ? red : 0xfbb062);
      }
    }
    if (battle.planningStep === 'move') scene.ring(battle.player, battle.player.move, blue, .07);
    if (battle.moved) {
      scene.path(battle.player, preview, blue);
      scene.ring(preview, .33, gold);
    }
    scene.arrow(preview, preview.facing, gold);
    if (inPuzzle() && hintLevel === 2) {
      const guide = puzzleGuide(puzzleIndex, puzzleDay, battle);
      if (guide.destination && guide.aim) {
        const green = 0x80e6aa;
        scene.path(battle.player, guide.destination, green);
        scene.ring(guide.destination, .38, green, .25);
        scene.arrow(guide.destination, Math.atan2(guide.aim.y - guide.destination.y, guide.aim.x - guide.destination.x), green);
      } else scene.range(battle.player, battle.player.facing, guide.action, 0x80e6aa, .16);
    }
    if (action && !dragging) {
      scene.range(preview, preview.facing, action, gold);
      for (const enemy of predicted.length ? predicted.map(entry => entry.enemy) : alive(battle)) {
        if (inAttackRange(preview, enemy, action)) scene.ring(enemy, .43, gold);
      }
    }
  }
  if (reviewing) {
    const escape = reviewEscapes(attempt?.moves ?? lastMoves, attempt?.events ?? lastEvents);
    if (escape) {
      scene.ring(escape.from, .49, 0xffab68, .22);
      scene.ring(escape.to, .46, 0x80e6aa, .22);
    }
    for (const move of attempt?.moves ?? lastMoves) scene.path(move.from, move.to, move.id === 'player' ? blue : red);
    for (const event of attempt?.events ?? lastEvents) {
      const color = event.id === 'player' ? gold : red;
      scene.range(event.at, event.facing, event.action, color, .18);
      scene.arrow(event.at, event.facing, color);
      if (attempt && event.id === 'player') {
        for (const hit of event.hits) {
          const target = attempt.fighters.find(fighter => fighter.id === hit.id);
          if (target) scene.ring(target, .57, gold, .16);
        }
      }
    }
  }
}

function bindBoard(view: DojoView) {
  const canvas = view.canvas;
  const world = (event: PointerEvent) => view.point(event);
  const pointFacing = (p: Point) => { if (distance(p, battle.playerPlan.destination) > .15) aim(Math.atan2(p.y - battle.playerPlan.destination.y, p.x - battle.playerPlan.destination.x)); };
  canvas.addEventListener('pointerdown', e => {
    if (layoutDraft && e.isPrimary && e.button === 0) {
      e.preventDefault();
      const point = world(e);
      layoutDraft[editorUnit()] = {
        ...layoutDraft[editorUnit()],
        x: Math.max(0, Math.min(COLS - 1, Math.round(point.x * 4) / 4)),
        y: Math.max(0, Math.min(ROWS - 1, Math.round(point.y * 4) / 4)),
      };
      showDraftPosition();
      draw();
      return;
    }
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
    if (dragging) { movePlayer(battle, clampDestination(battle.player, { x: p.x - dragOffset.x, y: p.y - dragOffset.y })); draw(); }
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
}

function previewAction(action: Action | null) {
  if (battle.phase !== 'planning' || dragging || reviewing) return;
  if (battle.moved && action && (battle.planningStep !== 'facing' || action !== movingSkill(battle))) return;
  rangePreview = action; draw();
  message(action ? `${actionNames[action]}范围预览 · 点击或松开出招，移出取消。` : '拖动落点后选方向即普攻；点击防御或技能，原地立即行动。');
}
const actionButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#attack, #defend, [data-skill], [data-quick-skill], [data-quick-action]'));
const buttonAction = (button: HTMLButtonElement) =>
  (button.dataset.skill ?? button.dataset.quickSkill ?? button.dataset.quickAction ?? button.id) as Action;
for (const btn of actionButtons) {
  const action = () => buttonAction(btn);
  btn.addEventListener('pointerenter', () => { if (!btn.disabled) previewAction(action()); });
  btn.addEventListener('pointerleave', () => previewAction(null));
  btn.addEventListener('focus', () => { if (!btn.disabled) previewAction(action()); });
  btn.addEventListener('blur', () => previewAction(null));
  btn.addEventListener('pointerdown', e => {
    if (btn.disabled || !e.isPrimary) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      pressedActionPointer = e.pointerId; btn.setPointerCapture(e.pointerId); previewAction(action());
    }
  });
  btn.addEventListener('pointermove', e => {
    if (pressedActionPointer !== e.pointerId) return;
    const r = btn.getBoundingClientRect(), within = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    previewAction(within ? action() : null);
  });
  btn.addEventListener('pointerup', e => {
    if (pressedActionPointer !== e.pointerId) return;
    const r = btn.getBoundingClientRect(), within = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    pressedActionPointer = null; if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    if (within) selectAction(action()); else previewAction(null);
  });
  btn.addEventListener('pointercancel', () => { pressedActionPointer = null; previewAction(null); });
  btn.addEventListener('click', e => { if ((e as PointerEvent).pointerType === 'touch' || (e as PointerEvent).pointerType === 'pen') return; selectAction(action()); });
}
$('#resume-journey').onclick = () => { boutIndex = unlockedBout(journey); restart(); };
function chooseGauntletReward() {
  const dialog = $<HTMLDialogElement>('#gauntlet-reward');
  const carry = gauntlet.carry;
  if (!carry) return;
  const choices = routeOffer(gauntlet.seed, gauntlet.leg, gauntlet.visited);
  const final = gauntlet.leg === gauntletLength - 2;
  $('#route-title').textContent = final ? '决战前的修行' : '选择下一站';
  $('#route-resources').textContent = `当前体力 ${carry.hp} / ${battle.player.maxHp} · 气力 ${carry.energy} / 8。进下一场前回复 26 体力与 1 气力。`;
  $('#route-history').textContent = `已走过 ${gauntlet.visited.map(index => bouts[index].title).join(' → ')}`;
  $('#reward-options').replaceChildren(...choices.map(route => {
    const { reward } = route;
    const bout = bouts[route.bout];
    const button = document.createElement('button');
    button.className = 'study-choice';
    const title = document.createElement('b');
    const opposition = document.createElement('span');
    const benefit = document.createElement('span');
    title.textContent = final ? gauntletRewards[reward].name : `${route.fierce ? '险路 · ' : ''}${bout.title}`;
    opposition.textContent = `${bout.venue} · ${bout.opponents.map(enemy => habitInfo[enemy.habit].name.replace('型', '')).join('、')}`;
    benefit.className = 'route-benefit';
    benefit.textContent = `${gauntletRewards[reward].name}${route.fierce ? ' ×2' : ''} · ${gauntletRewards[reward].description}`;
    button.append(title, opposition, benefit);
    if (route.fierce) {
      const risk = document.createElement('span');
      risk.className = 'route-risk';
      risk.textContent = '对手 +10 体力、普攻 +3。第 2 回合起，每回合出现会伤及双方的震带。';
      button.append(risk);
    }
    button.onclick = () => {
      if (reward === 'spring') carry.hp += 30;
      else {
        gauntlet.rewards.push(reward);
        if (route.fierce) gauntlet.rewards.push(reward);
      }
      gauntlet.route = route;
      gauntlet.visited.push(route.bout);
      gauntlet.leg++;
      dialog.close();
      restart();
    };
    return button;
  }));
  $<HTMLDialogElement>('#result').close();
  dialog.showModal();
}
$('#reward-back').onclick = () => {
  $<HTMLDialogElement>('#gauntlet-reward').close();
  $<HTMLDialogElement>('#result').showModal();
};
$('#gauntlet-reward').addEventListener('cancel', event => {
  event.preventDefault();
  $('#reward-back').click();
});
$('#next-bout').onclick = () => {
  if (inPuzzle()) { puzzleIndex++; hintLevel = 0; }
  else if (inGauntlet()) { chooseGauntletReward(); return; }
  else boutIndex++;
  restart();
};
$('#training').addEventListener('cancel', event => event.preventDefault());
$<HTMLSelectElement>('#puzzle-date').onchange = event => startPuzzles((event.currentTarget as HTMLSelectElement).value);
$('#puzzle-share-toggle').onclick = () => $<HTMLDialogElement>('#puzzle-share').showModal();
$('#puzzle-share-close').onclick = () => $<HTMLDialogElement>('#puzzle-share').close();
$('#puzzle-share-copy').onclick = async () => {
  const input = $<HTMLInputElement>('#puzzle-share-url');
  try {
    await navigator.clipboard.writeText(input.value);
    $('#puzzle-share-status').textContent = '链接已复制。';
  } catch {
    input.focus();
    input.select();
    $('#puzzle-share-status').textContent = '已选中链接，可以手动复制。';
  }
};
$('#puzzle-hint-toggle').onclick = () => {
  hintLevel = (hintLevel + 1) % 3;
  draw();
};
$('#resume-gauntlet').onclick = () => {
  $<HTMLSelectElement>('#battle-mode').value = 'gauntlet';
  enterGauntlet();
};
function currentPracticeSetup(layout: PracticeLayout): PracticeSetup {
  return {
    mode: $<HTMLSelectElement>('#battle-mode').value as BattleMode,
    habit: $<HTMLSelectElement>('#enemy-habit').value as EnemyHabit,
    school: ($<HTMLSelectElement>('#practice-school').value || undefined) as School | undefined,
    layout,
  };
}

function openPracticeSetup(setup: PracticeSetup, preset: typeof activePreset = null) {
  activePreset = preset;
  $<HTMLSelectElement>('#battle-mode').value = setup.mode;
  $<HTMLSelectElement>('#enemy-habit').value = setup.habit;
  $<HTMLSelectElement>('#practice-school').value = setup.school ?? '';
  customLayout = structuredClone(setup.layout);
  restart();
}

$('#practice-presets-open').onclick = () => {
  const dialog = $<HTMLDialogElement>('#practice-presets');
  $('#practice-preset-list').replaceChildren(...practicePresets.map(preset => {
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('strong');
    const instruction = document.createElement('span');
    title.textContent = preset.title;
    instruction.textContent = preset.instruction;
    button.append(title, instruction);
    button.onclick = () => {
      dialog.close();
      openPracticeSetup(preset.setup, preset);
      message(preset.instruction);
      $('#game').focus();
    };
    return button;
  }));
  dialog.showModal();
};
$('#layout-load').onclick = () => { if (savedLayout) openPracticeSetup(savedLayout); };
$('#layout-share').onclick = () => {
  if (!customLayout) return;
  const setup = currentPracticeSetup(customLayout);
  $<HTMLInputElement>('#practice-share-url').value = practiceSetupLink(new URL(location.href), setup).href;
  $('#practice-share-status').textContent = '';
  $<HTMLDialogElement>('#practice-share').showModal();
};
$('#practice-share-save').onclick = () => {
  if (!customLayout) return;
  savedLayout = currentPracticeSetup(structuredClone(customLayout));
  const saved = savePracticeSetup(savedLayout);
  $('#practice-share-status').textContent = saved ? '开局已保存到此浏览器。' : '开局已保留到本次页面。';
  refresh();
};
$('#practice-share-copy').onclick = async () => {
  const input = $<HTMLInputElement>('#practice-share-url');
  try {
    await navigator.clipboard.writeText(input.value);
    $('#practice-share-status').textContent = '链接已复制。';
  } catch {
    input.focus();
    input.select();
    $('#practice-share-status').textContent = '已选中链接，可以手动复制。';
  }
};
$('#layout-open').onclick = () => {
  const opening = practiceBattle();
  const units = fighters(opening);
  layoutDraft = structuredClone(customLayout ?? practiceLayout(opening));
  $<HTMLSelectElement>('#layout-unit').replaceChildren(...units.map(unit => new Option(unit.name, unit.id)));
  reviewing = false;
  reviewedAttempt = null;
  rangePreview = null;
  showDraftPosition();
  refresh();
  $('#layout-unit').focus();
};
$('#layout-unit').onchange = () => { showDraftPosition(); draw(); };
for (const id of ['#layout-x', '#layout-y', '#layout-facing', '#layout-hp', '#layout-energy']) {
  $(id).oninput = () => {
    const position = inputPosition();
    if (!layoutDraft || !position) return;
    layoutDraft[editorUnit()] = position;
    draw();
  };
  $(id).onchange = showDraftPosition;
}
$('#layout-cancel').onclick = () => { layoutDraft = null; refresh(); $('#layout-open').focus(); };
$('#layout-start').onclick = () => {
  if (!layoutDraft) return;
  const position = inputPosition();
  if (position) layoutDraft[editorUnit()] = position;
  activePreset = null;
  customLayout = layoutDraft;
  restart();
  $('#game').focus();
};
$('#layout-clear').onclick = () => { activePreset = null; customLayout = null; restart(); };
$('#battle-mode').onchange = () => { activePreset = null; customLayout = null; layoutDraft = null; if (inPuzzle()) startPuzzles(); else if (inGauntlet()) enterGauntlet(); else restart(); }; $('#enemy-habit').onchange = $('#practice-school').onchange = () => { activePreset = null; restart(); };
$('#moving-technique').onclick = () => {
  moveWithTechnique = !moveWithTechnique;
  rangePreview = null;
  refresh();
  $('#game').focus({ preventScroll: true });
};
$('#undo').onclick = () => { moveWithTechnique = false; reviewedAttempt = null; reviewing = false; dragging = false; rangePreview = null; undoMove(battle); refresh(); };
$('#rewind-round').onclick = $('#rewind-result').onclick = rewindPracticeTurn;
$('#review-round').onclick = () => { rangePreview = null; reviewedAttempt = null; reviewing = !reviewing; refresh(); };
$('#restart').onclick = $('#play-again').onclick = () => { if (inGauntlet()) startGauntlet(); else restart(); }; $('#view-board').onclick = () => $<HTMLDialogElement>('#result').close();
$('#review-result').onclick = () => {
  $<HTMLDialogElement>('#result').close();
  reviewedAttempt = null;
  reviewing = true;
  refresh();
  $('#review-round').focus({ preventScroll: true });
  $('#game').scrollIntoView({ block: 'nearest' });
};
$('#reopen-result').onclick = () => $<HTMLDialogElement>('#result').showModal();
$('#help-toggle').onclick = () => $<HTMLDialogElement>('#help').showModal(); document.querySelectorAll<HTMLButtonElement>('.close-dialog,.close-help').forEach(btn => btn.onclick = () => $<HTMLDialogElement>('#help').close());
$('#insight').onclick = () => {
  if (battle.phase !== 'planning' || settling || reviewing || insightRound === battle.round || battle.player.energy < 1) return;
  battle.player.energy -= 1;
  insightRound = battle.round;
  tone('insight');
  scene?.banner('看破', 'call');
  refresh();
  $('#game').focus({ preventScroll: true });
};
$('#assist-toggle').onclick = () => {
  assist = !assist;
  try { localStorage.setItem('taiko-dojo.assist', assist ? '1' : '0'); } catch { /* Optional setting. */ }
  refresh();
};
$('#sound-toggle').onclick = () => { sound = !sound; $('#sound-toggle').textContent = `音效：${sound ? '开' : '关'}`; $('#sound-toggle').setAttribute('aria-pressed', String(sound)); tone(); };
window.addEventListener('keydown', event => {
  // Number keys pick a technique even while a button still has focus from the last click.
  const typing = event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName);
  if (!typing && !layoutDraft && !document.querySelector('dialog[open]') && battle.phase === 'planning' && !reviewing && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const hotkeys: Record<string, Action> = { '1': 'attack', '2': 'defend', '3': 'crescent', '4': 'thrust', '5': 'heal' };
    if (hotkeys[event.key]) { event.preventDefault(); selectAction(hotkeys[event.key]); return; }
    if (event.key === 'q' || event.key === 'Q') { event.preventDefault(); $('#insight').click(); return; }
  }
  if (layoutDraft || document.querySelector('dialog[open]') || battle.phase !== 'planning' || reviewing || (event.target instanceof HTMLElement && ['BUTTON', 'INPUT', 'SELECT'].includes(event.target.tagName))) return;
  const arrows: Record<string, Point> = { ArrowUp: { x: 0, y: -.25 }, ArrowRight: { x: .25, y: 0 }, ArrowDown: { x: 0, y: .25 }, ArrowLeft: { x: -.25, y: 0 } };
  if (arrows[event.key]) { event.preventDefault(); const v = arrows[event.key]; if (battle.planningStep === 'move') { const p = battle.playerPlan.destination; movePlayer(battle, clampDestination(battle.player, { x: p.x + v.x, y: p.y + v.y })); refresh(); } else if (battle.planningStep === 'facing') aim(battle.playerPlan.facing + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -.1 : .1)); }
  if (event.key === 'Enter') { event.preventDefault(); if (battle.planningStep === 'move') { finishMove(battle); if (!battle.moved) void perform(); else refresh(); } else if (battle.planningStep === 'facing') finishAttack(); }
  if (event.key === 'Escape') { moveWithTechnique = false; undoMove(battle); refresh(); }
});
Object.defineProperty(window, '__hold', { value: (ms: number) => scene?.hold(ms) });
Object.defineProperty(window, '__pace', { value: (pace: number) => { if (scene) scene.pace = pace; } });
Object.defineProperty(window, '__screen', { value: (x: number, y: number) => scene?.screen({ x, y }) });
Object.defineProperty(window, '__dojo', { get: () => JSON.parse(JSON.stringify({ ...battle, preview: previewPlayer(battle), reviewing, rangePreview, lastMoves, lastEvents })) });

$('#read-tells').onclick = () => {
  const button = $('#read-tells');
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(enabled));
  button.textContent = `读招：${enabled ? '开' : '关'}`;
  draw();
};
try {
  scene = new DojoView($('#game'));
  bindBoard(scene);
  const url = new URL(location.href);
  const sharedPractice = practiceSetupFromLink(url);
  const shared = puzzleFromLink(url);
  if (sharedPractice) openPracticeSetup(sharedPractice);
  else if (shared) {
    $<HTMLSelectElement>('#battle-mode').value = 'puzzle';
    startPuzzles(shared.day, shared.index);
  } else if (inPuzzle()) startPuzzles();
  else if (inGauntlet()) enterGauntlet();
  else restart();
} catch (error) {
  console.error(error);
  $('#game').textContent = '无法启动 3D 战场。请启用 WebGL 2 后重新加载。';
  document.querySelectorAll<HTMLButtonElement>('main button').forEach(button => { button.disabled = true; });
}
