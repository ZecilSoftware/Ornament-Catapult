import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { createRoundPhysics } from './physics.js';
import { createScene } from './scene.js';

export function createRuntime({ viewport, onRoundState }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true });
  if (!context) return null;

  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  viewport.append(canvas);

  const { scene, camera, projectile } = createScene();
  const impactHandlers = new Set();
  let round;
  let state;
  let shotTime;
  let previousFrame;
  let frameId;
  let disposed = false;

  function resize() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (width === 0 || height === 0) return;

    camera.aspect = width / height;
    const distanceScale = Math.max(1, 1.1 / camera.aspect);
    camera.position.set(8 * distanceScale, 1.7 + 4.4 * distanceScale,
      -1.5 + 12.7 * distanceScale);
    camera.lookAt(0, 1.7, -1.5);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function setState(nextState) {
    state = nextState;
    onRoundState(nextState);
  }

  function syncProjectile() {
    projectile.position.copy(round.projectile.position);
    projectile.quaternion.copy(round.projectile.quaternion);
  }

  function reset() {
    round = createRoundPhysics();
    shotTime = 0;
    syncProjectile();
    setState('ready');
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
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(frame);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  reset();
  frameId = requestAnimationFrame(frame);

  return {
    launch({ velocity: { x, y, z } }) {
      if (state !== 'ready' || ![x, y, z].every(Number.isFinite) || (x === 0 && y === 0 && z === 0)) {
        return false;
      }

      round.launch({ x, y, z });
      setState('in-flight');
      return true;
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
      impactHandlers.clear();
      round = undefined;
      scene.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        object.material.dispose();
      });
      renderer.dispose();
      canvas.remove();
    },
  };
}
