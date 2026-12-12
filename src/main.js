import { createRuntime, missPenaltyPoints } from './runtime.js';
import { bindAppInstallation } from './install-app.js';
import './style.css';
import './title-screen.css';

const titleScreen = document.querySelector('#title-screen');
const playButton = document.querySelector('#play');
const viewport = document.querySelector('#viewport');
const status = document.querySelector('#round-status');
const error = document.querySelector('#playfield-error');
const score = document.querySelector('#chaos-score-value');
const missPenalty = document.querySelector('#miss-penalty');
const launchButton = document.querySelector('#launch');
const goldShotButton = document.querySelector('#gold-shot');
const menuButton = document.querySelector('#game-menu-toggle');
const menuPanel = document.querySelector('#game-menu-panel');
const gameMenu = menuButton.parentElement;
const resetButton = document.querySelector('#reset');
const effectsButton = document.querySelector('#effects');
const soundButton = document.querySelector('#sound');
const roundLabels = {
  ready: 'Ready. Hold the ornament to charge, drag to aim, and release to fire.',
  'in-flight': 'In flight',
  hit: 'Tree hit',
  'present-hit': 'Present hit',
  'side-hit': 'Side tree hit',
  'santa-hit': 'Santa hit',
  missed: `Missed. Lost ${missPenaltyPoints.toLocaleString()} points.`,
};
let missPenaltyTimer;
let runtime;
const bindings = new AbortController();
const options = { signal: bindings.signal };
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

function bindGameControls() {
  menuButton.disabled = false;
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
    if (runtime.launchPreset()) {
      if (launchHadFocus) menuButton.focus();
      dismissMenu();
    }
  };

  effectsButton.hidden = !runtime.supportsEnhancedEffects;
  const updateEffectsButton = () => {
    effectsButton.setAttribute('aria-pressed', String(runtime.enhancedEffects));
  };
  updateEffectsButton();
  effectsButton.addEventListener('click', () => {
    runtime.setEnhancedEffects(!runtime.enhancedEffects);
    updateEffectsButton();
  }, options);
  soundButton.hidden = !runtime.supportsSound;
  const updateSoundButton = () => {
    soundButton.setAttribute('aria-pressed', String(runtime.soundEnabled));
  };
  updateSoundButton();
  soundButton.addEventListener('click', (event) => {
    runtime.setSoundEnabled(!runtime.soundEnabled);
    runtime.unlockSound(event);
    updateSoundButton();
  }, options);
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') runtime.unlockSound(event);
  }, { ...options, capture: true });
  window.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') runtime.unlockSound(event);
  }, { ...options, capture: true });
  window.addEventListener('keydown', runtime.unlockSound, { ...options, capture: true });
  launchButton.addEventListener('click', launch, options);
  goldShotButton.setAttribute('aria-pressed', String(runtime.heavyShot));
  goldShotButton.addEventListener('click', () => {
    if (runtime.setHeavyShot(!runtime.heavyShot)) {
      goldShotButton.setAttribute('aria-pressed', String(runtime.heavyShot));
    }
  }, options);
  resetButton.addEventListener('click', () => {
    runtime.reset();
    dismissMenu();
  }, options);
}

function startGame() {
  titleScreen.hidden = true;
  viewport.hidden = false;
  runtime = createRuntime({
    viewport,
    scoreTarget: score,
    scoreNotice: missPenalty,
    onRoundState(state) {
      status.textContent = roundLabels[state];
      launchButton.disabled = state === 'in-flight';
      goldShotButton.disabled = state === 'in-flight';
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
    bindGameControls();
    viewport.focus();
    return;
  }

  status.textContent = '';
  error.hidden = false;
  error.textContent = 'This browser could not start the playfield. WebGL 2 is required.';
  error.tabIndex = -1;
  error.focus();
}

playButton.addEventListener('click', startGame, { ...options, once: true });
playButton.disabled = false;

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    bindings.abort();
    hideMissPenalty();
    runtime?.dispose();
    viewport.hidden = true;
    titleScreen.hidden = false;
    playButton.disabled = true;
    error.hidden = true;
    menuPanel.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.disabled = true;
  });
}
