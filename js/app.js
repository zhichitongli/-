import { WORLD, COURSE_WORLD, drawLobby, drawCourse, drawPortrait } from './art.js?v=20261203-anime-guide';
import { validateProfile, readProfile, writeProfile, findPath, movePlayer } from './model.js';
import { INTRO_SLIDES } from './intro-slides.js?v=20261203-preload-rotate';
import { createCompanion, updateCompanion } from './companion.js?v=20261203-deepseek-sprites';
import { joystickVector } from './touch.js';
import { FieldBattleUI as BattleUI } from './field-ui.js?v=20261203-quiz-tools';
import { BATTLE_HERO, battleTargetAt, drawBattleScene } from './battle-art.js?v=20261203-quiz-tools';
import { IntroPacer } from './intro-pacing.js';
import { displayLayout, toggleFullscreen } from './display-mode.js?v=20261203-preload-rotate';
import { gamePoint, gameRect } from './game-viewport.js?v=20261203-preload-rotate';
import { IntroPreloader } from './intro-preload.js?v=20261203-preload-rotate';

const $ = id => document.getElementById(id);
const canvas = $('worldCanvas');
const stage = $('worldStage');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const saved = readProfile(storage);
const openingRequested = new URLSearchParams(window.location.search).get('intro') === '1';
const state = {
  profile: saved,
  scene: 'lobby',
  player: { ...WORLD.spawn, gender: saved?.gender || 'male', direction: 'down', moving: false },
  nearest: null,
  hovered: null,
  battle: null
};
state.companion = createCompanion(state.player, WORLD);
const keys = new Set();
const touchVector = { x: 0, y: 0 };
let joystickPointerId = null;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const touchMode = () => window.matchMedia('(pointer: coarse), (any-pointer: coarse), (max-width: 700px)').matches || navigator.maxTouchPoints > 0;
const currentWorld = () => state.scene === 'course' ? COURSE_WORLD : WORLD;
let selectedGender = saved?.gender || null;
let route = [];
let pendingInteraction = null;
let transitioning = false;
let toastTimer;
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let walkPhase = 0;
let lastTime = performance.now();
let lastDialogFocus = null;
let openingActive = !saved || openingRequested;
let openingIndex = 0;
const openingPreload = new IntroPreloader(INTRO_SLIDES);
let openingReady = false;
let openingLoadFailed = false;
let landscapePreferred = false;
let openingStarted = false;
let openingTransitioning = false;
let openingSession = 0;
const openingPacer = new IntroPacer();
let openingPaceTimer;
const battleUI = new BattleUI($('battleOverlay'), {
  onLeave: result => {
    teleport('lobby');
    if (result) setTimeout(() => toast(`本次得分 ${result.score} · 击败 ${result.defeatedCount} 个敌人`), 800);
  },
  onState: battle => { state.battle = battle; $('profileButton').disabled = !!battle; },
  reducedMotion: () => reducedMotion.matches
});

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2600);
}

function stopMovement() {
  keys.clear();
  resetJoystick();
  route = [];
  pendingInteraction = null;
  state.player.moving = false;
}

function blocked() {
  return openingActive || !state.profile || !!state.battle || !$('createOverlay').hidden || !$('dialogOverlay').hidden || transitioning || !['lobby', 'course'].includes(state.scene);
}

function resetJoystick() {
  touchVector.x = 0;
  touchVector.y = 0;
  const pointerId = joystickPointerId;
  joystickPointerId = null;
  const joystick = $('touchJoystick');
  if (pointerId !== null && joystick.hasPointerCapture(pointerId)) joystick.releasePointerCapture(pointerId);
  joystick.classList.remove('pressed');
  $('joystickThumb').style.setProperty('--stick-x', '0px');
  $('joystickThumb').style.setProperty('--stick-y', '0px');
}

function refreshInputHints() {
  const touch = touchMode();
  document.body.classList.toggle('touch-enabled', touch);
  const fullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
  for (const id of ['fullscreenButton', 'introFullscreenButton']) {
    $(id).hidden = !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    $(id).textContent = fullscreen ? '退出全屏' : '全屏';
    $(id).setAttribute('aria-pressed', String(fullscreen));
  }
  for (const id of ['landscapeButton', 'introLandscapeButton']) {
    $(id).textContent = landscapePreferred ? '自动方向' : '横屏';
    $(id).setAttribute('aria-pressed', String(landscapePreferred));
    $(id).title = landscapePreferred ? '恢复跟随手机方向' : '切换为横屏布局';
  }
  $('controlHints').textContent = touch
    ? '拖动摇杆移动 · 点地面也能行走'
    : state.scene === 'course' ? 'WASD / 方向键移动 · 点击地面行走' : 'WASD / 方向键移动 · E 交互 · 点击地面行走';
}

