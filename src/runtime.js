import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { bindAim } from './aim.js';
import { createAimSight } from './aim-sight.js';
import { launchOrigin, treeZ } from './layout.js';
import { createRoundPhysics } from './physics.js';
import { createScene } from './scene.js';

const launchVelocityMultiplier = 1.5;

function scaleLaunchVelocity({ x, y, z }) {
  return {
    x: x * launchVelocityMultiplier,
    y: y * launchVelocityMultiplier,
    z: z * launchVelocityMultiplier,
  };
}

export function createRuntime({ viewport, onRoundState, onScoreChange = () => {} }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true });
  if (!context) return null;

  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  viewport.append(canvas);

  const playfield = createScene();
  const { scene, camera, tree, branches, decorations, gifts, projectile, loadOrnament, moveBands } = playfield;
  const { impactEffects } = playfield;
  const aimSight = createAimSight(scene);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const impactHandlers = new Set();
  const scoredPairs = new Set();
  let round;
  let state;
  let score;
  let shotTime;
  let reactionTime;
  let previousFrame;
  let frameId;
  let disposed = false;

  const aim = bindAim({
    canvas,
    camera,
    isReady: () => state === 'ready',
    setAimPosition(position) {
      projectile.position.copy(position);
      moveBands(position);
    },
    setAimSight(position, velocity) {
      if (position) aimSight.show(round, position, scaleLaunchVelocity(velocity));
      else aimSight.clear();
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

  function syncProps() {
    branches.forEach((model, index) => {
      const body = round.branches[index];
      model.position.set(body.position.x, body.position.y, body.position.z - treeZ);
      model.quaternion.copy(body.quaternion);
    });
    decorations.forEach(({ ornament, hanger }, index) => {
      const physics = round.ornaments[index];
      const { position, quaternion } = physics.body;
      ornament.position.set(position.x, position.y, position.z - treeZ);
      ornament.quaternion.copy(quaternion);
      hanger.visible = Boolean(physics.hanger);
    });
    gifts.forEach((model, index) => {
      model.position.copy(round.gifts[index].position);
      model.quaternion.copy(round.gifts[index].quaternion);
    });
  }

  function attachProjectile({ branchIndex }) {
    const part = branchIndex === null ? tree : branches[branchIndex];
    part.add(projectile);
    projectile.position.copy(round.attachment.position);
    projectile.quaternion.copy(round.attachment.quaternion);
  }

  function dispatchImpacts(activeRound, impacts) {
    for (const impact of impacts) {
      if (round !== activeRound) return;
      impactEffects.emit(impact, reduceMotion.matches);
      for (const handler of impactHandlers) {
        if (round !== activeRound) return;
        handler(impact);
      }
    }
  }

  function setScore(nextScore) {
    if (score === nextScore) return;
    score = nextScore;
    onScoreChange(score);
  }

  function scoreReaction(secondaryImpacts) {
    for (const { source, sourceIndex, target, targetIndex } of secondaryImpacts) {
      // Either body can report the same collision. Score the pair once per round.
      const pair = [`${source}:${sourceIndex}`, `${target}:${targetIndex}`].sort().join('|');
      scoredPairs.add(pair);
    }
    const detached = round.ornaments.filter(({ hanger }) => !hanger).length;
    setScore(10 + 5 * detached + scoredPairs.size);
  }

  function reset() {
    if (disposed) return;
    aim.clear();
    impactEffects.clear();
    scene.add(projectile);
    round = createRoundPhysics();
    scoredPairs.clear();
    shotTime = 0;
    reactionTime = 0;
    syncProps();
    loadOrnament();
    syncProjectile();
    setScore(0);
    setState('ready');
  }

  function launch({ velocity, position = launchOrigin }) {
    const { x, y, z } = velocity;
    if (disposed || state !== 'ready' || ![x, y, z].every(Number.isFinite) ||
        (x === 0 && y === 0 && z === 0)) return false;

    const scaledVelocity = scaleLaunchVelocity(velocity);
    if (!Object.values(scaledVelocity).every(Number.isFinite)) return false;

    aim.clear();
    round.launch(scaledVelocity, position);
    syncProjectile();
    setState('in-flight');
    return true;
  }

  function frame(now) {
    const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, 0.08);
    previousFrame = now;
    impactEffects.update(elapsed, reduceMotion.matches);
    if (elapsed > 0 && (state === 'in-flight' || (state === 'hit' && reactionTime < 5))) {
      const activeRound = round;
      const impact = round.step(elapsed);
      const secondaryImpacts = round.drainSecondaryImpacts();
      syncProps();

      if (state === 'in-flight') {
        shotTime += elapsed;
        if (impact) {
          attachProjectile(impact);
          setState('hit');
        } else {
          syncProjectile();
          if (shotTime > 4 || projectile.position.lengthSq() > 25 ** 2) setState('missed');
        }
      } else {
        reactionTime += elapsed;
      }

      if (round === activeRound && state === 'hit') scoreReaction(secondaryImpacts);
      dispatchImpacts(activeRound, impact ? [impact, ...secondaryImpacts] : secondaryImpacts);
    }

    if (disposed) return;
    if (elapsed > 0 && !reduceMotion.matches) playfield.updateSnow(elapsed);
    aimSight.setReducedMotion(reduceMotion.matches);
    renderer.render(scene, impactEffects.getCamera());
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
