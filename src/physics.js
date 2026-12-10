import { Body, Box, Cylinder, Plane, PointToPointConstraint, Quaternion, RaycastResult, Sphere, Vec3, World } from 'cannon-es';
import {
  decorations, groundY, launchOrigin, presents, projectileRadius, treeLayers, treeScale, treeStar, treeZ, trunk,
} from './layout.js';

const fixedStep = 1 / 60;
const maxSubsteps = 5;
const hangerBreakForce = 8;
const minimumSecondarySpeed = 0.75;
const treeGroup = 1;
const projectileGroup = 2;
const propGroup = 4;
const groundGroup = 8;

function contactPoint(body, contact) {
  const offset = contact.bi === body ? contact.ri : contact.rj;
  const { x, y, z } = body.position.vadd(offset);
  return { x, y, z };
}

export function createRoundPhysics() {
  const world = new World({ gravity: new Vec3(0, -9.81, 0) });
  world.solver.iterations = 16;
  world.defaultContactMaterial.restitution = 0.24;

  const ground = new Body({
    shape: new Plane(),
    position: new Vec3(0, groundY, 0),
    collisionFilterGroup: groundGroup,
  });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);

  const tree = new Body({
    position: new Vec3(0, 0, treeZ),
    collisionFilterGroup: treeGroup,
    collisionFilterMask: projectileGroup,
  });
  tree.addShape(new Cylinder(trunk.radius, trunk.radius * 1.18, trunk.height, 12),
    new Vec3(0, trunk.height / 2, 0));
  world.addBody(tree);

  const branches = treeLayers.map(({ radius, bottom, height, tipRadius }, index) => {
    const body = new Body({
      mass: 4 - index,
      position: new Vec3(0, bottom, treeZ),
      collisionFilterGroup: treeGroup,
      collisionFilterMask: projectileGroup,
    });
    body.addShape(new Cylinder(tipRadius, radius, height, 12), new Vec3(0, height / 2, 0));
    if (index === treeLayers.length - 1) {
      const { position, points, outerRadius, depth, bevel, yaw } = treeStar;
      // The prism connects the star's outer tips and includes the bevel.
      const starRadius = (outerRadius + Math.SQRT2 * bevel) * treeScale;
      const thickness = (depth + 2 * bevel) * treeScale;
      const orientation = new Quaternion().setFromEuler(-Math.PI / 2, yaw, 0, 'YXZ');
      body.addShape(new Cylinder(starRadius, starRadius, thickness, points),
        new Vec3(position.x, position.y - bottom, position.z), orientation);
    }
    world.addBody(body);
    world.addConstraint(new PointToPointConstraint(tree, new Vec3(0, bottom, 0), body, new Vec3()));
    return body;
  });

  const branchIndices = new Map(branches.map((body, index) => [body, index]));
  const ornaments = decorations.map(({ branch, position, anchor, radius }) => {
    const body = new Body({
      mass: 0.24,
      position: new Vec3(position.x, position.y, treeZ + position.z),
      shape: new Sphere(radius),
      angularDamping: 0.45,
      collisionFilterGroup: propGroup,
      collisionFilterMask: projectileGroup | propGroup | groundGroup,
    });
    const hanger = new PointToPointConstraint(
      branches[branch], new Vec3(anchor.x, anchor.y - treeLayers[branch].bottom, anchor.z),
      body, new Vec3(anchor.x - position.x, anchor.y - position.y, anchor.z - position.z),
    );
    world.addBody(body);
    world.addConstraint(hanger);
    return { body, hanger, branch };
  });

  const gifts = presents.map(({ x, z, size, angle, height }) => {
    const body = new Body({
      mass: 0.65 + size,
      position: new Vec3(x, groundY + height / 2, z),
      shape: new Box(new Vec3(size / 2, height / 2, size * 0.42)),
      collisionFilterGroup: propGroup,
      collisionFilterMask: projectileGroup | propGroup | groundGroup,
    });
    body.quaternion.setFromEuler(0, angle, 0);
    world.addBody(body);
    return body;
  });

  const reactionBodies = [...branches, ...ornaments.map(({ body }) => body), ...gifts];
  for (const body of reactionBodies) {
    // Keep the layout pose through flight. Only the first tree contact wakes the scene.
    body.allowSleep = false;
    body.sleep();
  }

  const projectile = new Body({
    mass: 0.5,
    shape: new Sphere(projectileRadius),
    position: new Vec3(launchOrigin.x, launchOrigin.y, launchOrigin.z),
    collisionFilterGroup: projectileGroup,
  });

  const previewPosition = new Vec3();
  const previewVelocity = new Vec3();
  const segmentStart = new Vec3();
  const gravityStep = world.gravity.scale(fixedStep);
  const dampingStep = (1 - projectile.linearDamping) ** fixedStep;
  const previewHit = new RaycastResult();
  const rayOptions = {
    collisionFilterGroup: projectileGroup,
    collisionFilterMask: treeGroup | propGroup,
    skipBackfaces: true,
  };

  function traceAim(position, velocity, segments) {
    if (position.y < groundY) return 0;
    previewPosition.copy(position);
    previewVelocity.copy(velocity);
    let count = 0;
    for (let offset = 0; offset < segments.length; offset += 6) {
      segmentStart.copy(previewPosition);
      // Sample every third physics step, using the same damping and integration order as cannon-es.
      for (let step = 0; step < 3; step += 1) {
        previewVelocity.scale(dampingStep, previewVelocity);
        previewVelocity.vadd(gravityStep, previewVelocity);
        previewPosition.addScaledVector(fixedStep, previewVelocity, previewPosition);
      }
      // Clip to the infinite snow plane before querying the bounded scene colliders.
      const hitsGround = previewPosition.y < groundY;
      if (hitsGround) {
        const fraction = (segmentStart.y - groundY) / (segmentStart.y - previewPosition.y);
        segmentStart.lerp(previewPosition, fraction, previewPosition);
      }
      const hit = world.raycastClosest(segmentStart, previewPosition, rayOptions, previewHit);
      const end = hit ? previewHit.hitPointWorld : previewPosition;
      segments[offset] = segmentStart.x;
      segments[offset + 1] = segmentStart.y;
      segments[offset + 2] = segmentStart.z;
      segments[offset + 3] = end.x;
      segments[offset + 4] = end.y;
      segments[offset + 5] = end.z;
      count += 1;
      if (hit || hitsGround) break;
    }
    return count;
  }

  const roles = new Map([[ground, { role: 'ground', index: null }], [projectile, { role: 'projectile', index: null }]]);
  const ornamentsByBody = new Map(ornaments.map((ornament, index) => {
    roles.set(ornament.body, { role: 'decoration', index });
    return [ornament.body, ornament];
  }));
  gifts.forEach((body, index) => roles.set(body, { role: 'present', index }));

  let accumulated = 0;
  let treeHit;
  let pendingHit;
  let attachment;
  let secondaryImpacts = [];
  const reportedPairs = new Set();

  projectile.addEventListener('collide', ({ body, contact }) => {
    if (treeHit || pendingHit) return;
    const branchIndex = branchIndices.get(body) ?? ornamentsByBody.get(body)?.branch;
    if (body !== tree && branchIndex === undefined) return;
    // The collide event runs before the solver, so this contact can transfer its impulse.
    for (const reactionBody of reactionBodies) reactionBody.wakeUp();
    const attachmentBody = branchIndex === undefined ? tree : branches[branchIndex];
    pendingHit = {
      body,
      attachment: {
        position: attachmentBody.pointToLocalFrame(projectile.position),
        quaternion: attachmentBody.quaternion.conjugate().mult(projectile.quaternion),
      },
      position: projectile.position.clone(),
      quaternion: projectile.quaternion.clone(),
      impact: {
        source: 'projectile',
        target: 'tree',
        point: contactPoint(projectile, contact),
        speed: Math.abs(contact.getImpactVelocityAlongNormal()),
        branchIndex: branchIndex ?? null,
      },
    };
  });

  function recordSecondary(source, { body: target, contact }) {
    // A contact can have several equations and both props can receive the same event.
    const speed = contact.getImpactVelocityAlongNormal();
    if (!treeHit || speed < minimumSecondarySpeed || !roles.has(target) || target === projectile) return;
    const key = source.id < target.id ? `${source.id}:${target.id}` : `${target.id}:${source.id}`;
    if (reportedPairs.has(key)) return;
    reportedPairs.add(key);
    const from = roles.get(source);
    const to = roles.get(target);
    secondaryImpacts.push({
      source: from.role,
      sourceIndex: from.index,
      target: to.role,
      targetIndex: to.index,
      point: contactPoint(target === ground ? ground : source, contact),
      speed,
      branchIndex: null,
    });
  }

  for (const ornament of ornaments) {
    ornament.body.addEventListener('collide', (event) => {
      if (!ornament.hanger) recordSecondary(ornament.body, event);
    });
  }
  for (const gift of gifts) {
    gift.addEventListener('collide', (event) => recordSecondary(gift, event));
  }

  const up = new Vec3(0, 1, 0);
  const branchUp = new Vec3();
  const restoringTorque = new Vec3();

  function simulateStep() {
    for (const branch of branches) {
      branch.quaternion.vmult(up, branchUp);
      branchUp.cross(up, restoringTorque);
      branch.torque.set(
        restoringTorque.x * 185 - branch.angularVelocity.x * 14,
        -branch.quaternion.y * 190 - branch.angularVelocity.y * 24,
        restoringTorque.z * 185 - branch.angularVelocity.z * 14,
      );
    }

    reportedPairs.clear();
    world.step(fixedStep);
    if (!pendingHit && !treeHit) return;

    for (const ornament of ornaments) {
      const { hanger } = ornament;
      if (!hanger) continue;
      const tension = Math.hypot(hanger.equationX.multiplier, hanger.equationY.multiplier, hanger.equationZ.multiplier);
      if (tension < hangerBreakForce && pendingHit?.body !== ornament.body) continue;
      world.removeConstraint(hanger);
      ornament.hanger = null;
    }

    if (pendingHit) {
      const { body, position, quaternion, impact } = pendingHit;
      if (body === tree) {
        // The rigid trunk passes a short, off-center jolt to the lowest tier.
        const offset = new Vec3(impact.point.x, 0.65, impact.point.z - treeZ);
        branches[0].applyImpulse(new Vec3(-offset.x, 0, -offset.z).scale(impact.speed * 0.4), offset);
      }
      world.removeBody(projectile);
      projectile.position.copy(position);
      projectile.quaternion.copy(quaternion);
      attachment = pendingHit.attachment;
      treeHit = impact;
      pendingHit = undefined;
    }
  }

  return {
    traceAim,
    branches,
    ornaments,
    gifts,
    projectile,
    get attachment() {
      return attachment;
    },
    launch({ x, y, z }, position = launchOrigin) {
      projectile.position.copy(position);
      projectile.velocity.set(x, y, z);
      world.addBody(projectile);
    },
    step(elapsed) {
      const previousHit = treeHit;
      accumulated += Math.min(elapsed, maxSubsteps * fixedStep);
      while (accumulated + 1e-9 >= fixedStep) {
        accumulated -= fixedStep;
        simulateStep();
      }
      if (!previousHit) return treeHit;
    },
    drainSecondaryImpacts() {
      const impacts = secondaryImpacts;
      secondaryImpacts = [];
      return impacts;
    },
  };
}