const openingDelay = ms => new Promise(resolve => setTimeout(resolve, reducedMotion.matches ? 0 : ms));
const currentOpening = session => openingActive && session === openingSession;

function updateOpeningPace(session) {
  clearTimeout(openingPaceTimer);
  if (!currentOpening(session)) return;
  const seconds = openingPacer.secondsRemaining;
  $('introNextHint').textContent = seconds ? `${seconds} 秒后可翻页` : '点击屏幕继续';
  $('introOverlay').setAttribute('aria-disabled', String(openingTransitioning || seconds > 0));
  if (seconds) openingPaceTimer = setTimeout(() => updateOpeningPace(session), 250);
}

async function prepareOpening(session) {
  openingReady = false;
  openingLoadFailed = false;
  $('introStartLabel').textContent = '正在准备开场';
  $('introOverlay').setAttribute('aria-disabled', 'true');
  $('introLoading').hidden = true;
  try {
    await openingPreload.prepare((loaded, total) => {
      if (!currentOpening(session) || openingStarted) return;
      $('introLoadLabel').textContent = `准备画面 ${loaded} / ${total}`;
      $('introLoadProgress').style.width = `${loaded / total * 100}%`;
      $('introLoadTrack').setAttribute('aria-valuenow', loaded);
    });
    if (!currentOpening(session)) return;
    openingReady = true;
    $('introStartLabel').textContent = '点击屏幕开始游戏';
    $('introLoadLabel').textContent = '全部画面已就绪';
    $('introOverlay').setAttribute('aria-label', '全部开场画面已准备好，点击屏幕开始游戏');
    $('introOverlay').setAttribute('aria-disabled', 'false');
  } catch {
    if (!currentOpening(session)) return;
    openingLoadFailed = true;
    $('introStartLabel').textContent = '画面准备未完成，点击重试';
    $('introLoadLabel').textContent = `已准备 ${openingPreload.loaded} / ${INTRO_SLIDES.length} · 也可点击右上角跳过`;
    $('introOverlay').setAttribute('aria-label', '画面准备未完成，点击重试或使用右上角跳过');
    $('introOverlay').setAttribute('aria-disabled', 'false');
  }
}

async function showOpeningFrame(session) {
  const slide = INTRO_SLIDES[openingIndex];
  if (!currentOpening(session)) return;
  // Reuse the decoded element itself; changing pages never assigns a new URL.
  const image = openingPreload.images[openingIndex];
  const previous = $('introImage');
  image.className = 'intro-image';
  image.style.transitionDuration = '0ms';
  image.draggable = false;
  if (image !== previous) {
    previous.removeAttribute('id');
    image.id = 'introImage';
    previous.replaceWith(image);
  }
  image.alt = slide.alt;
  $('introCounter').textContent = `${openingIndex + 1} / ${INTRO_SLIDES.length}`;
  $('introOverlay').setAttribute('aria-label', `开场故事，第${openingIndex + 1}张，共${INTRO_SLIDES.length}张，${slide.title}。点击屏幕继续。`);
  void image.offsetWidth;
  image.style.transitionDuration = `${reducedMotion.matches ? 0 : 650}ms`;
  $('introOverlay').classList.add('is-playing');
  $('introOverlay').classList.remove('is-fading');
  image.classList.add('is-visible');
}

function resetOpeningPresentation() {
  clearTimeout(openingPaceTimer);
  openingPacer.reset();
  const image = $('introImage');
  image.style.transitionDuration = '0ms';
  image.classList.remove('is-visible');
  $('introOverlay').classList.remove('is-playing', 'is-fading');
  image.alt = '';
  $('introCounter').textContent = `1 / ${INTRO_SLIDES.length}`;
  $('introStartPrompt').classList.remove('is-leaving');
  $('introStartPrompt').hidden = false;
  $('introLoading').hidden = true;
  $('introOverlay').setAttribute('aria-label', '点击屏幕开始游戏');
  $('introNextHint').textContent = '点击屏幕继续';
  $('introOverlay').setAttribute('aria-disabled', 'false');
}

