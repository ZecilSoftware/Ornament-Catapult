import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { bindAim } from './aim.js';
import { launchOrigin, shotElevation } from './layout.js';
import { createRoundPhysics } from './physics.js';
import { createScene } from './scene.js';

export function createRuntime({ viewport, onRoundState, getElevation = () => shotElevation.default }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true });
  if (!context) return null;

  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  viewport.append(canvas);

  const playfield = createScene();
  const { scene, camera, projectile, loadOrnament, moveBands } = playfield;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const impactHandlers = new Set();
  let round;
  let state;
  let shotTime;
  let previousFrame;
  let frameId;
  let disposed = false;

  const aim = bindAim({
    canvas,
    camera,
    getElevation,
    isReady: () => state === 'ready',
    setAimPosition(position) {
      projectile.position.copy(position);
      moveBands(position);
    },
    launch,
  });

  function resize() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (width === 0 || height === 0) {
      aim.clear();
      return;
    }

    playfield.resize(width / height);
    camera.updateMatrixWorld();
    renderer.setSize(width, height, false);
    aim.resize(width, height);
  }

  function setState(nextState) {
    state = nextState;
    aim.setReady(state === 'ready');
    onRoundState(nextState);
  }

  function syncProjectile() {
    projectile.position.copy(round.projectile.position);
    projectile.quaternion.copy(round.projectile.quaternion);
  }

  function reset() {
    if (disposed) return;
    aim.clear();
    round = createRoundPhysics();
    shotTime = 0;
    loadOrnament();
    syncProjectile();
    setState('ready');
  }

  function launch({ velocity, position = launchOrigin }) {
    const { x, y, z } = velocity;
    if (disposed || state !== 'ready' || ![x, y, z].every(Number.isFinite) ||
        (x === 0 && y === 0 && z === 0)) return false;

    aim.clear();
    round.launch(velocity, position);
    syncProjectile();
    setState('in-flight');
    return true;
  }

  function frame(now) {
    const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, 0.08);
    previousFrame = now;
    if (elapsed > 0 && (state === 'in-flight' || state === 'hit')) {
      const impact = round.step(elapsed);
      shotTime += elapsed;
      syncProjectile();

      if (impact) {
        setState('hit');
        for (const handler of impactHandlers) handler(impact);
      } else if (state === 'in-flight' && (shotTime > 4 || projectile.position.lengthSq() > 25 ** 2)) {
        setState('missed');
      }
    }

    if (disposed) return;
    if (elapsed > 0 && !reduceMotion.matches) playfield.updateSnow(elapsed);
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(frame);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  reset();
  frameId = requestAnimationFrame(frame);

  return {
    launch({ velocity }) {
      return launch({ velocity });
    },
    onImpact(handler) {
      impactHandlers.add(handler);
      return () => impactHandlers.delete(handler);
    },
    reset,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      aim.dispose();
      impactHandlers.clear();
      round = undefined;
      playfield.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
