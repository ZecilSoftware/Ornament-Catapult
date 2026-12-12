import { createRuntime, missPenaltyPoints } from './runtime.js';
import { bindAppInstallation } from './install-app.js';
import { bindFileSelect } from './file-select.js';
import { createSoundEffects } from './sound-effects.js';
import './style.css';
import './title-screen.css';
import './file-select.css';

const titleScreen = document.querySelector('#title-screen');
const playButton = document.querySelector('#play');
const viewport = document.querySelector('#viewport');
const status = document.querySelector('#round-status');
const ammoNotice = document.querySelector('#ammo-callout');
const [ammoTitle, ammoDetail] = ammoNotice.children;
const error = document.querySelector('#playfield-error');
const score = document.querySelector('#chaos-score-value');
const missPenalty = document.querySelector('#miss-penalty');
const launchButton = document.querySelector('#launch');
const menuButton = document.querySelector('#game-menu-toggle');
const menuPanel = document.querySelector('#game-menu-panel');
const gameMenu = menuButton.parentElement;
const resetButton = document.querySelector('#reset');
const filesButton = document.querySelector('#files');
const effectsButton = document.querySelector('#effects');
const tuneButton = document.querySelector('#tune-performance');
const performanceStatus = document.querySelector('#performance-status');
const soundButton = document.querySelector('#sound');
const musicButtons = [document.querySelector('#title-music'), document.querySelector('#music')];
const gameplayMusicVolume = 0.5;
const sound = createSoundEffects({ music: true });
const roundLabels = {
  ready: 'Ready. Hold the ornament to charge, drag to aim, and release to fire.',
  'in-flight': 'In flight',
  hit: 'Tree hit',
  'present-hit': 'Present hit',
  'side-hit': 'Side tree hit',
  'santa-hit': 'Santa hit',
  'reindeer-hit': 'Reindeer hit',
  'frosty-hit': 'Frosty hit',
  'frosty-hat-off': 'Frosty lost his hat',
  'frosty-frozen': 'Frosty frozen',
  'rescuer-hit': 'Rescuer hit',
  'rescuer-hat-off': 'Rescuer lost his hat',
  'rescuer-frozen': 'Rescuer frozen',
  missed: `Missed. Lost ${missPenaltyPoints.toLocaleString()} points.`,
};
let missPenaltyTimer;
const ammoCallouts = {
  super: { name: 'Super Bauble', detail: 'Heavier hit', announcement: 'Super Bauble loaded. Heavier hit.' },
  ice: { name: 'Ice Bauble', detail: 'Frozen Hit', announcement: 'Ice Bauble loaded. Frozen hit.' },
};
let runtime;
let activeSlot;
let effectsOverride;
const bindings = new AbortController();
const options = { signal: bindings.signal };
const files = bindFileSelect({ onPlay: startGame, onBack: showTitle, signal: bindings.signal });
bindAppInstallation(options, dismissMenu);

function hideMissPenalty() {
  clearTimeout(missPenaltyTimer);
  missPenalty.hidden = true;
}

missPenalty.textContent = `Miss −${missPenaltyPoints.toLocaleString()}`;

function setMenuOpen(open) {
  menuPanel.hidden = !open;
  menuButton.setAttribute('aria-expanded', String(open));
}

function dismissMenu() {
  if (menuPanel.contains(document.activeElement)) menuButton.focus();
  setMenuOpen(false);
}

function bindAudioControls() {
  const updateMusicButtons = () => {
    for (const button of musicButtons) {
      button.setAttribute('aria-pressed', String(sound.musicEnabled));
    }
  };
  updateMusicButtons();
  for (const button of musicButtons) {
    button.hidden = !sound.supported;
    button.addEventListener('click', (event) => {
      sound.setMusicEnabled(!sound.musicEnabled);
      if (sound.musicEnabled) sound.unlock(event);
      updateMusicButtons();
    }, options);
  }

  soundButton.hidden = !sound.supported;
  soundButton.setAttribute('aria-pressed', String(sound.enabled));
  soundButton.addEventListener('click', (event) => {
    sound.setEnabled(!sound.enabled);
    if (sound.enabled) sound.unlock(event);
    soundButton.setAttribute('aria-pressed', String(sound.enabled));
  }, options);

  let focused = document.hasFocus();
  const updateMusicActivity = () => sound.setMusicActive(focused && !document.hidden);
  window.addEventListener('blur', () => {
    focused = false;
    updateMusicActivity();
  }, options);
  window.addEventListener('focus', () => {
    focused = true;
    updateMusicActivity();
  }, options);
  document.addEventListener('visibilitychange', updateMusicActivity, options);
  updateMusicActivity();

  // Apply the new toggle state before attempting to unlock audio from the click.
  const unlock = (event) => {
    if (event.target instanceof Element && event.target.closest('#title-music, #music, #sound')) return;
    sound.unlock(event);
  };
  const capture = { ...options, capture: true };
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') unlock(event);
  }, capture);
  window.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') unlock(event);
  }, capture);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') unlock(event);
    else if (event.key !== 'Escape') sound.unlock(event);
  }, capture);
}