async function advanceOpening() {
  if (!openingActive || openingTransitioning) return;
  if (!openingStarted && !openingReady) {
    if (openingLoadFailed) prepareOpening(openingSession);
    return;
  }
  if (openingStarted && !openingPacer.canAdvance) return;
  const session = openingSession;
  openingTransitioning = true;
  $('introOverlay').setAttribute('aria-disabled', 'true');
  $('introOverlay').classList.add('is-fading');
  if (!openingStarted) {
    openingStarted = true;
    $('introStartPrompt').classList.add('is-leaving');
    await openingDelay(320);
    if (!currentOpening(session)) return;
    $('introStartPrompt').hidden = true;
  } else {
    $('introImage').style.transitionDuration = `${reducedMotion.matches ? 0 : 420}ms`;
    $('introImage').classList.remove('is-visible');
    await openingDelay(420);
    if (!currentOpening(session)) return;
    if (openingIndex + 1 >= INTRO_SLIDES.length) {
      await openingDelay(150);
      if (currentOpening(session)) finishOpening();
      return;
    }
    openingIndex += 1;
  }
  await openingDelay(150);
  if (!currentOpening(session)) return;
  await showOpeningFrame(session);
  if (!currentOpening(session)) return;
  await openingDelay(650);
  if (currentOpening(session)) {
    openingTransitioning = false;
    openingPacer.showPage();
    updateOpeningPace(session);
  }
}

function startOpening() {
  stopMovement();
  closeDialog(false);
  openingSession += 1;
  openingActive = true;
  openingIndex = 0;
  openingStarted = false;
  openingTransitioning = false;
  resetOpeningPresentation();
  $('createOverlay').hidden = true;
  $('introOverlay').hidden = false;
  $('introToolbar').hidden = false;
  $('introReplayExit').hidden = false;
  document.body.classList.remove('creating');
  document.body.classList.add('opening');
  prepareOpening(openingSession);
  requestAnimationFrame(() => $('introOverlay').focus());
}

function finishOpening() {
  if (!openingActive) return;
  openingSession += 1;
  openingActive = false;
  openingStarted = false;
  openingTransitioning = false;
  $('introOverlay').hidden = true;
  clearTimeout(openingPaceTimer);
  openingPacer.reset();
  $('introToolbar').hidden = true;
  $('introReplayExit').hidden = true;
  document.body.classList.remove('opening');
  if (state.profile) {
    refreshIdentity();
    (state.scene === 'course' ? $('returnLobby') : canvas).focus({ preventScroll: true });
  } else openCreation();
}

function fitCanvas() {
  const viewport = window.visualViewport;
  const layout = displayLayout(Math.round(viewport?.width || window.innerWidth), Math.round(viewport?.height || window.innerHeight), landscapePreferred);
  const root = $('gameScreen');
  root.dataset.rotated = String(layout.rotated);
  root.style.setProperty('--game-width', `${layout.width}px`);
  root.style.setProperty('--game-height', `${layout.height}px`);
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  scale = Math.min(width / WORLD.width, height / WORLD.height);
  offsetX = (width - WORLD.width * scale) / 2;
  offsetY = (height - WORLD.height * scale) / 2;
  Object.assign(canvas.style, {
    width: `${WORLD.width * scale}px`, height: `${WORLD.height * scale}px`,
    left: `${offsetX}px`, top: `${offsetY}px`
  });
  const guideWidth = 78 * scale, guideHeight = 84 * scale;
  Object.assign($('lobbyGuide').style, {
    width: `${guideWidth}px`, height: `${guideHeight}px`,
    left: `${offsetX + WORLD.ai.x * scale - guideWidth / 2}px`,
    top: `${offsetY + 156 * scale - guideHeight}px`
  });
  refreshInputHints();
}

function refreshIdentity() {
  $('playerName').textContent = state.profile?.name || '未登记';
  $('playerGender').textContent = state.profile ? (state.profile.gender === 'female' ? '女' : '男') : '';
  drawPortrait($('hudPortrait'), state.profile?.gender || selectedGender || 'male');
  drawPortrait($('malePreview'), 'male');
  drawPortrait($('femalePreview'), 'female');
  document.querySelectorAll('[data-gender]').forEach(button => {
    const selected = button.dataset.gender === selectedGender;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('selected', selected);
  });
  refreshInputHints();
}

function openCreation(editing = false) {
  stopMovement();
  closeDialog(false);
  selectedGender = editing ? state.profile?.gender || null : null;
  $('nameInput').value = editing ? state.profile?.name || '' : '';
  $('createError').textContent = '';
  $('createCancel').hidden = !editing;
  $('createOverlay').hidden = false;
  document.body.classList.add('creating');
  refreshIdentity();
  const first = document.querySelector('[data-gender]');
  requestAnimationFrame(() => first?.focus());
}

