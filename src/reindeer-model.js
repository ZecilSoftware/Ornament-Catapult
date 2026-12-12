import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three';

export function buildReindeer(scene, sphere, gold) {
  const root = new Group();
  root.name = 'reindeer';
  root.visible = false;
  const pose = new Group();
  root.add(pose);
  scene.add(root);

  const material = (color, roughness = 0.66) => new MeshStandardMaterial({ color, roughness });
  const coat = material(0xa6502b);
  const chest = material(0xffc98e);
  const hooves = material(0x292030, 0.41);
  const antler = material(0xefc995);
  const nose = material(0xe83942, 0.3);
  const scarf = material(0x087a69, 0.8);
  const white = material(0xfff2dd);
  const targetRed = new MeshBasicMaterial({ color: 0xd31036 });
  const targetCream = new MeshBasicMaterial({ color: 0xfff4d0 });
  const cylinder = new CylinderGeometry(1, 1, 1, 16);
  const up = new Vector3(0, 1, 0);

  function mesh(parent, geometry, surface, x, y, z, width, height, depth) {
    const part = new Mesh(geometry, surface);
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    parent.add(part);
    return part;
  }

  function ball(parent, surface, x, y, z, width, height, depth) {
    return mesh(parent, sphere, surface, x, y, z, width, height, depth);
  }

  function tine(parent, start, end, radius) {
    const tip = new Vector3(...end);
    const base = new Vector3(...start);
    const axis = tip.clone().sub(base);
    const midpoint = base.lerp(tip, 0.5);
    const stem = mesh(parent, cylinder, antler, ...midpoint, radius, axis.length(), radius);
    stem.quaternion.setFromUnitVectors(up, axis.normalize());
    ball(parent, antler, ...tip, radius, radius, radius);
  }

  ball(pose, coat, 0, 1.27, 0, 0.9, 0.47, 0.41);
  ball(pose, chest, 0.6, 1.36, 0, 0.3, 0.39, 0.33);
  ball(pose, coat, -0.88, 1.57, 0, 0.23, 0.095, 0.11).rotation.z = -0.5;
  const neck = new Group();
  neck.position.set(0.6, 1.32, 0);
  pose.add(neck);
  ball(neck, coat, 0.05, 0.37, 0, 0.32, 0.55, 0.28).rotation.z = -0.32;
  ball(neck, scarf, 0.16, 0.55, 0, 0.29, 0.11, 0.29).rotation.z = -0.31;
  ball(neck, scarf, -0.08, 0.40, 0.19, 0.11, 0.22, 0.055).rotation.z = -0.44;

  const bells = new Group();
  bells.name = 'reindeer-worn-bells';
  bells.position.set(0.39, 0.42, 0);
  bells.rotation.y = Math.PI / 2;
  neck.add(bells);
  ball(bells, hooves, 0, 0.085, 0, 0.24, 0.055, 0.051);
  for (const x of [-0.15, 0, 0.15]) {
    const y = x === 0 ? -0.047 : 0;
    ball(bells, gold, x, y, 0, 0.094, 0.102, 0.094);
    ball(bells, hooves, x, y - 0.036, 0.081, 0.045, 0.014, 0.015);
  }

  const head = new Group();
  head.position.set(0.11, 0.62, 0);
  neck.add(head);
  const carryMount = new Group();
  carryMount.position.set(0.52, -0.18, 0);
  carryMount.rotation.y = Math.PI / 2;
  head.add(carryMount);
  ball(head, coat, 0.2, 0.15, 0, 0.36, 0.3, 0.28);
  ball(head, chest, 0.45, 0.025, 0, 0.27, 0.17, 0.22);
  ball(head, nose, 0.68, 0.09, 0, 0.12, 0.092, 0.128);
  const mouth = ball(head, hooves, 0.52, -0.105, 0, 0.13, 0.07, 0.16);

  const targets = [];
  const legs = [];
  for (const side of [-1, 1]) {
    ball(head, coat, -0.031, 0.26, 0.31 * side, 0.18, 0.078, 0.16).rotation.y = 0.42 * side;
    ball(head, chest, 0.037, 0.29, 0.382 * side, 0.118, 0.044, 0.085);
    ball(head, white, 0.33, 0.22, 0.217 * side, 0.103, 0.108, 0.055);
    ball(head, hooves, 0.36, 0.225, 0.26 * side, 0.048, 0.061, 0.023);
    ball(head, white, 0.378, 0.248, 0.279 * side, 0.014, 0.014, 0.009);
    const antlerBase = [0.07, 0.36, side * 0.145];
    const antlerFork = [-0.14, 0.67, side * 0.234];
    tine(head, antlerBase, antlerFork, 0.048);
    tine(head, antlerFork, [-0.26, 0.9, side * 0.29], 0.039);
    tine(head, antlerFork, [0.04, 0.85, side * 0.32], 0.034);
    tine(head, [-0.02, 0.49, side * 0.18], [0.16, 0.64, side * 0.24], 0.028);

    for (const x of [-0.57, 0.57]) {
      const hip = new Group();
      hip.position.set(x, 1.08, 0.263 * side);
      pose.add(hip);
      ball(hip, coat, -0.024, -0.21, 0, 0.137, 0.35, 0.117);
      ball(hip, coat, -0.065, -0.63, 0, 0.083, 0.275, 0.083).rotation.z = -0.09;
      ball(hip, hooves, -0.022, -0.968, 0, 0.128, 0.112, 0.105);
      legs.push(hip);
    }

    const target = new Group();
    target.name = 'reindeer-target';
    target.position.set(-0.12, 1.29, side * 0.42);
    target.rotation.x = side * Math.PI / 2;
    pose.add(target);
    targets.push(target);
    for (const [index, radius] of [0.35, 0.294, 0.208, 0.127].entries()) {
      const surface = index % 2 === 0 ? targetCream : targetRed;
      mesh(target, cylinder, surface, 0, index * 0.013, 0, radius, 0.027, radius);
    }
  }

  return {
    root,
    bells,
    carryMount,
    dropBells() {
      const loose = bells.clone();
      loose.name = 'reindeer-loose-bells';
      bells.getWorldPosition(loose.position);
      bells.getWorldQuaternion(loose.quaternion);
      bells.visible = false;
      scene.add(loose);
      return loose;
    },
    animate(phase, age, gait, reducedMotion, dip = 0) {
      const strength = reducedMotion ? 0.42 : 1;
      const cycle = gait ? age / (gait.footfall * 4) : 0;
      for (const [index, leg] of legs.entries()) {
        leg.rotation.z = gait ? Math.sin((cycle + gait.phases[index]) * Math.PI * 2) * gait.stride * strength : 0;
      }
      const laughing = phase === 'laugh';
      const flinch = phase === 'hit' ? Math.sin(Math.min(1, age / 0.38) * Math.PI) : 0;
      const chuckle = laughing ? Math.sin(age * 27) ** 2 : 0;
      pose.position.y = (gait ? Math.abs(Math.sin(cycle * Math.PI * 2)) * gait.stride * 0.14 : 0.07 * chuckle) * strength;
      pose.rotation.z = flinch * 0.24 * strength;
      head.rotation.z = (laughing ? 0.25 + 0.10 * chuckle : flinch * 0.36) * strength;
      neck.position.y = 1.32 - dip * 0.6;
      neck.rotation.z = -1.25 * dip;
      mouth.visible = laughing || phase === 'hit' || phase === 'pickup';
      for (const target of targets) target.visible = phase === 'crossing' || phase === 'fetching';
    },
  };
}