function bindGameControls() {
  menuButton.addEventListener('click', () => setMenuOpen(menuPanel.hidden), options);
  gameMenu.addEventListener('focusout', (event) => {
    if (!gameMenu.contains(event.relatedTarget)) setMenuOpen(false);
  }, options);
  document.addEventListener('pointerdown', (event) => {
    if (!menuPanel.hidden && !gameMenu.contains(event.target)) setMenuOpen(false);
  }, options);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menuPanel.hidden) {
      event.preventDefault();
      dismissMenu();
    }
  }, options);

  const launch = () => {
    const launchHadFocus = document.activeElement === launchButton;
    if (runtime?.launchPreset()) {
      if (launchHadFocus) menuButton.focus();
      dismissMenu();
    }
  };

  effectsButton.addEventListener('click', () => {
    effectsOverride = runtime.setEnhancedEffects(!runtime.enhancedEffects);
    performanceStatus.textContent = '';
  }, options);
  tuneButton.addEventListener('click', () => {
    effectsOverride = undefined;
    runtime?.tunePerformance();
    dismissMenu();
  }, options);
  launchButton.addEventListener('click', launch, options);
  resetButton.addEventListener('click', () => {
    runtime?.reset();
    dismissMenu();
  }, options);
  filesButton.addEventListener('click', showFiles, options);
  document.querySelector('#error-files').addEventListener('click', showFiles, options);
}

function showTitle() {
  files.hide();
  titleScreen.hidden = false;
  playButton.focus();
}

function showFiles() {
  runtime?.saveCheckpoint();
  runtime?.dispose();
  runtime = undefined;
  performanceStatus.textContent = '';
  hideMissPenalty();
  setMenuOpen(false);
  menuButton.disabled = true;
  viewport.hidden = true;
  error.hidden = true;
  titleScreen.hidden = true;
  sound.setMusicVolume(1);
  files.show(activeSlot);
}

function startGame(index, file, event) {
  activeSlot = index;
  sound.setMusicVolume(gameplayMusicVolume);
  sound.unlock(event);
  files.hide();
  viewport.hidden = false;
  runtime = createRuntime({
    viewport,
    scoreTarget: score,
    scoreNotice: missPenalty,
    ammoNotice,
    sound,
    disposeSound: false,
    initialEffects: effectsOverride,
    onEffectsChange(enabled) {
      effectsButton.setAttribute('aria-pressed', String(enabled));
    },
    onPerformanceStatus(message) {
      performanceStatus.textContent = message;
    },
    initialScore: file.score,
    initialCheckpoint: file.checkpoint,
    onCheckpointChange(value, checkpoint) {
      files.saveCheckpoint(index, file.id, value, checkpoint);
    },
    onRoundState(state, loadedAmmo) {
      const callout = ammoCallouts[loadedAmmo];
      ammoNotice.hidden = !callout;
      ammoNotice.dataset.ammo = loadedAmmo;
      if (callout) {
        ammoTitle.textContent = `${callout.name}!`;
        ammoDetail.textContent = callout.detail;
      }
      const announcement = callout ? ` ${callout.announcement}` : '';
      status.textContent = roundLabels[state] + announcement;
      launchButton.disabled = state === 'in-flight';
      if (state === 'ready' || state === 'missed') hideMissPenalty();
      if (state === 'missed') {
        missPenalty.hidden = false;
        missPenaltyTimer = setTimeout(hideMissPenalty, 1200);
      }
    },
    onScoreChange(value) {
      const digits = String(Math.abs(value)).padStart(6, '0');
      score.textContent = value < 0 ? `−${digits}` : digits;
    },
  });

  if (runtime) {
    effectsButton.hidden = !runtime.supportsEnhancedEffects;
    effectsButton.setAttribute('aria-pressed', String(runtime.enhancedEffects));
    menuButton.disabled = false;
    viewport.focus();
    return;
  }

  sound.setMusicVolume(1);
  ammoNotice.hidden = true;
  status.textContent = '';
  error.hidden = false;
  error.querySelector('[role="alert"]').focus();
}

bindAudioControls();
bindGameControls();
window.addEventListener('pagehide', () => runtime?.saveCheckpoint(), options);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) runtime?.saveCheckpoint();
}, options);
playButton.addEventListener('click', showFiles, options);
playButton.disabled = false;

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    runtime?.saveCheckpoint();
    bindings.abort();
    hideMissPenalty();
    runtime?.dispose();
    sound.dispose();
    files.hide();
    viewport.hidden = true;
    titleScreen.hidden = false;
    playButton.disabled = true;
    error.hidden = true;
    menuPanel.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.disabled = true;
  });
}