function closeCreation() {
  if (!state.profile) return;
  $('createOverlay').hidden = true;
  document.body.classList.remove('creating');
  state.player.gender = state.profile.gender;
  refreshIdentity();
  canvas.focus({ preventScroll: true });
}

function closeDialog(restoreFocus = true) {
  $('dialogOverlay').hidden = true;
  $('dialogOverlay').classList.remove('is-portal');
  $('dialogBody').replaceChildren();
  $('dialogActions').replaceChildren();
  stopMovement();
  if (restoreFocus && state.profile) {
    const focus = lastDialogFocus?.isConnected && $('createOverlay').hidden ? lastDialogFocus : canvas;
    focus?.focus({ preventScroll: true });
  }
}

function openDialog({ title, speaker = '智能体', paragraphs = [], actions = [], empty = false, variant = 'default' }) {
  stopMovement();
  if ($('dialogOverlay').hidden) lastDialogFocus = document.activeElement;
  const portal = variant === 'portal';
  $('dialogOverlay').classList.toggle('is-portal', portal);
  $('dialogPanel').classList.toggle('has-agent', !portal);
  $('dialogClose').textContent = portal ? '×' : '关闭';
  $('dialogClose').setAttribute('aria-label', portal ? '关闭传送面板' : '关闭对话');
  $('dialogClose').title = '关闭';
  $('dialogTitle').textContent = title;
  $('dialogSpeaker').textContent = speaker;
  $('guidePortrait').hidden = portal;
  $('dialogBody').replaceChildren();
  if (portal) {
    const visual = document.createElement('div'); visual.className = 'portal-preview';
    visual.setAttribute('aria-hidden', 'true');
    visual.innerHTML = '<span class="portal-preview-line"></span><svg viewBox="0 0 96 96" fill="none" shape-rendering="crispEdges"><path d="M20 82V24h8V14h40v10h8v58" stroke="#718e8d" stroke-width="4"/><path d="M30 80V30h6V22h24v8h6v50" fill="#243d40" stroke="#9bcbba" stroke-width="4"/><path d="M46 30h4v48h-4z" fill="#d3e6c6"/><path d="M34 36h6v4h-6zm22 0h6v4h-6zM34 62h6v4h-6zm22 0h6v4h-6z" fill="#8ba99c"/><path d="M12 82h72v6H12z" fill="#6d8580"/><path d="M4 88h88v4H4z" fill="#344c4a"/></svg><span class="portal-ready"><i></i>通道已就绪</span>';
    $('dialogBody').appendChild(visual);
  }
  for (const text of paragraphs) {
    const p = document.createElement('p');
    p.textContent = text;
    $('dialogBody').appendChild(p);
  }
  if (empty) {
    const panel = document.createElement('div');
    panel.className = 'empty-course';
    const marker = document.createElement('span');
    marker.className = 'empty-course-mark';
    marker.setAttribute('aria-hidden', 'true');
    const p = document.createElement('p');
    p.textContent = '等待课程载入';
    panel.append(marker, p);
    $('dialogBody').appendChild(panel);
  }
  $('dialogActions').replaceChildren();
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.className = action.primary ? 'button primary' : 'button secondary';
    button.addEventListener('click', action.run);
    $('dialogActions').appendChild(button);
  }
  $('dialogOverlay').hidden = false;
  requestAnimationFrame(() => $('dialogActions').querySelector('button')?.focus());
}

function backgroundText() {
  return [
    `欢迎，${state.profile.name}。你诞生于战争之后的地下设施。旧人类留下的城市，如今只剩沉默。`,
    '我从生命保存库中培育了你们。我会提供食物与庇护；你们需要学习知识，长大，维持这些设施的运转。'
  ];
}

function controlsText() {
  return touchMode() ? [
    '拖动左下角摇杆移动，也可以点地面行走。点击右侧工作台上的我或正前方的门，会自动走近；靠近后也可以点右下角“交互”。',
    '在门前选择“传送”，即可进入演算训练场。你随时可以回来查看引导。'
  ] : [
    '使用 WASD、方向键或左下角摇杆移动，靠近目标时按 E 交互。也可以点击地面行走，点击我或传送门自动走近并交互。',
    '在门前选择“传送”，即可进入演算训练场。你随时可以回来查看引导。'
  ];
}

