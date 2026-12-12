import { Vector3 } from 'three';
import { frostyShape, groundY, treeZ } from './layout.js';

export const frostyHitPoints = 10_000;
export const frostyFreezePoints = 50_000;

const laneCenter = new Vector3(-2, 1.2, treeZ + 5.3);
const danceDuration = 0.8;
const rescueDelay = 1.8;
const liftDuration = 0.65;

export function createFrostyCrossing({ round, models, camera, random = Math.random }) {
  const { frosty, helper, hat } = models;
  const screen = new Vector3();
  const entry = new Vector3();
  const exit = new Vector3();
  const position = new Vector3();
  const helperPosition = new Vector3();
  const placement = new Vector3();
  const liftStart = new Vector3();
  const carryPoint = new Vector3();
  const pathDirection = new Vector3();
  let phase = 'waiting';
  let timer = 0;
  let walkTime = 0;
  let direction;
  let frozen = false;

  function clear() {
    phase = 'waiting';
    frosty.root.visible = false;
    helper.root.visible = false;
    hat.visible = false;
    round.removeFrosty();
    round.removeFrostyHat();
    frosty.setFrozen(false);
    frozen = false;
  }

  function waitForNextCrossing() {
    clear();
    timer = 13 + random() * 8;
  }

  function resize() {
    if (phase === 'waiting') return;
    screen.copy(laneCenter).project(camera);
    entry.set(-1.16 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    exit.set(1.16 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    pathDirection.subVectors(exit, entry).normalize();
  }

  function stepToward(from, to, distance) {
    const remaining = from.distanceTo(to);
    from.lerp(to, remaining <= distance ? 1 : distance / remaining);
    return remaining <= distance;
  }

  function pose(model, at, toward, motion) {
    model.root.position.copy(at);
    model.root.rotation.y = Math.atan2(toward.x - at.x, toward.z - at.z);
    model.animate(motion);
  }

  function restoreHat() {
    hat.position.copy(frosty.root.position);
    hat.position.y += frostyShape.hat.y;
    hat.quaternion.copy(frosty.root.quaternion);
  }

  function syncActive(reducedMotion) {
    const dance = phase === 'dancing' ? Math.sin(timer / danceDuration * Math.PI * 6) : 0;
    const walk = phase === 'walking' ? Math.sin(walkTime * 11) : 0;
    const sway = (dance * 0.17 + walk * 0.06) * (reducedMotion ? 0.35 : 1);
    pose(frosty, position, exit, { sway, bob: Math.abs(walk) * (reducedMotion ? 0.02 : 0.075) });
    frosty.root.position.x += dance * (reducedMotion ? 0.08 : 0.32);
    restoreHat();
    hat.position.x -= sway * frostyShape.hat.y;
    hat.rotation.z = sway;
    round.moveFrosty(frosty.root.position, hat.position);
  }

  function begin() {
    direction = random() < 0.5 ? 1 : -1;
    phase = 'walking';
    resize();
    position.copy(entry);
    walkTime = 0;
    frosty.root.visible = true;
    hat.visible = true;
  }

  function hit(impact) {
    if (impact.freeze || impact.hatHit) {
      frozen = impact.freeze;
      phase = 'stranded';
      timer = rescueDelay;
      position.copy(frosty.root.position);
      frosty.animate();
      frosty.setFrozen(frozen);
      round.removeFrosty();
      round.dropFrostyHat(hat.position, hat.quaternion, impact.velocity);
    } else {
      phase = 'dancing';
      timer = danceDuration;
    }
  }

  function syncLooseHat() {
    hat.position.copy(round.frostyHat.position);
    hat.quaternion.copy(round.frostyHat.quaternion);
  }

  function walkMotion(reducedMotion, reach = 0) {
    const stride = Math.sin(walkTime * 11);
    const scale = reducedMotion ? 0.3 : 1;
    return { reach, bob: Math.abs(stride) * 0.075 * scale, sway: stride * 0.06 * scale };
  }

  function update(dt, reducedMotion) {
    walkTime += dt;
    switch (phase) {
      case 'waiting':
        timer -= dt;
        if (timer > 0) return;
        begin();
        break;
      case 'walking':
        if (stepToward(position, exit, dt * entry.distanceTo(exit) / 8)) {
          waitForNextCrossing();
          return;
        }
        break;
      case 'dancing':
        timer -= dt;
        if (timer <= 0) phase = 'walking';
        break;
      case 'stranded':
        syncLooseHat();
        timer -= dt;
        if (timer > 0) return;
        phase = 'fetching';
        helperPosition.copy(entry);
        helper.root.visible = true;
        pose(helper, helperPosition, hat.position);
        return;
      case 'fetching':
        syncLooseHat();
        placement.copy(hat.position).setY(groundY).addScaledVector(pathDirection, -0.7);
        stepToward(helperPosition, placement, dt * 6);
        pose(helper, helperPosition, hat.position, walkMotion(reducedMotion));
        if (helperPosition.distanceToSquared(placement) < 0.001) {
          liftStart.copy(hat.position);
          round.removeFrostyHat();
          timer = liftDuration;
          phase = 'picking-up';
        }
        return;
      case 'picking-up':
        timer = Math.max(0, timer - dt);
        placement.copy(helperPosition).addScaledVector(pathDirection, 0.48);
        placement.y = 1.35;
        hat.position.lerpVectors(liftStart, placement, 1 - timer / liftDuration);
        helper.animate({ reach: -1.15 + timer / liftDuration * 1.7 });
        if (timer === 0) phase = 'returning';
        return;
      case 'returning': {
        placement.copy(position).addScaledVector(pathDirection, -1.1);
        const arrived = stepToward(helperPosition, placement, dt * 4);
        pose(helper, helperPosition, position, walkMotion(reducedMotion, -0.7));
        carryPoint.subVectors(position, helperPosition).normalize();
        hat.position.copy(helperPosition).addScaledVector(carryPoint, 0.48);
        hat.position.y = 1.35;
        hat.rotation.set(0, 0, 0.13);
        if (arrived) {
          liftStart.copy(hat.position);
          phase = 'lifting';
          timer = liftDuration;
        }
        return;
      }
      case 'lifting': {
        timer -= dt;
        placement.copy(position);
        placement.y += frostyShape.hat.y;
        hat.position.lerpVectors(liftStart, placement, Math.min(1, 1 - timer / liftDuration));
        helper.animate({ reach: -1.1 });
        if (timer > 0) return;
        const rescue = {
          point: placement.clone(),
          points: frozen ? -frostyFreezePoints : 0,
          callout: frozen ? 'Frosty thawed' : 'Frosty rescued',
        };
        frozen = false;
        frosty.setFrozen(false);
        phase = 'walking';
        syncActive(reducedMotion);
        return rescue;
      }
    }

    syncActive(reducedMotion);
    if (helper.root.visible && stepToward(helperPosition, entry, dt * 5)) helper.root.visible = false;
    if (helper.root.visible) {
      pose(helper, helperPosition, entry, walkMotion(reducedMotion));
    }
  }

  waitForNextCrossing();
  return { clear, resize, hit, update };
}
