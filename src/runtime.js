import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { bindAim } from './aim.js';
import { createAimSight } from './aim-sight.js';
import { launchOrigin, testVelocity, treeZ } from './layout.js';
import { createRoundPhysics } from './physics.js';
import { createScene } from './scene.js';

const launchVelocityMultiplier = 4.5;
const testLaunchSpeed = 60;
const firstTreeHitPoints = 10_000;
const detachedOrnamentPoints = 5_000;
const secondaryContactPoints = 1_000;

function scaleLaunchVelocity({ x, y, z }, multiplier = launchVelocityMultiplier) {
  return {
    x: x * multiplier,
    y: y * multiplier,
    z: z * multiplier,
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
  const { scene, camera, tree, branches, decorations, gifts, loadOrnament, moveBands } = playfield;
  const { giftEffects, impactEffects } = playfield;
  const aimSight = createAimSight(scene);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const impactHandlers = new Set();
  const landedShots = new Map();
  const activeShots = new Map();
  const scoredPairs = new Set();
  let round;
  let projectile;
  let state;
  let score;
  let reactionTime;
  let previousFrame;
  let frameId;
  let disposed = false;

  const aim = bindAim({
    canvas,
    camera,
    isReady: () => state !== 'in-flight',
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
    aim.setReady(state !== 'in-flight');
    onRoundState(nextState);
  }

  function loadNext(state) {
    projectile = loadOrnament();
    projectile.position.copy(launchOrigin);
    scene.add(projectile);
    moveBands(launchOrigin);
    setState(state);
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
    const detached = round.ornaments.filter(({ hanger }) => !hanger).length +
      [...landedShots.keys()].filter(({ attachment }) => !attachment).length;
    setScore(firstTreeHitPoints + detachedOrnamentPoints * detached
      + secondaryContactPoints * scoredPairs.size);
  }

  function reset() {
    if (disposed) return;
    aim.clear();
    impactEffects.clear();
    giftEffects.clear();
    projectile?.removeFromParent();
    for (const { model } of activeShots.values()) model.removeFromParent();
    for (const model of landedShots.values()) model.removeFromParent();
    landedShots.clear();
    activeShots.clear();
    round = createRoundPhysics();
    scoredPairs.clear();
    reactionTime = 0;
    syncProps();
    setScore(0);
    loadNext('ready');
  }

  function launch({ velocity, position = launchOrigin }, multiplier) {
    const { x, y, z } = velocity;
    if (disposed || state === 'in-flight' || ![x, y, z].every(Number.isFinite) ||
        (x === 0 && y === 0 && z === 0)) return false;

    const scaledVelocity = scaleLaunchVelocity(velocity, multiplier);
    if (!Object.values(scaledVelocity).every(Number.isFinite)) return false;

    aim.clear();
    const shot = round.launch(scaledVelocity, position);
    projectile.position.copy(shot.body.position);
    activeShots.set(shot, { model: projectile, age: 0 });
    setState('in-flight');
    return true;
  }

  function frame(now) {
    const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, 0.08);
    previousFrame = now;
    impactEffects.update(elapsed, reduceMotion.matches);
    giftEffects.update(elapsed);
    if (elapsed > 0 && (activeShots.size > 0 || reactionTime > 0)) {
      const activeRound = round;
      reactionTime -= elapsed;
      round.step(elapsed);
      syncProps();

      const impacts = [];
      let result;
      for (const [shot, flight] of activeShots) {
        const { model } = flight;
        if (shot.impact) {
          if (shot.attachment) {
            const part = branches[shot.impact.branchIndex] ?? tree;
            part.add(model);
            model.position.copy(shot.attachment.position);
            model.quaternion.copy(shot.attachment.quaternion);
          }
          activeShots.delete(shot);
          landedShots.set(shot, model);
          impacts.push(shot.impact);
          reactionTime = 5;
          if (model === projectile) result = shot.grounded ? 'missed' : 'hit';
        } else {
          model.position.copy(shot.body.position);
          model.quaternion.copy(shot.body.quaternion);
          flight.age += elapsed;
          const expired = flight.age > 4 || model.position.lengthSq() > 25 ** 2;
          if (expired) {
            round.removeShot(shot);
            activeShots.delete(shot);
            model.removeFromParent();
          }
          if (model === projectile && (shot.grounded || expired)) result = 'missed';
        }
      }

      for (const [shot, model] of landedShots) {
        if (shot.attachment) continue;
        if (model.parent !== scene) scene.add(model);
        model.position.copy(shot.body.position);
        model.quaternion.copy(shot.body.quaternion);
      }

      const secondaryImpacts = round.drainSecondaryImpacts();
      for (const burst of round.drainGiftBursts()) {
        giftEffects.burst(burst);
        impacts.push(burst.impact);
      }
      if (result) {
        projectile.name = 'fired-projectile';
        loadNext(result);
      }
      if (round === activeRound && activeRound.hasTreeHit) scoreReaction(secondaryImpacts);
      impacts.push(...secondaryImpacts);
      dispatchImpacts(activeRound, impacts);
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
    launchPreset() {
      const { x, y, z } = testVelocity;
      return launch({ velocity: testVelocity }, testLaunchSpeed / Math.hypot(x, y, z));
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
      landedShots.clear();
      activeShots.clear();
      round = undefined;
      playfield.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