function showIntroduction(step = 0) {
  openDialog({
    title: step === 0 ? '欢迎回到人类的世界' : '在这里行走',
    paragraphs: step === 0 ? backgroundText() : controlsText(),
    actions: [{ label: step === 0 ? '继续' : '进入大厅', primary: true, run: () => step === 0 ? showIntroduction(1) : closeDialog() }]
  });
}

function showGuide(section = 'menu') {
  if (!state.profile || transitioning) return;
  const back = { label: '返回引导', run: () => showGuide('menu') };
  if (section === 'background') {
    openDialog({ title: '这里是什么地方', paragraphs: backgroundText(), actions: [back, { label: '结束对话', primary: true, run: () => closeDialog() }] });
  } else if (section === 'controls') {
    openDialog({ title: '大厅操作', paragraphs: controlsText(), actions: [back, { label: '明白了', primary: true, run: () => closeDialog() }] });
  } else if (section === 'calculus') {
    openDialog({ title: '高数游戏指引', paragraphs: ['用左右摇杆或 A / D 移动，接近后敌人会高亮，此时才能攻击。击败敌人后继续向右走，就会遇到下一只。', '初始生命200、攻击力100。每回合可普攻或重击一次，满70能量时可额外释放战技。普攻答一题，答对基础伤害100，充能10；重击逐题蓄力，第一/二/三题答错分别为0/30/120基础伤害，全对300，充能40。战技基础伤害500，回复20生命。', '普攻和重击答对后自动继续，三连问可以回看前题。答错时先阅读解析，再点击继续。攻击后若没有可用战技，会自动进入敌方回合；能量充满时可追加战技，或点击“结束回合”。', '敌人蓄力时可移动离开地面标记，完全闪避；没有躲开则有20秒回答防御题，答对抵消90%伤害，超时未答则防御失败。', '每次出击共有3次提示机会。普攻、重击和防御题共用次数，查看提示不会暂停防御倒计时；重击换题与遇到新敌人也不会重置次数。', '史莱姆的20%抗性，每次固定减去“角色攻击力×20%”：攻击力100时，普攻80、完整重击280、战技480。锈甲守卫可破甲，棱镜哨机闪避后会暴露核心。', '顶部得分随实际伤害增长。返回大厅时，剩余生命和能量会以每点10分转为分数。敌人数值缓慢提升，并有增长上限；闪避、答题防御和战技治疗始终可用。'], actions: [back, { label: '结束对话', primary: true, run: () => closeDialog() }] });
  } else {
    openDialog({ title: '有什么需要了解？', paragraphs: ['学习开始之前，先熟悉你所在的地方。'], actions: [
      { label: '这里是什么地方', run: () => showGuide('background') },
      { label: '大厅操作', run: () => showGuide('controls') },
      { label: '高数游戏指引', run: () => showGuide('calculus') },
      { label: '结束对话', primary: true, run: () => closeDialog() }
    ] });
  }
}

function interact(kind) {
  if (blocked()) return;
  state.player.direction = 'up';
  if (kind === 'ai') showGuide();
  else if (kind === 'door') openDialog({
    title: '演算回廊', speaker: '传送门 · 通道控制', variant: 'portal', paragraphs: ['接近高亮的敌人，以知识迎战。击败敌人后，继续向右前进。'],
    actions: [
      { label: '传送', primary: true, run: () => teleport('course') }
    ]
  });
}

function teleport(destination) {
  if (transitioning || !state.profile) return;
  if (state.battle) battleUI.stop();
  closeDialog(false);
  stopMovement();
  transitioning = true;
  $('transitionOverlay').classList.add('active');
  const delay = reducedMotion.matches ? 0 : 360;
  setTimeout(() => {
    state.scene = destination;
    state.player.x = destination === 'lobby' ? WORLD.door.approach.x : BATTLE_HERO.x;
    state.player.y = destination === 'lobby' ? WORLD.door.approach.y + 24 : BATTLE_HERO.y;
    state.player.direction = destination === 'lobby' ? 'down' : 'right';
    state.companion = createCompanion(state.player, currentWorld());
    state.nearest = null;
    state.hovered = null;
    document.body.classList.toggle('course', destination === 'course');
    $('courseOverlay').hidden = true;
    $('locationLabel').textContent = destination === 'course' ? '地下设施 · 演算回廊' : '地下设施 · 接入大厅';
    refreshInputHints();
    if (destination === 'course') {
      battleUI.start(state.profile, { ready: false });
      window.dispatchEvent(new CustomEvent('game:teleport', { detail: { profile: { ...state.profile }, destination: 'course' } }));
    }
    setTimeout(() => {
      $('transitionOverlay').classList.remove('active');
      transitioning = false;
      if (destination === 'course') battleUI.unlock();
      else canvas.focus({ preventScroll: true });
    }, delay);
  }, delay);
}

