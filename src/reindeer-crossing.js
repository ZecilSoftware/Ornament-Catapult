import { Vector3 } from 'three';
import { groundY, treeZ } from './layout.js';

const laughDuration = 0.85;
const flinchDuration = 0.38;
const walk = { duration: 7.4, footfall: 0.29, stride: 0.46, phases: [0, 0.5, 0.75, 0.25] };
const run = { duration: 3.3, footfall: 0.14, stride: 0.81, phases: [0, 0.18, 0.5, 0.68] };

export function createReindeerCrossing({ round, model, camera, playCue, random = Math.random }) {
  // Project at flank height so the stop is visible near the far edge of the current view.
  const center = new Vector3(-1.3, 1.27, treeZ + 7.7);
  const screen = new Vector3();
  const finish = new Vector3();
  const exit = new Vector3();
  const position = new Vector3();
  let wait = 9 + random() * 7;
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
    if (phase === 'crossing') round.moveReindeer(position.x, position.z, yaw);
  }

  function projectPath() {
    screen.copy(center).project(camera);
    finish.set(0.69 * direction, screen.y, screen.z).unproject(camera);
    exit.set(1.19 * direction, screen.y, screen.z).unproject(camera);
  }

  function face(point) {
    const x = point.x - position.x;
    const z = point.z - position.z;
    if (Math.hypot(x, z) > 1e-6) yaw = Math.atan2(-z, x);
  }

  function begin() {
    direction = random() < 0.5 ? 1 : -1;
    gait = random() < 0.5 ? walk : run;
    projectPath();
    position.set(-1.18 * direction, screen.y, screen.z).unproject(camera);
    const length = position.distanceTo(finish);
    speed = length / gait.duration;
    exitSpeed = length / run.duration;
    face(finish);
    phase = 'crossing';
    age = 0;
    cueTime = gait.footfall * 0.65;
    pose();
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

  return {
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
      model.root.visible = false;
    },
    hit() {
      if (phase !== 'crossing') return;
      round.removeReindeer();
      phase = 'hit';
      age = 0;
    },
    update(dt, reducedMotion) {
      switch (phase) {
        case 'waiting':
          wait -= dt;
          if (wait <= 0) begin();
          break;
        case 'crossing':
          if (moveToward(finish, dt, speed)) {
            round.removeReindeer();
            phase = 'laugh';
            age = 0;
            playCue('laugh');
          }
          break;
        case 'laugh':
          if (age >= laughDuration) leave();
          break;
        case 'hit':
          if (age >= flinchDuration) leave();
          break;
        case 'leaving':
          if (moveToward(exit, dt, exitSpeed)) {
            phase = 'waiting';
            wait = 9 + random() * 7;
            model.root.visible = false;
          }
          break;
      }

      if (phase === 'waiting') return;
      const movingGait = phase === 'crossing' ? gait : phase === 'leaving' ? run : null;
      age += dt;
      if (movingGait && age >= cueTime) {
        playCue(movingGait === run ? 'gallop' : 'hoof');
        cueTime += movingGait.footfall;
      }
      model.animate(phase, age, movingGait, reducedMotion);
    },
  };
}
