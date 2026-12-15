import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { bindAim } from './aim.js';
import { createAimSight } from './aim-sight.js';
import { createBloom } from './bloom.js';
import { createCampaignMarkers } from './campaign-markers.js';
import { createCampaignObjectives } from './campaign-objectives.js';
import { createAttempt, ticksPerSecond } from './campaign-progress.js';
import { applyPose } from './checkpoint-pose.js';
import { createFrostyCrossing } from './frosty-crossing.js';
import { launchOrigin, presents, testVelocity, treeZ } from './layout.js';
import { createRoundPhysics, fixedStep } from './physics.js';
import { createFrameSampler, performanceTiers, readPerformanceTier, savePerformanceTier } from './performance.js';
import { createReindeerCrossing } from './reindeer-crossing.js';
import { validateRoundCheckpoint } from './round-checkpoint.js';
import { createSantaVisit } from './santa-visit.js';
import { createScene } from './scene.js';
import { createScoreFlights } from './score-flights.js';
import { createSoundEffects } from './sound-effects.js';

const launchVelocityMultiplier = 4.5;
const testLaunchSpeed = 60;
const superBaubleCutoff = 0.1;
const iceBaubleCutoff = 0.2;
const firstTreeHitPoints = 10_000;
const sideTreeHitPoints = firstTreeHitPoints / 2;
const ricochetMultiplier = 10;
const detachedOrnamentPoints = 5_000;
const secondaryContactPoints = 1_000;
const comboBonusPoints = 5_000;
const comboWindowTicks = 3 / fixedStep;
const santaHitPoints = 15_000;
const reactionDuration = 5;
const arenaHalfWidth = 25;
const arenaHalfDepth = 27;
const arenaHeight = 25;
const celebrationWindow = 0.35;
const celebrationDetachments = 3;

export const missPenaltyPoints = 1_000;

function scaleLaunchVelocity({ x, y, z }, multiplier = launchVelocityMultiplier) {
  return {
    x: x * multiplier,
    y: y * multiplier,
    z: z * multiplier,
  };
}