function pointFromEvent(event) {
  const point = gamePoint(event);
  return { x: (point.x - offsetX) / scale, y: (point.y - offsetY) / scale };
}

function targetAt(point) {
  if (state.scene !== 'lobby') return null;
  if (point.x >= 278 && point.x <= 363 && point.y >= 42 && point.y <= 152) return 'door';
  if (point.x >= 476 && point.x <= 556 && point.y >= 68 && point.y <= 203) return 'ai';
  return null;
}

function near(kind) {
  const target = WORLD[kind];
  return Math.hypot(state.player.x - target.x, state.player.y - target.y) <= target.radius;
}

function updateNearest() {
  if (state.scene !== 'lobby') { state.nearest = null; return; }
  const options = ['ai', 'door'].filter(near);
  state.nearest = options.sort((a, b) => Math.hypot(state.player.x - WORLD[a].x, state.player.y - WORLD[a].y) - Math.hypot(state.player.x - WORLD[b].x, state.player.y - WORLD[b].y))[0] || null;
}

function face(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) state.player.direction = dx < 0 ? 'left' : 'right';
  else if (dy !== 0) state.player.direction = dy < 0 ? 'up' : 'down';
}

function stepMovement(dt) {
  state.player.moving = false;
  if (blocked()) return;
  const has = direction => ({ up: ['w', 'arrowup'], down: ['s', 'arrowdown'], left: ['a', 'arrowleft'], right: ['d', 'arrowright'] }[direction].some(key => keys.has(key)));
  let dx = Number(has('right')) - Number(has('left')) + touchVector.x;
  let dy = Number(has('down')) - Number(has('up')) + touchVector.y;
  const manual = !!(dx || dy);
  if (manual) {
    route = [];
    pendingInteraction = null;
  } else if (route.length) {
    const next = route[0];
    dx = next.x - state.player.x;
    dy = next.y - state.player.y;
    if (Math.hypot(dx, dy) < 1.2) { route.shift(); return; }
  }
  if (dx || dy) {
    const distance = Math.hypot(dx, dy);
    const speed = manual ? Math.min(1, distance) : 1;
    const amount = Math.min(74 * dt * speed, route.length ? distance : Infinity);
    const moved = movePlayer(state.player, dx / distance * amount, dy / distance * amount, currentWorld());
    state.player.x = moved.x;
    state.player.y = moved.y;
    state.player.moving = moved.moved;
    face(dx, dy);
    if (moved.moved) walkPhase += dt * 8;
    else if (route.length) { route = []; pendingInteraction = null; }
  }
  updateNearest();
  if (pendingInteraction && near(pendingInteraction)) {
    const kind = pendingInteraction;
    route = [];
    pendingInteraction = null;
    interact(kind);
  }
}

function refreshContext() {
  const hidden = blocked();
  $('lobbyGuide').hidden = state.scene !== 'lobby' || !!state.battle;
  const touch = touchMode();
  const prompt = $('contextPrompt');
  const anchored = !hidden && !touch && !!state.nearest;
  $('controlHints').hidden = hidden || (touch && !!state.nearest);
  $('touchControls').hidden = hidden;
  $('touchInteract').hidden = hidden || !state.nearest;
  prompt.hidden = hidden || !state.nearest;
  prompt.classList.toggle('is-world-anchored', anchored);
  prompt.classList.toggle('is-left-side', anchored && state.nearest === 'ai');
  if (!hidden && state.nearest) {
    const next = touch ? '点击右下角“交互”' : state.nearest === 'door' ? '按E开始游戏' : '按E向智能体获取帮助';
    if (prompt.textContent !== next) prompt.textContent = next;
  }
  if (anchored) {
    const target = WORLD[state.nearest];
    const x = state.nearest === 'door' ? target.x + 54 : target.x - 52;
    const y = target.y - 45;
    const left = `${offsetX + x * scale}px`;
    const top = `${offsetY + y * scale}px`;
    if (prompt.style.left !== left) prompt.style.left = left;
    if (prompt.style.top !== top) prompt.style.top = top;
  } else {
    prompt.style.removeProperty('left');
    prompt.style.removeProperty('top');
  }
}

