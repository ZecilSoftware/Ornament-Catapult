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
  const { scene, camera, tree, branches, projectile, loadOrnament, moveBands } = playfield;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const impactHandlers = new Set();
  let round;
  let state;
  let shotTime;
  let treeReaction;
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

  function attachProjectile({ branchIndex, point, speed }) {
    const part = branchIndex === null ? tree : branches[branchIndex];
    part.attach(projectile);
    const direction = Math.atan2(point.x - tree.position.x, point.z - tree.position.z);
    const strength = Math.min(0.09 + speed * 0.01, 0.25);
    treeReaction = {
      part,
      elapsed: 0,
      tiltX: -Math.cos(direction) * strength,
      tiltZ: Math.sin(direction) * strength,
    };
  }

  function updateTreeReaction(elapsed) {
    treeReaction.elapsed += elapsed;
    const { part, elapsed: time, tiltX, tiltZ } = treeReaction;
    if (time >= 1.25) {
      part.rotation.set(0, 0, 0);
      treeReaction = undefined;
      return;
    }

    const sway = Math.sin(time * 19) * Math.exp(-time * 4.5);
    part.rotation.set(tiltX * sway, 0, tiltZ * sway);
  }

  function reset() {
    if (disposed) return;
    aim.clear();
    scene.add(projectile);
    if (treeReaction) treeReaction.part.rotation.set(0, 0, 0);
    treeReaction = undefined;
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
    if (elapsed > 0 && treeReaction) updateTreeReaction(elapsed);
    if (elapsed > 0 && state === 'in-flight') {
      const impact = round.step(elapsed);
      shotTime += elapsed;
      syncProjectile();

      if (impact) {
        attachProjectile(impact);
        setState('hit');
        for (const handler of impactHandlers) handler(impact);
      } else if (shotTime > 4 || projectile.position.lengthSq() > 25 ** 2) {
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
      treeReaction = undefined;
      round = undefined;
      playfield.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
