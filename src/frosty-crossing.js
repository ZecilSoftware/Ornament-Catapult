import { Quaternion, Vector3 } from 'three';
import { groundY, treeZ } from './layout.js';
import { applyPose, packPose, packVector } from './checkpoint-pose.js';

const frostyHitPoints = 10_000;
const frostyFreezePoints = 50_000;

const laneCenter = new Vector3(-2, 1.2, treeZ + 5.3);
const crossingDuration = 8;
const escapeSpeedMultiplier = 1.5;
const hitDanceDuration = 0.8;
const celebrationDuration = 2.4;
const rescueDelay = 4.5;
const rescueWalkSpeed = 3.4;
const liftDuration = 0.65;

export function createFrostyCrossing({ round, models, camera, playCue, random = Math.random, schedule, observe }) {
  const actors = [];
  const stranded = [];
  const screen = new Vector3();
  const entry = new Vector3();
  const finish = new Vector3();
  const exit = new Vector3();
  const pathDirection = new Vector3();
  const placement = new Vector3();
  const orientation = new Quaternion();
  let direction;
  let wait = schedule ?? 13 + random() * 8;
  let crossing = 0;
  let arrival = 0;
  let rescue;
  let walkTime = 0;
  let frostyWasHit = false;
  let celebrationTime = 0;

  function makeActor() {
    const physics = round.addSnowman();
    const actor = {
      physics,
      model: models.get(physics.index),
      position: new Vector3(),
      phase: 'hidden',
      dance: 0,
      frozen: false,
    };
    actors.push(actor);
    return actor;
  }

  const frosty = makeActor();

  function hide(actor) {
    actor.phase = 'hidden';
    actor.dance = 0;
    actor.frozen = false;
    actor.model.root.visible = false;
    actor.model.hat.visible = false;
    actor.model.setFrozen(false);
    actor.physics.remove();
    actor.physics.liftHat();
  }

  function clear() {
    for (const actor of actors) hide(actor);
    stranded.length = 0;
    direction = undefined;
    rescue = undefined;
  }

  function resize() {
    if (direction === undefined) return;
    screen.copy(laneCenter).project(camera);
    entry.set(-1.16 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    finish.set(0.72 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    exit.set(1.16 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    pathDirection.subVectors(exit, entry).normalize();
    if (frosty.phase === 'celebrating') {
      frosty.position.copy(finish);
      face(frosty, camera.position);
    }
  }

  function face(actor, toward) {
    const x = toward.x - actor.position.x;
    const z = toward.z - actor.position.z;
    if (Math.hypot(x, z) > 0.001) actor.model.root.rotation.y = Math.atan2(x, z);
  }

  function walkToward(actor, toward, distance) {
    face(actor, toward);
    const remaining = actor.position.distanceTo(toward);
    if (remaining <= distance) {
      actor.position.copy(toward);
      return true;
    }
    actor.position.lerp(toward, distance / remaining);
    return false;
  }

  function poseSnowman(actor, reducedMotion, { walking = true, reach = 0, celebration = 0 } = {}) {
    const { model, physics } = actor;
    const dance = actor.dance > 0 ? Math.sin(actor.dance / hitDanceDuration * Math.PI * 6) : 0;
    const stride = walking && actor.dance === 0 ? Math.sin(walkTime * 11) : 0;
    const scale = reducedMotion ? 0.35 : 1;
    model.root.position.copy(actor.position);
    model.root.position.x += dance * 0.32 * scale;
    model.animate({
      sway: (dance * 0.17 + stride * 0.06 + celebration * 0.24) * scale,
      bob: (Math.abs(stride) * 0.075 + Math.abs(celebration) * 0.17) * scale,
      reach: reach - Math.abs(celebration) * 0.95 * scale,
    });
    model.root.visible = true;
    if (actor.phase === 'stranded') {
      physics.move(model.root.position);
      return;
    }
    model.readHatMount(model.hat.position, model.hat.quaternion);
    model.hat.visible = true;
    if (actor.phase !== 'celebrating' && actor.phase !== 'departing') {
      physics.move(model.root.position, model.hat.position, model.hat.quaternion);
    }
  }

  function begin() {
    direction = schedule === undefined && random() >= 0.5 ? -1 : 1;
    crossing += 1;
    frostyWasHit = false;
    resize();
    frosty.phase = 'walking';
    frosty.position.copy(entry);
    face(frosty, exit);
  }

  function hit(impact) {
    const actor = actors[impact.targetIndex];
    if (actor === frosty) frostyWasHit = true;
    const { model, physics } = actor;
    const escaping = actor.phase === 'escaping';
    if (impact.freeze) {
      if (actor.frozen) return 0;
      actor.frozen = true;
      actor.dance = 0;
      model.setFrozen(true);
      if (actor.phase === 'stranded') {
        observe?.('freeze', { loss: actor.loss, main: actor === frosty });
        return frostyFreezePoints;
      }
    } else if (!impact.hatHit) {
      actor.dance = hitDanceDuration;
      return frostyHitPoints;
    }

    if (observe) {
      actor.loss = {};
      observe('hatLoss', {
        loss: actor.loss, main: actor === frosty, ice: impact.freeze, standard: !impact.freeze && !impact.superBauble,
        escaping, crossing, interrupted: rescue?.helper === actor ? rescue.target.loss : undefined,
      });
    }
    actor.position.copy(model.root.position);
    actor.phase = 'stranded';
    actor.dance = 0;
    model.animate();
    physics.move(model.root.position);
    physics.dropHat(model.hat.position, model.hat.quaternion, impact.velocity);
    stranded.push(actor);

    if (rescue?.helper === actor) {
      // Put down any hat the helper was carrying so the next helper can fetch it.
      const { target, phase } = rescue;
      if (phase !== 'fetching') {
        const { hat } = target.model;
        target.physics.dropHat(hat.position, hat.quaternion);
      }
      rescue = undefined;
    }
    if (!rescue) arrival = rescueDelay;
    return impact.freeze ? frostyFreezePoints : frostyHitPoints;
  }

  function beginRescue(helper, target) {
    helper.phase = 'helping';
    rescue = {
      helper,
      target,
      phase: 'fetching',
      timer: 0,
      liftStart: new Vector3(),
      liftRotation: new Quaternion(),
    };
  }

  function startLift(phase) {
    const { hat } = rescue.target.model;
    rescue.liftStart.copy(hat.position);
    rescue.liftRotation.copy(hat.quaternion);
    rescue.phase = phase;
    rescue.timer = liftDuration;
  }

  function advanceLift(dt, hat) {
    rescue.timer = Math.max(0, rescue.timer - dt);
    const progress = 1 - rescue.timer / liftDuration;
    hat.position.lerpVectors(rescue.liftStart, placement, progress);
    hat.quaternion.slerpQuaternions(rescue.liftRotation, orientation, progress);
    return rescue.timer === 0;
  }

  function advanceRescue(dt, reducedMotion) {
    const { helper, target, phase } = rescue;
    const { hat } = target.model;
    if (helper.dance > 0) {
      poseSnowman(helper, reducedMotion, { walking: false });
      return;
    }
    switch (phase) {
      case 'fetching': {
        placement.copy(hat.position).setY(groundY).addScaledVector(pathDirection, -0.7);
        const arrived = walkToward(helper, placement, dt * rescueWalkSpeed);
        face(helper, hat.position);
        poseSnowman(helper, reducedMotion);
        if (arrived) {
          target.physics.liftHat();
          startLift('picking-up');
        }
        return;
      }
      case 'picking-up': {
        poseSnowman(helper, reducedMotion, { walking: false, reach: -1.15 + rescue.timer / liftDuration * 1.7 });
        placement.copy(helper.position).addScaledVector(pathDirection, 0.48).setY(1.35);
        orientation.copy(helper.model.root.quaternion);
        if (advanceLift(dt, hat)) rescue.phase = 'returning';
        return;
      }
      case 'returning': {
        placement.copy(target.position).addScaledVector(pathDirection, -1.1);
        const arrived = walkToward(helper, placement, dt * rescueWalkSpeed);
        face(helper, target.position);
        poseSnowman(helper, reducedMotion, { reach: -0.7 });
        placement.subVectors(target.position, helper.position).normalize();
        hat.position.copy(helper.position).addScaledVector(placement, 0.48).setY(1.35);
        hat.quaternion.copy(helper.model.root.quaternion);
        if (arrived) startLift('lifting');
        return;
      }
      case 'lifting': {
        poseSnowman(helper, reducedMotion, { walking: false, reach: -1.1 });
        target.model.readHatMount(placement, orientation);
        if (!advanceLift(dt, hat)) return;

        const name = target === frosty ? 'Frosty' : 'Rescuer';
        const award = {
          point: hat.position.clone(),
          points: target.frozen ? -frostyFreezePoints : 0,
          callout: target.frozen ? `${name} thawed` : `${name} rescued`,
        };
        observe?.('hatReturned', { loss: target.loss });
        target.frozen = false;
        target.model.setFrozen(false);
        target.phase = target === frosty ? 'escaping' : 'leaving';
        poseSnowman(target, reducedMotion, { walking: false });
        stranded.shift();
        if (stranded.length) {
          beginRescue(helper, stranded[0]);
        } else {
          helper.phase = 'leaving';
          rescue = undefined;
        }
        return award;
      }
    }
  }

  function update(dt, reducedMotion) {
    if (direction === undefined) {
      wait -= dt;
      if (wait > 1e-9) return;
      begin();
    }

    walkTime += dt;
    for (const actor of actors) {
      actor.dance = Math.max(0, actor.dance - dt);
      if (actor.phase === 'walking' && !frostyWasHit && actor.position.equals(finish)) {
        // Keep the colliders through the physics step on the frame he arrives.
        actor.phase = 'celebrating';
        actor.physics.remove();
        celebrationTime = 0;
        face(actor, camera.position);
        poseSnowman(actor, reducedMotion, { walking: false });
        playCue?.();
      } else if (actor.phase === 'celebrating') {
        celebrationTime += dt;
        const progress = Math.min(1, celebrationTime / celebrationDuration);
        const swing = Math.sin(progress * Math.PI * 6) * Math.sin(progress * Math.PI);
        poseSnowman(actor, reducedMotion, { walking: false, celebration: swing });
        if (progress === 1) actor.phase = 'departing';
      } else if (actor.phase === 'stranded') {
        poseSnowman(actor, reducedMotion, { walking: false });
        const { looseHat } = actor.physics;
        if (looseHat.world) {
          actor.model.hat.position.copy(looseHat.position);
          actor.model.hat.quaternion.copy(looseHat.quaternion);
        }
      } else if (actor.phase === 'walking' || actor.phase === 'departing' ||
          actor.phase === 'escaping' || actor.phase === 'leaving') {
        const leaving = actor.phase === 'leaving';
        const approachingFinish = actor.phase === 'walking' && !frostyWasHit;
        const point = leaving ? entry : approachingFinish ? finish : exit;
        const speed = leaving ? rescueWalkSpeed : entry.distanceTo(exit) / crossingDuration *
          (actor.phase === 'escaping' ? escapeSpeedMultiplier : 1);
        const arrived = actor.dance === 0 && walkToward(actor, point, dt * speed);
        if (arrived && !approachingFinish) hide(actor);
        else poseSnowman(actor, reducedMotion);
      }
    }

    if (rescue) return advanceRescue(dt, reducedMotion);
    if (stranded.length) {
      arrival -= dt;
      if (arrival <= 0) {
        const helper = actors.find((actor) => actor !== frosty && actor.phase === 'hidden') ?? makeActor();
        helper.position.copy(entry);
        beginRescue(helper, stranded[0]);
        face(helper, stranded[0].position);
        poseSnowman(helper, reducedMotion);
      }
    } else if (actors.every(({ phase }) => phase === 'hidden')) {
      direction = undefined;
      wait = schedule === undefined ? 13 + random() * 8 : 4;
    }
  }

  return {
    clear, resize, hit, update,
    get hasStrandedSnowmen() { return stranded.length > 0; },
    captureCheckpoint() {
      if (!stranded.length) return null;
      return {
        direction,
        arrival: rescue ? rescueDelay : Math.max(0, arrival),
        stranded: stranded.map(({ model, frozen, position, physics }) => [
          physics.index === 0 ? 0 : 1, frozen ? 1 : 0, packVector(position), model.root.rotation.y,
          packPose(model.hat.position, model.hat.quaternion),
        ]),
      };
    },
    restoreCheckpoint(saved) {
      direction = saved.direction;
      arrival = saved.arrival;
      resize();
      for (const [helper, frozen, position, yaw, hatPose] of saved.stranded) {
        const actor = helper ? makeActor() : frosty;
        const { model, physics } = actor;
        actor.position.set(...position);
        actor.phase = 'stranded';
        actor.frozen = Boolean(frozen);
        model.root.position.copy(actor.position);
        model.root.rotation.y = yaw;
        model.root.visible = true;
        model.hat.visible = true;
        model.animate();
        model.setFrozen(actor.frozen);
        applyPose(hatPose, model.hat.position, model.hat.quaternion);
        physics.move(model.root.position);
        physics.dropHat(model.hat.position, model.hat.quaternion);
        stranded.push(actor);
      }
    },
  };
}