canvas.tabIndex = 0;
$('introOverlay').addEventListener('click', advanceOpening);
$('introReplayExit').addEventListener('click', finishOpening);
function approachInteraction(kind) {
  if (blocked()) return;
  if (near(kind)) { interact(kind); return; }
  keys.clear();
  route = findPath(state.player, WORLD[kind].approach, currentWorld());
  pendingInteraction = route.length ? kind : null;
  if (!route.length) toast('请先走近目标。');
}
$('lobbyGuide').addEventListener('click', () => approachInteraction('ai'));
$('lobbyGuide').addEventListener('pointerenter', () => { if (!blocked()) state.hovered = 'ai'; });
$('lobbyGuide').addEventListener('pointerleave', () => { state.hovered = null; });
canvas.setAttribute('aria-label', '二维像素大厅。使用WASD或方向键移动，E交互，也可点击地面、智能体与传送门。');
document.querySelectorAll('[data-gender]').forEach(button => button.addEventListener('click', () => {
  selectedGender = button.dataset.gender;
  state.player.gender = selectedGender;
  $('createError').textContent = '';
  refreshIdentity();
}));
$('nameInput').addEventListener('input', () => { $('createError').textContent = ''; $('nameInput').removeAttribute('aria-invalid'); });
$('createForm').addEventListener('submit', event => {
  event.preventDefault();
  const checked = validateProfile($('nameInput').value, selectedGender);
  if (!checked.valid) {
    $('createError').textContent = checked.error;
    const needsGender = checked.error.includes('性别');
    $('nameInput').setAttribute('aria-invalid', String(!needsGender));
    (needsGender ? document.querySelector('[data-gender]') : $('nameInput')).focus();
    return;
  }
  state.profile = { name: checked.name, gender: checked.gender };
  state.player = { ...WORLD.spawn, gender: checked.gender, direction: 'down', moving: false };
  state.companion = createCompanion(state.player, WORLD);
  state.scene = 'lobby';
  $('courseOverlay').hidden = true;
  document.body.classList.remove('course');
  $('locationLabel').textContent = '地下设施 · 接入大厅';
  const stored = writeProfile(storage, state.profile);
  closeCreation();
  showIntroduction();
  if (!stored) toast('身份已建立；当前浏览器未允许保存到本地。');
});
$('createCancel').addEventListener('click', closeCreation);
$('profileButton').addEventListener('click', () => { if (state.profile && !state.battle && !transitioning) openCreation(true); });
$('replayIntroButton').addEventListener('click', () => { if (state.profile && !state.battle && !transitioning && !openingActive) startOpening(); });
$('guideButton').addEventListener('click', () => showGuide());
$('dialogClose').addEventListener('click', () => closeDialog());
$('returnLobby').addEventListener('click', () => teleport('lobby'));
async function changeDisplayMode() {
  try {
    if (!await toggleFullscreen(document)) toast('当前浏览器未提供全屏功能，可直接使用横屏布局。');
  } catch { toast('浏览器暂未允许全屏，横屏布局仍可正常使用。'); }
  fitCanvas();
}
function changeLandscape() {
  stopMovement();
  battleUI.stopMoving();
  landscapePreferred = !landscapePreferred;
  fitCanvas();
}
$('fullscreenButton').addEventListener('click', changeDisplayMode);
$('introFullscreenButton').addEventListener('click', changeDisplayMode);
$('landscapeButton').addEventListener('click', changeLandscape);
$('introLandscapeButton').addEventListener('click', changeLandscape);

function displayModeChanged() {
  fitCanvas();
}
document.addEventListener('fullscreenchange', displayModeChanged);
document.addEventListener('webkitfullscreenchange', displayModeChanged);

canvas.addEventListener('pointermove', event => {
  if (state.battle) {
    canvas.style.cursor = state.battle.phase === 'player' && battleTargetAt(pointFromEvent(event), state.battle) ? 'pointer' : 'default';
    return;
  }
  state.hovered = blocked() ? null : targetAt(pointFromEvent(event));
  canvas.style.cursor = state.hovered ? 'pointer' : 'crosshair';
});
canvas.addEventListener('pointerleave', () => { state.hovered = null; });
canvas.addEventListener('pointerdown', event => {
  if (state.battle) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const targetId = battleTargetAt(pointFromEvent(event), state.battle);
    if (targetId) battleUI.select(targetId);
    battleUI.walkTo(pointFromEvent(event).x - (targetId ? 75 : 0));
    return;
  }
  if (blocked() || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  const point = pointFromEvent(event);
  if (point.x < 0 || point.x > WORLD.width || point.y < 0 || point.y > WORLD.height) return;
  const kind = targetAt(point);
  if (kind) { approachInteraction(kind); return; }
  keys.clear();
  route = findPath(state.player, kind ? WORLD[kind].approach : point, currentWorld());
  pendingInteraction = kind;
  if (!route.length) {
    pendingInteraction = null;
    if (kind) toast('请先走近目标。');
  }
});