export function createRuntime({
  viewport, onRoundState, scoreTarget, scoreNotice, ammoNotice, onScoreChange = () => {}, sound = createSoundEffects(),
  initialScore = 0, initialCheckpoint, onCheckpointChange, disposeSound = true, ammoRandom = Math.random,
  level, onAttemptChange = () => {},
  initialEffects, onEffectsChange = () => {}, onPerformanceStatus = () => {},
}) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true });
  if (!context) return null;

  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  viewport.append(canvas);

  const playfield = createScene();
  const { scene, camera, tree, branches, sideTreeModels, decorations, gifts, loadOrnament, moveBands } = playfield;
  const { extraDecorations, extraGifts, giftEffects, impactEffects, santa, reindeer, frosty } = playfield;
  const supportsEnhancedEffects = renderer.extensions.has('EXT_color_buffer_float');
  const aimSight = createAimSight(scene);
  const setup = level?.setup ?? {};
  const ammoPattern = setup.ammo ?? ['standard'];
  const markers = setup.parking || setup.reindeer?.marked || setup.santa || setup.markedTrees || level?.aimRoute
    ? createCampaignMarkers(scene, setup) : undefined;
  const markedToys = new Map();
  let objectives;
  let campaignRandom;
  let nextAmmo = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktopPointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarsePointer = window.matchMedia('(any-pointer: coarse)');
  const impactHandlers = new Set();
  const landedShots = new Map();
  const landedToys = new Map();
  const activeShots = new Map();
  const scoredPairs = new Set();
  const comboTimes = new Map();
  let round;
  let projectile;
  let ammo = 'standard';
  let visit;
  let crossing;
  let frostyCrossing;
  let state;
  let score;
  let checkpointScore;
  let scoreNeedsSaving = false;
  let roundNeedsSaving = false;
  let lastSavedTick = 0;
  let reactionTime;
  let detachedCount;
  let pendingCelebration;
  let bloom;
  let ambientOcclusion = false;
  const frameSampler = createFrameSampler();
  const savedTier = readPerformanceTier();
  let performanceTier = savedTier ?? 0;
  let calibrating = savedTier === undefined;
  let effectsOverride = initialEffects;
  let playfieldWidth;
  let playfieldHeight;
  let previousFrame;
  let frameId;
  let disposed = false;
  let attempt;
  let attemptStarted = false;
  let attemptAccumulator = 0;

  const campaignLayout = level ? viewport.parentElement : null;
  const aim = bindAim({
    canvas,
    camera,
    isReady: () => state !== 'in-flight' && !attempt?.finished,
    keyboardTarget: level ? viewport : undefined,
    pointerTicksPerSecond: level ? ticksPerSecond : undefined,
    onAimStart: startAttempt,
    setAimPosition(position) {
      projectile.position.copy(position);
      moveBands(position);
    },
    setAimSight(origin, heading, position, velocity) {
      if (!origin) {
        aimSight.clear();
        return;
      }
      aimSight.showHeading(origin, heading);
      if (position) aimSight.showArc(round, position, scaleLaunchVelocity(velocity));
      else aimSight.clearArc();
    },
    launch,
  });
  const scoreFlights = scoreTarget && createScoreFlights(viewport, scoreTarget, {
    scoreNotice, ammoNotice, drawReadout: aim.drawReadout,
  });

  function resize() {
    const resized = playfieldWidth !== viewport.clientWidth || playfieldHeight !== viewport.clientHeight;
    const width = playfieldWidth = viewport.clientWidth;
    const height = playfieldHeight = viewport.clientHeight;
    if (resized) frameSampler.reset();
    if (width === 0 || height === 0) {
      aim.clear();
      return;
    }

    const aspectChanged = camera.aspect !== width / height;
    playfield.resize(width / height);
    camera.updateMatrixWorld();
    if (aspectChanged) {
      crossing?.resize();
      frostyCrossing?.resize();
    }
    renderer.setSize(width, height, false);
    bloom?.resize(width, height);
    const grabLeft = aim.resize(width, height);
    campaignLayout?.style.setProperty('--ornament-grab-left', `${viewport.clientLeft + grabLeft}px`);
  }

  function renderQuality(tier) {
    const { effects, occlusion, maxPixelRatio } = performanceTiers[tier];
    const enhanced = supportsEnhancedEffects && (effectsOverride ?? effects);
    return {
      enhanced,
      occlusion: enhanced && occlusion && playfieldWidth >= 900 && desktopPointer.matches &&
        !coarsePointer.matches && !reduceMotion.matches,
      pixelRatio: Math.min(window.devicePixelRatio, maxPixelRatio),
    };
  }

  function applyRenderQuality() {
    const { enhanced, occlusion, pixelRatio } = renderQuality(performanceTier);
    const effectsChanged = enhanced !== Boolean(bloom);
    const rebuild = effectsChanged || occlusion !== ambientOcclusion;
    const ratioChanged = pixelRatio !== renderer.getPixelRatio();
    if (!rebuild && !ratioChanged) return;

    frameSampler.reset();
    if (rebuild) {
      bloom?.dispose();
      bloom = undefined;
      ambientOcclusion = occlusion;
    }
    if (ratioChanged) renderer.setPixelRatio(pixelRatio);
    if (rebuild && enhanced) bloom = createBloom(renderer, scene, camera, occlusion);
    if (playfieldWidth && playfieldHeight) bloom?.resize(playfieldWidth, playfieldHeight);
    if (effectsChanged) {
      playfield.setComposerLighting(enhanced);
      if (!enhanced) {
        playfield.setParticleSoftening(false);
        pendingCelebration = undefined;
      }
      onEffectsChange(enhanced);
    }
  }

  function updatePerformance(now) {
    if (effectsOverride !== undefined || document.hidden || !playfieldWidth || !playfieldHeight) return;
    const belowTarget = frameSampler.sample(now);
    if (belowTarget === undefined) return;

    if (belowTarget) {
      const current = renderQuality(performanceTier);
      const nextTier = performanceTiers.findIndex((_, tier) => {
        if (tier <= performanceTier) return false;
        const next = renderQuality(tier);
        return next.enhanced !== current.enhanced || next.occlusion !== current.occlusion ||
          next.pixelRatio !== current.pixelRatio;
      });
      if (nextTier !== -1) {
        performanceTier = nextTier;
        calibrating = true;
        applyRenderQuality();
        return;
      }
    }
    if (calibrating) {
      calibrating = false;
      savePerformanceTier(performanceTier);
      onPerformanceStatus(belowTarget ? 'Lowest graphics setting applied.' : 'Performance tuned.');
    }
  }

  function setEnhancedEffects(enabled) {
    if (disposed) return false;
    effectsOverride = enabled && supportsEnhancedEffects;
    applyRenderQuality();
    return Boolean(bloom);
  }

  function tunePerformance() {
    if (disposed) return;
    effectsOverride = undefined;
    performanceTier = 0;
    calibrating = true;
    frameSampler.reset();
    applyRenderQuality();
    onPerformanceStatus('Tuning graphics performance.');
  }

  function setState(nextState) {
    state = nextState;
    aim.setReady(state !== 'in-flight');
    onRoundState(nextState, nextState !== 'in-flight' && projectile ? ammo : undefined);
  }

  function loadNext(nextState, saved) {
    const roll = level || nextState === 'ready' ? 1 : ammoRandom();
    ammo = saved?.[0] ?? (level && nextState !== 'ready'
      ? ammoPattern[nextAmmo++ % ammoPattern.length]
      : roll < superBaubleCutoff ? 'super' : roll < iceBaubleCutoff ? 'ice' : 'standard');
    projectile = loadOrnament(ammo === 'super', ammo === 'ice', saved?.[1]);
    projectile.position.copy(launchOrigin);
    scene.add(projectile);
    moveBands(launchOrigin);
    setState(nextState);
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
    for (const [body, toy] of landedToys) {
      toy.position.copy(body.position);
      toy.quaternion.copy(body.quaternion);
    }
  }

  function syncSanta() {
    santa.root.visible = Boolean(round.santa.world);
    if (santa.root.visible) {
      santa.root.position.copy(round.santa.position);
      santa.root.quaternion.copy(round.santa.quaternion);
      santa.animate(visit, reduceMotion.matches);
    }
    extraGifts.forEach((model, index) => {
      const body = round.extraGifts[index];
      model.visible = Boolean(body.world) || visit.deliveries.has(index);
      model.position.copy(body.position);
      model.quaternion.copy(body.quaternion);
    });
    extraDecorations.forEach(({ ornament, hanger, twig }, index) => {
      const physics = round.santaOrnaments[index];
      const attachedToWorld = Boolean(physics.body.world);
      ornament.visible = attachedToWorld || visit.baublesInFlight.has(index);
      twig.visible = attachedToWorld;
      hanger.visible = attachedToWorld && Boolean(physics.hanger);
      const { position, quaternion } = physics.body;
      ornament.position.set(position.x, position.y, position.z - treeZ);
      ornament.quaternion.copy(quaternion);
    });
  }

  function landToy(index, toy) {
    const body = round.addLandedToy(index, toy.position, toy.quaternion, toy.userData.halfExtents, setup.parking?.gifts.includes(index));
    landedToys.set(body, toy);
    if (setup.parking?.gifts.includes(index)) markedToys.set(index, body);
  }

  function dispatchImpacts(activeRound, impacts, comboImpacts) {
    for (const impact of impacts) {
      if (round !== activeRound) return;
      sound.impact(impact);
      impactEffects.emit(impact, reduceMotion.matches, comboImpacts?.has(impact));
      if (impact.superBauble) impactEffects.flourishSuperBauble(impact.point, reduceMotion.matches);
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

  function addAwards(awards) {
    let points = 0;
    for (const award of awards) {
      points += award.points;
      attempt?.addPoints(award.category ?? 'other', award.points);
    }
    setCheckpointScore(checkpointScore + points);
    if (scoreFlights) scoreFlights.add(awards);
    else setScore(score + points);
  }

  function setCheckpointScore(value) {
    if (value === checkpointScore) return;
    checkpointScore = value;
    scoreNeedsSaving = true;
  }

  function saveCheckpoint() {
    if (!onCheckpointChange || disposed || (!roundNeedsSaving && !scoreNeedsSaving)) return;
    const shots = [];
    for (const [shot, model] of landedShots) {
      const record = round.captureShot(shot);
      if (record) shots.push([model.userData.ammo, model.userData.variant, record]);
    }
    const toys = Array.from(landedToys, ([body, model]) => [
      model.userData.slot, model.userData.variant, round.captureToy(body),
    ]);
    onCheckpointChange(checkpointScore, {
      version: 1,
      physics: round.captureCheckpoint(),
      shots, toys,
      pendingToys: giftEffects.capturePendingToys(),
      santa: visit.captureCheckpoint(),
      bells: crossing.captureCheckpoint(),
      frosty: frostyCrossing.captureCheckpoint(),
      loaded: state === 'in-flight' || !projectile ? null : [ammo, projectile.userData.variant],
      pairs: [...scoredPairs],
      combos: Array.from(comboTimes, ([id, times]) => [
        id, ...['detachment', 'contact', 'travel'].map((kind) => Number.isFinite(times[kind]) ? times[kind] : null),
      ]),
      reaction: Math.max(0, Math.ceil(reactionTime * 60)),
    });
    lastSavedTick = round.tick;
    roundNeedsSaving = false;
    scoreNeedsSaving = false;
  }

  function scoreReactionTick(tick, { detachments, secondaryImpacts, movedProps }, awards, comboImpacts) {
    for (const [id, { detachment, contact, travel }] of comboTimes) {
      if (tick - Math.max(detachment, contact, travel) > comboWindowTicks) comboTimes.delete(id);
    }
    const updatedReactions = new Map();
    function recordComboEvent({ reactionId, point }, kind) {
      if (reactionId === undefined) return;
      if (!comboTimes.has(reactionId)) {
        comboTimes.set(reactionId, { detachment: -Infinity, contact: -Infinity, travel: -Infinity });
      }
      comboTimes.get(reactionId)[kind] = tick;
      updatedReactions.set(reactionId, point);
    }

    for (const detachment of detachments) {
      awards.push({ points: detachedOrnamentPoints, category: 'baubles', point: detachment.point, tick });
      recordComboEvent(detachment, 'detachment');
    }
    for (const impact of secondaryImpacts) {
      if (!impact.playerCaused) continue;
      const { source, sourceIndex, target, targetIndex, point } = impact;
      // Either body can report the same collision. Score the pair once per round.
      const pair = [`${source}:${sourceIndex}`, `${target}:${targetIndex}`].sort().join('|');
      if (scoredPairs.has(pair)) continue;
      scoredPairs.add(pair);
      awards.push({ points: secondaryContactPoints, category: 'collisions', point, tick });
      comboImpacts.add(impact);
      recordComboEvent(impact, 'contact');
    }
    for (const movement of movedProps) recordComboEvent(movement, 'travel');
    for (const [id, point] of updatedReactions) {
      const { detachment, contact, travel } = comboTimes.get(id);
      if (tick - Math.min(detachment, contact, travel) <= comboWindowTicks) {
        awards.push({ points: comboBonusPoints, category: 'combos', point, tick, combo: true });
        objectives?.observe('combo', { reactionId: id });
        comboTimes.delete(id);
      }
    }
  }

  function updateReactionEffects(treeImpact, detachments, comboImpacts) {
    if (bloom && !reduceMotion.matches) impactEffects.addComboAwards(detachments + comboImpacts.size);
    if (treeImpact && detachments) comboImpacts.add(treeImpact);
    detachedCount += detachments;
    if (pendingCelebration) {
      if (reduceMotion.matches || reactionTime < reactionDuration - celebrationWindow) {
        pendingCelebration = undefined;
      } else if (detachedCount - pendingCelebration.detachedBefore >= celebrationDetachments) {
        impactEffects.celebrate(pendingCelebration.point);
        pendingCelebration = undefined;
      }
    }
  }

  function restoreCheckpoint(saved) {
    round.restoreCheckpoint(saved.physics);
    reactionTime = saved.reaction * fixedStep;
    for (const pair of saved.pairs) scoredPairs.add(pair);
    for (const [id, detachment, contact, travel] of saved.combos) {
      comboTimes.set(id, { detachment: detachment ?? -Infinity, contact: contact ?? -Infinity, travel: travel ?? -Infinity });
    }
    for (const [type, variant, record] of saved.shots) {
      const model = loadOrnament(type === 'super', type === 'ice', variant);
      model.name = 'fired-projectile';
      model.userData.ammo = type;
      const shot = round.restoreShot(record, type === 'super', type === 'ice');
      const part = shot.impact.target === 'side-tree'
        ? sideTreeModels[shot.impact.targetIndex] : branches[shot.impact.branchIndex] ?? tree;
      (shot.attachment ? part : scene).add(model);
      model.position.copy(shot.attachment?.position ?? shot.body.position);
      model.quaternion.copy(shot.attachment?.quaternion ?? shot.body.quaternion);
      landedShots.set(shot, model);
    }
    for (const [slot, variant, record] of saved.toys) {
      const toy = giftEffects.addToy(slot, variant);
      const body = round.restoreToy(slot, record, toy.userData.halfExtents);
      landedToys.set(body, toy);
    }
    for (const [slot, variant, pose] of saved.pendingToys) {
      const toy = giftEffects.addToy(slot, variant);
      applyPose(pose, toy.position, toy.quaternion);
      landToy(slot, toy);
    }
    gifts.forEach((model, index) => { model.visible = Boolean(round.gifts[index].world); });
    crossing.restoreCheckpoint(saved.bells);
    if (saved.frosty) frostyCrossing.restoreCheckpoint(saved.frosty);
  }

  function resetRound(startingScore, saved) {
    if (disposed) return;
    sound.reset();
    aim.clear();
    impactEffects.clear();
    giftEffects.clear();
    scoreFlights?.clear();
    projectile?.removeFromParent();
    for (const { model } of activeShots.values()) model.removeFromParent();
    for (const model of landedShots.values()) model.removeFromParent();
    landedShots.clear();
    landedToys.clear();
    activeShots.clear();
    crossing?.clear();
    frostyCrossing?.clear();
    attempt = level ? createAttempt(level) : undefined;
    attemptStarted = false;
    objectives = level ? createCampaignObjectives(level) : undefined;
    markedToys.clear();
    nextAmmo = 0;
    let seed = level?.id ?? 0;
    campaignRandom = level ? () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    } : undefined;
    attemptAccumulator = 0;
    const observe = objectives?.observe;
    round = createRoundPhysics({
      observe,
      canOpenGift: objectives?.canOpenGift,
      trackGiftSlides: level?.objectives.some(({ event }) => event === 'giftSlide'),
      trackOrnamentTreeHits: level?.objectives.some(({ event }) => event === 'ornamentTreeHit'),
    });
    visit = createSantaVisit(round, Math.random, sound.santa, saved?.santa, observe);
    crossing = createReindeerCrossing({
      round, model: reindeer, camera, playCue: sound.reindeer, schedule: setup.reindeer, observe,
    });
    frostyCrossing = createFrostyCrossing({
      round, models: frosty, camera, playCue: sound.frosty, schedule: setup.frosty, observe,
    });
    scoredPairs.clear();
    reactionTime = 0;
    detachedCount = 0;
    comboTimes.clear();
    pendingCelebration = undefined;
    if (saved) restoreCheckpoint(saved);
    syncProps();
    syncSanta();
    setScore(startingScore);
    setCheckpointScore(startingScore);
    loadNext('ready', saved?.loaded);
    if (attempt) publishAttempt(attempt.snapshot());
    lastSavedTick = round.tick;
    roundNeedsSaving = !saved;
  }

  function startAttempt() {
    if (!attempt || attemptStarted || attempt.finished) return;
    attemptStarted = true;
    // The first frame after input establishes the simulation clock's origin.
    previousFrame = undefined;
    publishAttempt(attempt.snapshot());
  }

  function launch({ velocity, position = launchOrigin }, multiplier) {
    const { x, y, z } = velocity;
    if (disposed || attempt?.finished || state === 'in-flight' || ![x, y, z].every(Number.isFinite) ||
        (x === 0 && y === 0 && z === 0)) return false;

    const scaledVelocity = scaleLaunchVelocity(velocity, multiplier);
    if (!Object.values(scaledVelocity).every(Number.isFinite)) return false;

    startAttempt();
    aim.clear();
    const shot = round.launch(scaledVelocity, position, ammo === 'super', ammo === 'ice');
    objectives?.trackLaunch(shot);
    projectile.position.copy(shot.body.position);
    projectile.userData.ammo = ammo;
    activeShots.set(shot, { model: projectile, age: 0 });
    roundNeedsSaving = true;
    sound.launch();
    if (ammo === 'super') impactEffects.flourishSuperBauble(position, reduceMotion.matches, 0.45);
    setState('in-flight');
    return true;
  }

  function campaignStatus() {
    const details = [];
    if (setup.ammo) {
      const names = { standard: 'Standard', ice: 'Ice', super: 'Super' };
      if (state !== 'in-flight') details.push(`Loaded ${names[ammo]}`);
      details.push(`Next ${names[ammoPattern[nextAmmo % ammoPattern.length]]}`);
    }
    if (setup.santaReturn && visit.visits === 1 && !visit.active && objectives.firstDeliveryOpened) {
      details.push(visit.canStart ? 'Open a starting gift to call Santa back' : 'Waiting for Santa to be ready to return');
    }
    const objectiveStatus = objectives?.status();
    if (objectiveStatus) details.push(objectiveStatus);
    return details.join(' · ');
  }

  function updateRound(elapsed) {
    const events = attempt ? {} : undefined;
    giftEffects.update(elapsed, landToy);
    const visitWasActive = visit.active;
    if (crossing.hasLooseBells || frostyCrossing.hasStrandedSnowmen) roundNeedsSaving = true;
    let frostyRescue;
    if (typeof setup.santa === 'number' && round.tick + 1 === setup.santa * ticksPerSecond) visit.start();
    if (!attempt || setup.santa) visit.update(elapsed);
    if (!attempt || setup.reindeer) crossing.update(elapsed, reduceMotion.matches);
    if (!attempt || setup.frosty !== undefined) frostyRescue = frostyCrossing.update(elapsed, reduceMotion.matches);
    const simulate = activeShots.size > 0 || reactionTime > 0 || round.hasMovingProps || visitWasActive || (attempt && visit.active);
    const frameRound = round;
    if (elapsed > 0 && simulate) {
      roundNeedsSaving = true;
      const activeRound = round;
      const hadTreeHit = activeRound.hasTreeHit;
      const previousTick = activeRound.tick;
      const reactionAwards = [];
      const comboImpacts = new Set();
      const secondaryImpacts = [];
      let frameDetachments = 0;
      let startingBaubles = 0;
      activeRound.step(elapsed, {
        onReactionTick(tick) {
          const contacts = activeRound.drainSecondaryImpacts();
          const detachments = activeRound.drainDetachments();
          const movedProps = activeRound.drainMovedProps();
          secondaryImpacts.push(...contacts);
          frameDetachments += detachments.length;
          if (events) startingBaubles += detachments.filter(({ starting }) => starting).length;
          if (objectives) for (const detachment of detachments) objectives.observe('detach', detachment);
          scoreReactionTick(tick, { detachments, secondaryImpacts: contacts, movedProps }, reactionAwards, comboImpacts);
        },
      });
      const simulatedElapsed = (activeRound.tick - previousTick) * fixedStep;
      reactionTime -= simulatedElapsed;
      syncProps();
      crossing.syncBells();
      const santaImpacts = round.drainSantaImpacts();
      if (santaImpacts.length > 0) visit.hit();
      syncSanta();

      const impacts = round.drainTreeImpacts();
      const treeImpact = impacts.at(-1);
      const reindeerImpact = round.takeReindeerImpact();
      if (reindeerImpact) {
        crossing.hit();
        impacts.push(reindeerImpact);
      }
      const snowmanImpacts = round.drainSnowmanImpacts();
      const snowmanAwards = [];
      for (const impact of snowmanImpacts) {
        const points = frostyCrossing.hit(impact);
        if (!points) continue;
        const { freeze, point, tick, targetIndex } = impact;
        const name = targetIndex === 0 ? 'Frosty' : 'Rescuer';
        snowmanAwards.push({ point, tick, points, callout: freeze ? `${name} frozen` : undefined });
      }
      impacts.push(...snowmanImpacts);
      const sideTreeImpacts = [];
      if (treeImpact) reactionTime = reactionDuration;
      let groundImpactSpeed = 0;
      const superBaubleLandings = [];
      let result;
      for (const [shot, flight] of activeShots) {
        const { model } = flight;
        let expired = false;
        if (shot.grounded && !flight.grounded) {
          flight.grounded = true;
          groundImpactSpeed = Math.max(groundImpactSpeed, shot.groundImpactSpeed);
          if (shot.superBaubleLanding) superBaubleLandings.push(shot.superBaubleLanding);
        }
        if (shot.impact) {
          if (shot.attachment) {
            const part = shot.impact.target === 'side-tree'
              ? sideTreeModels[shot.impact.targetIndex]
              : branches[shot.impact.branchIndex] ?? tree;
            part.add(model);
            model.position.copy(shot.attachment.position);
            model.quaternion.copy(shot.attachment.quaternion);
          }
          activeShots.delete(shot);
          landedShots.set(shot, model);
          if (shot.impact.target === 'side-tree') sideTreeImpacts.push(shot.impact);
        } else {
          model.position.copy(shot.body.position);
          model.quaternion.copy(shot.body.quaternion);
          flight.age += elapsed;
          const { x, y, z } = model.position;
          expired = flight.age > 4 || Math.abs(x) > arenaHalfWidth ||
            Math.abs(z) > arenaHalfDepth || y > arenaHeight;
          if (expired) {
            round.removeShot(shot);
            activeShots.delete(shot);
            model.removeFromParent();
          }
        }

        if (model !== projectile) continue;
        if (shot.santaImpact) result = 'santa-hit';
        else if (shot.reindeerHit) result = 'reindeer-hit';
        else if (shot.frostyImpact) {
          const { targetIndex, freeze, hatHit } = shot.frostyImpact;
          const actor = targetIndex === 0 ? 'frosty' : 'rescuer';
          result = `${actor}-${freeze ? 'frozen' : hatHit ? 'hat-off' : 'hit'}`;
        }
        else if (shot.impact?.target === 'side-tree') result = 'side-hit';
        else if (shot.impact || shot.ricocheted) result = 'hit';
        else if (shot.grounded || expired) result = shot.hitPresent ? 'present-hit' : 'missed';
      }

      for (const [shot, model] of landedShots) {
        if (shot.attachment) continue;
        if (model.parent !== scene) scene.add(model);
        model.position.copy(shot.body.position);
        model.quaternion.copy(shot.body.quaternion);
      }
      if (sideTreeImpacts.length && frameDetachments) reactionTime = reactionDuration;

      const giftBursts = round.drainGiftBursts();
      if (events) {
        events.startingBauble = startingBaubles;
        const openedStartingGift = giftBursts.some(({ impact }) => impact.targetIndex < presents.length);
        if (openedStartingGift && ((setup.santa === 'burst' && visit.visits === 0 && !visit.active) ||
            (setup.santaReturn && visit.visits === 1 && objectives.firstDeliveryOpened))) {
          if (visit.start()) objectives.observe('santaCalled');
        }
      } else visit.recordDisturbance(giftBursts);
      for (const burst of giftBursts) {
        const slot = burst.impact.targetIndex;
        objectives?.observe('giftOpened', { slot });
        giftEffects.burst(burst, campaignRandom, setup.toys?.[slot]);
        impactEffects.pulseGift(burst.impact.point, reduceMotion.matches);
        impacts.push(burst.impact);
      }
      if (result) {
        projectile.name = 'fired-projectile';
        loadNext(result);
        if (result === 'missed' && round === activeRound) {
          attempt?.addPoints('misses', -missPenaltyPoints);
          setScore(score - missPenaltyPoints);
          setCheckpointScore(checkpointScore - missPenaltyPoints);
        }
      }
      if (round === activeRound && (activeRound.hasTreeHit || santaImpacts.length || snowmanImpacts.length || sideTreeImpacts.length || frameDetachments)) {
        if (bloom && treeImpact && !reduceMotion.matches) {
          pendingCelebration = { point: treeImpact.point, detachedBefore: detachedCount };
        }
        updateReactionEffects(treeImpact, frameDetachments, comboImpacts);
        const awards = santaImpacts.map(({ point, tick }) => ({ points: santaHitPoints, point, tick }));
        if (!hadTreeHit && activeRound.hasTreeHit) {
          const { point, tick } = activeRound.firstTreeImpact;
          awards.push({ points: firstTreeHitPoints, category: 'mainTree', point, tick });
        }
        for (const { point, tick, ricochet } of sideTreeImpacts) {
          const multiplier = ricochet ? ricochetMultiplier : 1;
          awards.push({ point, tick, points: sideTreeHitPoints * multiplier, category: ricochet ? 'ricochets' : 'sideTrees', multiplier });
        }
        awards.push(...snowmanAwards, ...reactionAwards);
        addAwards(awards);
      }
      impacts.push(...sideTreeImpacts, ...santaImpacts, ...secondaryImpacts);
      dispatchImpacts(activeRound, impacts, comboImpacts);
      if (round === activeRound && groundImpactSpeed > 0) {
        sound.impact({ source: 'projectile', target: 'ground', speed: groundImpactSpeed });
        for (const point of superBaubleLandings) impactEffects.flourishSuperBauble(point, reduceMotion.matches);
      }
    } else if (elapsed > 0) round.step(elapsed, { simulate: false });

    if (disposed) return;
    if (frostyRescue && round === frameRound) {
      roundNeedsSaving = true;
      addAwards([{ ...frostyRescue, tick: round.tick }]);
    }
    if (attempt) {
      const totals = objectives?.sample(checkpointScore, { bellsSettled: setup.reindeer && crossing.bellsSettled, toyParked: round.toyParked });
      publishAttempt(attempt.advance(events, checkpointScore, totals, objectives.failure));
    }
    if (scoreNeedsSaving || round.tick - lastSavedTick >= 60) saveCheckpoint();
  }

  function publishAttempt(update) {
    if (!update) return;
    objectives.syncAimRoute(update.goals);
    markers?.update(round, markedToys, objectives.aimTarget);
    if (update.result) {
      aim.clear();
      aim.setReady(false);
      scoreFlights?.clear();
      if (update.result.failure) {
        impactEffects.clear();
        pendingCelebration = undefined;
      }
      setScore(checkpointScore);
    }
    onAttemptChange({
      ...update,
      started: attemptStarted,
      status: campaignStatus(),
      aimTarget: objectives.aimTarget,
      milestones: objectives.checklistMilestones(checkpointScore),
    });
  }

  function frame(now) {
    const frameElapsed = previousFrame === undefined ? 0 : (now - previousFrame) / 1000;
    previousFrame = now;
    const elapsed = Math.min(frameElapsed, 0.08);
    impactEffects.update(elapsed, reduceMotion.matches);
    if (!attempt) {
      updateRound(elapsed);
    } else if (attemptStarted && !document.hidden && !attempt.finished) {
      // Commit each objective and score after its own simulation tick, even on a slow frame.
      attemptAccumulator += Math.min(frameElapsed, 5 * fixedStep);
      while (!disposed && !attempt.finished && attemptAccumulator + 1e-9 >= fixedStep) {
        attemptAccumulator -= fixedStep;
        aim.advancePointerTick();
        updateRound(fixedStep);
      }
    }

    if (disposed) return;
    if (elapsed > 0 && !reduceMotion.matches) playfield.updateSnow(elapsed);
    aim.update();
    aimSight.setReducedMotion(reduceMotion.matches);
    applyRenderQuality();
    updatePerformance(now);
    playfield.setParticleSoftening(Boolean(bloom) && !reduceMotion.matches);
    const renderCamera = impactEffects.getCamera();
    if (bloom) bloom.render(renderCamera, elapsed);
    else renderer.render(scene, renderCamera);
    if (scoreFlights) setScore(score + scoreFlights.update(round.tick, renderCamera, reduceMotion.matches));
    if (disposed) return;
    frameId = requestAnimationFrame(frame);
  }

  const visibility = new AbortController();
  if (level) document.addEventListener('visibilitychange', () => {
    previousFrame = undefined;
    if (document.hidden) aim.clear();
  }, { signal: visibility.signal });
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  document.addEventListener('visibilitychange', frameSampler.reset, { signal: visibility.signal });
  applyRenderQuality();
  resetRound(initialScore, validateRoundCheckpoint(initialCheckpoint));
  scoreNeedsSaving = false;
  frameId = requestAnimationFrame(frame);

  return {
    supportsEnhancedEffects,
    supportsSound: sound.supported,
    get soundEnabled() { return sound.enabled; },
    setSoundEnabled: sound.setEnabled,
    unlockSound: sound.unlock,
    get enhancedEffects() { return Boolean(bloom); },
    setEnhancedEffects,
    tunePerformance,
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
    saveCheckpoint,
    abandonAttempt() {
      if (attempt && !disposed) publishAttempt(attempt.abandon(checkpointScore));
    },
    reset() {
      if (disposed) return;
      resetRound(0);
      saveCheckpoint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      visibility.abort();
      aim.dispose();
      campaignLayout?.style.removeProperty('--ornament-grab-left');
      aimSight.dispose();
      markers?.dispose();
      if (disposeSound) sound.dispose();
      else sound.reset();
      crossing.clear();
      frostyCrossing.clear();
      scoreFlights?.dispose();
      impactHandlers.clear();
      landedShots.clear();
      landedToys.clear();
      activeShots.clear();
      round = undefined;
      visit = undefined;
      bloom?.dispose();
      playfield.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
