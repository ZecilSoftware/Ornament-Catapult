import { createRuntime, missPenaltyPoints } from './runtime.js';
import { bindAppInstallation } from './install-app.js';
import { bindFileSelect } from './file-select.js';
import { createCampaignUI } from './campaign-ui.js';
import { campaignLevels } from './campaign-levels.js';
import { bindWorldMap } from './world-map.js';
import { createSoundEffects } from './sound-effects.js';
import musicFiles from 'virtual:music-library';
import './style.css';
import './title-screen.css';
import './file-select.css';
import './world-map.css';
import './campaign-ui.css';

const titleScreen = document.querySelector('#title-screen');
const playButton = document.querySelector('#play');
const viewport = document.querySelector('#viewport');
const status = document.querySelector('#round-status');
const ammoNotice = document.querySelector('#ammo-callout');
const [ammoTitle, ammoDetail] = ammoNotice.children;
const error = document.querySelector('#playfield-error');
const score = document.querySelector('#chaos-score-value');
const missPenalty = document.querySelector('#miss-penalty');
const menuButton = document.querySelector('#game-menu-toggle');
const menuPanel = document.querySelector('#game-menu-panel');
const gameMenu = menuButton.parentElement;
const resetButton = document.querySelector('#reset');
const exitButton = document.querySelector('#exit-to-main-menu');
const campaignUI = createCampaignUI();
const resultDialog = campaignUI.dialog;
const effectsButton = document.querySelector('#effects');
const tuneButton = document.querySelector('#tune-performance');
const performanceStatus = document.querySelector('#performance-status');
const soundButton = document.querySelector('#sound');
const musicButtons = [document.querySelector('#title-music'), document.querySelector('#music')];
const menuMusicVolume = 0.4;
const gameplayMusicVolume = 0.25;
const titleMusicPath = 'audio/music/mickeyscat-jazz-christmas-theme-background-music-no-copyright-644339.mp3';
const titleMusic = musicFiles.includes(titleMusicPath) ? musicUrl(titleMusicPath) : undefined;
const levelMusic = musicFiles.filter((file) => file !== titleMusicPath).map(musicUrl);
const sound = createSoundEffects({ music: true, titleMusic });
let lastLevelMusic;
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
let activeLevel;
let mapReturnLevelId;
let effectsOverride;
const bindings = new AbortController();
const options = { signal: bindings.signal };
const files = bindFileSelect({ onPlay: openFileMap, onBack: showTitle, signal: bindings.signal });
const worldMap = bindWorldMap({
  onPlay: (level, event) => startGame(activeSlot, files.read(activeSlot), event, level),
  onFreePlay: (event) => startGame(activeSlot, files.read(activeSlot), event),
  onFiles: showFiles,
  signal: bindings.signal,
});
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

  effectsButton.addEventListener('click', () => {
    effectsOverride = runtime.setEnhancedEffects(!runtime.enhancedEffects);
    performanceStatus.textContent = '';
  }, options);
  tuneButton.addEventListener('click', () => {
    effectsOverride = undefined;
    runtime?.tunePerformance();
    dismissMenu();
  }, options);
  resetButton.addEventListener('click', () => {
    if (!runtime || activeLevel) return;
    runtime.reset();
    dismissMenu();
  }, options);
  exitButton.addEventListener('click', () => activeLevel ? runtime?.abandonAttempt() : showFiles(), options);
  document.querySelector('#attempt-map').addEventListener('click', returnToMap, options);
  function retryLevel() {
    dismissMenu();
    if (resultDialog.open) resultDialog.close();
    runtime?.reset();
    focusPlayfield();
  }
  document.querySelector('#attempt-retry').addEventListener('click', retryLevel, options);
  document.querySelector('#attempt-restart').addEventListener('click', retryLevel, options);
  resultDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    returnToMap();
  }, options);
  document.querySelector('#error-files').addEventListener('click', showFiles, options);
}

function focusPlayfield() {
  viewport.focus({ preventScroll: true });
  window.scrollTo({ top: 0, left: 0 });
}