const movementKeys = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (openingActive) {
    if (key === 'arrowright' && !event.repeat) { event.preventDefault(); advanceOpening(); }
    else if (key === 'escape' && state.profile) { event.preventDefault(); finishOpening(); }
    return;
  }
  if (key === 'escape') {
    if (!$('dialogOverlay').hidden) { event.preventDefault(); closeDialog(); }
    else if (!$('createOverlay').hidden && state.profile) { event.preventDefault(); closeCreation(); }
    return;
  }
  if (event.key === 'Tab') {
    const overlay = !$('createOverlay').hidden ? $('createOverlay') : !$('dialogOverlay').hidden ? $('dialogOverlay') : null;
    if (overlay) {
      const nodes = [...overlay.querySelectorAll('button:not([disabled]),input')].filter(el => !el.hidden && el.getClientRects().length);
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }
  if (blocked()) return;
  if (movementKeys.has(key)) { event.preventDefault(); keys.add(key); }
  else if (key === 'e' && !event.repeat) {
    event.preventDefault(); updateNearest();
    if (state.nearest) interact(state.nearest);
    else if (state.scene === 'lobby') toast('靠近智能体或传送门后，再按 E 交互。');
  }
});
document.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
function moveJoystick(event) {
  const box = gameRect($('touchJoystick'));
  const point = gamePoint(event);
  const vector = joystickVector(point.x - box.left - box.width / 2, point.y - box.top - box.height / 2, Math.max(12, (box.width - 44) / 2));
  touchVector.x = vector.x;
  touchVector.y = vector.y;
  $('joystickThumb').style.setProperty('--stick-x', `${vector.offsetX}px`);
  $('joystickThumb').style.setProperty('--stick-y', `${vector.offsetY}px`);
}
$('touchJoystick').addEventListener('pointerdown', event => {
  if (blocked() || joystickPointerId !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  joystickPointerId = event.pointerId;
  $('touchJoystick').setPointerCapture(event.pointerId);
  $('touchJoystick').classList.add('pressed');
  route = [];
  pendingInteraction = null;
  keys.clear();
  moveJoystick(event);
});
$('touchJoystick').addEventListener('pointermove', event => {
  if (event.pointerId !== joystickPointerId) return;
  event.preventDefault();
  moveJoystick(event);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  $('touchJoystick').addEventListener(type, event => { if (event.pointerId === joystickPointerId) resetJoystick(); });
}
$('touchInteract').addEventListener('click', () => {
  if (blocked()) return;
  updateNearest();
  if (state.nearest) interact(state.nearest);
});
window.addEventListener('blur', stopMovement);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMovement(); });
window.addEventListener('resize', fitCanvas);
window.visualViewport?.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', () => {
  stopMovement(); battleUI.stopMoving(); requestAnimationFrame(fitCanvas);
});
new ResizeObserver(fitCanvas).observe(stage);

function frame(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;
  if (openingActive) { requestAnimationFrame(frame); return; }
  if (state.battle) {
    battleUI.tick(dt);
    if (state.battle) {
      state.player.x = state.battle.hero.x - state.battle.cameraX;
      state.player.y = state.battle.hero.y;
      state.player.direction = state.battle.hero.direction;
      state.player.moving = state.battle.hero.moving;
      if (state.player.moving) walkPhase += dt * 8;
    }
  } else stepMovement(dt);
  state.companion = updateCompanion(state.companion, state.player, dt, currentWorld());
  if (!blocked()) updateNearest();
  state.player.walkPhase = state.player.moving ? walkPhase : 0;
  const clock = reducedMotion.matches ? 0 : time / 1000;
  if (state.battle) drawBattleScene(ctx, state, state.battle, clock, battleUI.effect);
  else if (state.scene === 'course') drawCourse(ctx, state, clock);
  else drawLobby(ctx, state, clock);
  refreshContext();
  requestAnimationFrame(frame);
}

refreshIdentity();
if (saved && !openingRequested) {
  $('introOverlay').hidden = true;
  document.body.classList.remove('opening');
  closeCreation();
} else startOpening();
fitCanvas();
requestAnimationFrame(frame);
