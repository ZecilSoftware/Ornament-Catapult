import { Body } from 'cannon-es';
import { Quaternion, Vector3 } from 'three';
import { bellDropLane, groundY } from './layout.js';
import { applyPose, packPose } from './checkpoint-pose.js';

const laughDuration = 0.85;
const flinchDuration = 0.38;
const dipDuration = 0.32;
const raiseDuration = 0.42;
// Horizontal distance from the root to the mouth at the bottom of the dip.
const pickupReach = 1.22;
const pickupRange = 2.8;
const walk = { duration: 7.4, footfall: 0.29, stride: 0.46, phases: [0, 0.5, 0.75, 0.25] };
const run = { duration: 3.3, footfall: 0.14, stride: 0.81, phases: [0, 0.18, 0.5, 0.68] };

export function createReindeerCrossing({ round, model, camera, playCue, random = Math.random, schedule, observe }) {
  // Project at flank height so the stop is visible near the far edge of the current view.
  const center = new Vector3(bellDropLane.x, 1.27, bellDropLane.z);
  const screen = new Vector3();
  const finish = new Vector3();
  const exit = new Vector3();
  const position = new Vector3();
  const pickupStop = new Vector3();
  const identity = new Quaternion();
  const groundBells = new Map();
  let bellTarget;
  let carriedBells;
  let carriedBody;
  let liftPosition;
  let liftOrientation;
  let wait = schedule ? Infinity : 9 + random() * 7;
  let elapsed = 0;
  let nextCrossing = 0;
  let nextRepeat = Infinity;
  let phase = 'waiting';
  let direction;
  let gait;
  let speed;
  let exitSpeed;
  let yaw;
  let cueTime;
  let age = 0;

  function pose() {
    model.root.position.set(position.x, groundY, position.z);
    model.root.rotation.y = yaw;
    if (phase === 'crossing' || phase === 'fetching') round.moveReindeer(position.x, position.z, yaw);
  }

  function projectPath() {
    screen.copy(center).project(camera);
    finish.set(0.69 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    exit.set(1.19 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    if (schedule) finish.z = exit.z = bellDropLane.z;
  }

  function face(point) {
    const x = point.x - position.x;
    const z = point.z - position.z;
    if (Math.hypot(x, z) > 1e-6) yaw = Math.atan2(-z, x);
  }

  function begin() {
    direction = schedule ? 1 : random() < 0.5 ? 1 : -1;
    gait = schedule ? (schedule.gait === 'run' ? run : walk) : random() < 0.5 ? walk : run;
    projectPath();
    position.set(-1.18 * direction, screen.y, screen.z).unproject(camera).setY(groundY);
    if (schedule) position.z = bellDropLane.z;
    const length = position.distanceTo(finish);
    speed = length / gait.duration;
    exitSpeed = length / run.duration;
    face(finish);
    phase = 'crossing';
    age = 0;
    cueTime = gait.footfall * 0.65;
    pose();
    model.bells.visible = true;
    model.root.visible = true;
  }

  function leave() {
    phase = 'leaving';
    age = 0;
    cueTime = run.footfall;
    face(exit);
    pose();
  }

  function moveToward(point, dt, speed) {
    const distance = position.distanceTo(point);
    position.lerp(point, distance > 0 ? Math.min(1, dt * speed / distance) : 1);
    pose();
    return distance <= dt * speed;
  }

  function lookForBells() {
    let nearest = pickupRange;
    for (const [mesh, body] of groundBells) {
      if (body.sleepState !== Body.SLEEPING) continue;
      const dx = body.position.x - position.x;
      const dz = body.position.z - position.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= nearest || dx * Math.cos(yaw) - dz * Math.sin(yaw) <= pickupReach) continue;
      screen.copy(mesh.position).project(camera);
      if (Math.abs(screen.x) > 0.96 || Math.abs(screen.y) > 0.92) continue;
      nearest = distance;
      bellTarget = mesh;
    }
    if (!bellTarget) return;

    face(bellTarget.position);
    pickupStop.copy(bellTarget.position).setY(groundY);
    pickupStop.x -= Math.cos(yaw) * pickupReach;
    pickupStop.z += Math.sin(yaw) * pickupReach;
    phase = 'fetching';
  }

  function updatePickup(reducedMotion) {
    const lift = Math.min(1, Math.max(0, (age - dipDuration) / raiseDuration));
    const dip = Math.min(1, age / dipDuration) * (1 - lift);
    model.animate('pickup', age, null, reducedMotion, dip);
    if (age < dipDuration) return;

    if (!carriedBells) {
      carriedBells = bellTarget;
      carriedBody = groundBells.get(bellTarget);
      round.removeReindeerBells(carriedBody);
      groundBells.delete(bellTarget);
      bellTarget = undefined;
      model.carryMount.attach(carriedBells);
      liftPosition = carriedBells.position.clone();
      liftOrientation = carriedBells.quaternion.clone();
    }
    carriedBells.position.copy(liftPosition).multiplyScalar(1 - lift);
    carriedBells.quaternion.copy(liftOrientation).slerp(identity, lift);
    if (lift === 1) leave();
  }

  return {
    get bellsSettled() { return [...groundBells.values()].some((body) => body.sleepState === Body.SLEEPING); },
    get hasLooseBells() { return groundBells.size > 0; },
    captureCheckpoint() {
      return Array.from(groundBells.values(), (body) => packPose(body.position, body.quaternion));
    },
    restoreCheckpoint(poses) {
      for (const pose of poses) {
        const mesh = model.dropBells();
        mesh.visible = true;
        applyPose(pose, mesh.position, mesh.quaternion);
        groundBells.set(mesh, round.dropReindeerBells(mesh.position, mesh.quaternion));
      }
      model.bells.visible = true;
    },
    resize() {
      if (phase === 'waiting') return;
      projectPath();
      if (phase === 'crossing') {
        face(finish);
      } else if (phase === 'leaving') {
        face(exit);
      } else if (phase === 'laugh') {
        // Keep an already-playing laugh visible if the new framing clips the stop.
        screen.copy(position).project(camera);
        if (Math.abs(screen.x) > 0.69 || Math.abs(screen.y) > 0.75) position.copy(finish);
      }
      pose();
    },
    clear() {
      round.removeReindeer();
      for (const [mesh, body] of groundBells) {
        mesh.removeFromParent();
        round.removeReindeerBells(body);
      }
      groundBells.clear();
      bellTarget = undefined;
      carriedBells?.removeFromParent();
      carriedBells = undefined;
      carriedBody = undefined;
      model.bells.visible = true;
      model.root.visible = false;
    },
    syncBells() {
      for (const [mesh, body] of groundBells) {
        mesh.position.copy(body.position);
        mesh.quaternion.copy(body.quaternion);
      }
    },
    hit() {
      if (phase !== 'crossing' && phase !== 'fetching') return;
      round.removeReindeer();
      const fetching = groundBells.get(bellTarget);
      bellTarget = undefined;
      const mesh = model.dropBells();
      const body = round.dropReindeerBells(mesh.position, mesh.quaternion);
      groundBells.set(mesh, body);
      const marked = Math.abs(body.position.x - bellDropLane.x) <= bellDropLane.halfWidth &&
        Math.abs(body.position.z - bellDropLane.z) <= bellDropLane.halfDepth;
      observe?.('bellDrop', { body, fetching, marked, gallop: gait === run });
      phase = 'hit';
      age = 0;
    },
    update(dt, reducedMotion) {
      elapsed += dt;
      switch (phase) {
        case 'waiting':
          if (schedule) {
            const entry = schedule.at[nextCrossing] ?? nextRepeat;
            if (elapsed + 1e-9 >= entry) {
              nextCrossing += 1;
              nextRepeat = Infinity;
              begin();
            }
          } else {
            wait -= dt;
            if (wait <= 0) begin();
          }
          break;
        case 'crossing':
          lookForBells();
          if (phase === 'fetching') break;
          if (moveToward(finish, dt, speed)) {
            round.removeReindeer();
            phase = 'laugh';
            age = 0;
            playCue('laugh');
          }
          break;
        case 'fetching':
          if (moveToward(pickupStop, dt, speed)) {
            round.removeReindeer();
            phase = 'pickup';
            age = 0;
          }
          break;
        case 'pickup':
          age += dt;
          updatePickup(reducedMotion);
          return;
        case 'laugh':
          if (age >= laughDuration) leave();
          break;
        case 'hit':
          if (age >= flinchDuration) leave();
          break;
        case 'leaving':
          if (moveToward(exit, dt, exitSpeed)) {
            phase = 'waiting';
            if (schedule) nextRepeat = elapsed + (schedule.repeat ?? Infinity);
            else wait = 9 + random() * 7;
            if (carriedBody) observe?.('bellExit', carriedBody);
            carriedBody = undefined;
            carriedBells?.removeFromParent();
            carriedBells = undefined;
            model.root.visible = false;
          }
          break;
      }

      if (phase === 'waiting') return;
      let movingGait = null;
      if (phase === 'crossing' || phase === 'fetching') movingGait = gait;
      if (phase === 'leaving') movingGait = run;
      age += dt;
      if (movingGait && age >= cueTime) {
        playCue(movingGait === run ? 'gallop' : 'hoof');
        cueTime += movingGait.footfall;
      }
      model.animate(phase, age, movingGait, reducedMotion);
    },
  };
}