function showTitle() {
  files.hide();
  titleScreen.hidden = false;
  playButton.focus();
}

function musicUrl(file) {
  return new URL(import.meta.env.BASE_URL + file, document.baseURI).href;
}

function selectLevelMusic() {
  const candidates = levelMusic.length > 1
    ? levelMusic.filter((track) => track !== lastLevelMusic)
    : levelMusic;
  lastLevelMusic = candidates[Math.floor(Math.random() * candidates.length)];
  sound.setMusicTrack(lastLevelMusic);
}

function leavePlayfield() {
  resultDialog.close();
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
  sound.setMusicVolume(menuMusicVolume);
  sound.setMusicTrack(titleMusic);
}

function showFiles() {
  leavePlayfield();
  worldMap.hide();
  files.show(activeSlot);
}

function openFileMap(index, file) {
  activeSlot = index;
  activeLevel = undefined;
  files.hide();
  worldMap.show(file);
}

function returnToMap() {
  leavePlayfield();
  const file = files.read(activeSlot);
  if (file) worldMap.show(file, mapReturnLevelId);
  else showFiles();
}

function startGame(index, file, event, level) {
  if (!file) {
    showFiles();
    return;
  }
  activeLevel = level;
  worldMap.hide();
  campaignUI.showHUD(Boolean(level));
  resetButton.hidden = Boolean(level);
  exitButton.textContent = level ? 'Abandon Level' : 'Exit to main menu';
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
    level,
    initialScore: level ? 0 : file.score,
    initialCheckpoint: level ? undefined : file.checkpoint,
    onCheckpointChange: level ? undefined : (value, checkpoint) => {
      files.saveCheckpoint(index, file.id, value, checkpoint);
    },
    onAttemptChange(update) {
      campaignUI.update(level, update);
      if (!update.result) return;
      const { medal, failure } = update.result;
      if (failure) {
        ammoNotice.hidden = true;
        delete ammoNotice.dataset.ammo;
        hideMissPenalty();
        status.textContent = failure;
      }
      const saved = medal && files.saveResult(index, file.id, level.id, update.result);
      const nextLevel = medal ? campaignLevels[campaignLevels.indexOf(level) + 1] : undefined;
      mapReturnLevelId = nextLevel?.id ?? level.id;
      dismissMenu();
      campaignUI.showResult(level, update, saved, files.isSessionFile(index));
    },
    onRoundState(state, loadedAmmo) {
      const callout = ammoCallouts[loadedAmmo];
      ammoNotice.hidden = !callout;
      if (loadedAmmo) ammoNotice.dataset.ammo = loadedAmmo;
      else delete ammoNotice.dataset.ammo;
      if (callout) {
        ammoTitle.textContent = `${callout.name}!`;
        ammoDetail.textContent = callout.detail;
      }
      const announcement = callout ? ` ${callout.announcement}` : '';
      const challenge = level && state === 'ready'
        ? ` ${level.goals.join(' ')} The medal timer starts when you grab the ornament or use an aim key. Use the arrow keys to aim, plus or minus to adjust draw, and Enter to fire.` : '';
      status.textContent = roundLabels[state] + announcement + challenge;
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
    if (level) selectLevelMusic();
    effectsButton.hidden = !runtime.supportsEnhancedEffects;
    effectsButton.setAttribute('aria-pressed', String(runtime.enhancedEffects));
    menuButton.disabled = false;
    focusPlayfield();
    return;
  }

  sound.setMusicVolume(menuMusicVolume);
  campaignUI.showHUD(false);
  ammoNotice.hidden = true;
  status.textContent = '';
  error.hidden = false;
  error.querySelector('[role="alert"]').focus();
}

sound.setMusicVolume(menuMusicVolume);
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
    worldMap.hide();
    resultDialog.close();
    viewport.hidden = true;
    titleScreen.hidden = false;
    playButton.disabled = true;
    error.hidden = true;
    menuPanel.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.disabled = true;
  });
}
