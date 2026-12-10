import { Body, Cylinder, Plane, Sphere, Vec3, World } from 'cannon-es';
import { groundY, launchOrigin, projectileRadius, treeLayers, treeZ, trunk } from './layout.js';

export function createRoundPhysics() {
  const world = new World({ gravity: new Vec3(0, -9.81, 0) });
  world.defaultContactMaterial.restitution = 0.24;

  const ground = new Body({ shape: new Plane(), position: new Vec3(0, groundY, 0) });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);

  const tree = new Body({ position: new Vec3(0, 0, treeZ) });
  tree.addShape(new Cylinder(trunk.radius, trunk.radius, trunk.height, 12),
    new Vec3(0, trunk.height / 2, 0));
  for (const { radius, bottom, height, tipRadius } of treeLayers) {
    // A narrow top keeps the convex collider's top face well defined.
    tree.addShape(new Cylinder(tipRadius, radius, height, 12),
      new Vec3(0, bottom + height / 2, 0));
  }
  world.addBody(tree);

  const projectile = new Body({
    mass: 0.5,
    shape: new Sphere(projectileRadius),
    position: new Vec3(launchOrigin.x, launchOrigin.y, launchOrigin.z),
  });

  let hit = false;
  let pendingImpact;
  projectile.addEventListener('collide', ({ body, contact }) => {
    if (body !== tree || hit) return;
    hit = true;
    const offset = contact.bi === projectile ? contact.ri : contact.rj;
    const { x, y, z } = projectile.position.vadd(offset);
    pendingImpact = {
      source: 'projectile',
      target: 'tree',
      point: { x, y, z },
      speed: Math.abs(contact.getImpactVelocityAlongNormal()),
    };
  });

  return {
    projectile,
    launch({ x, y, z }, position = launchOrigin) {
      projectile.position.copy(position);
      projectile.velocity.set(x, y, z);
      world.addBody(projectile);
    },
    step(elapsed) {
      world.step(1 / 60, elapsed, 5);
      const impact = pendingImpact;
      pendingImpact = undefined;
      return impact;
    },
  };
}
