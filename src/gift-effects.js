import { Group, MathUtils, Mesh, Vector2 } from 'three';
import { createGiftToyTemplates } from './gift-toys.js';
import { groundY, presents, santaPresents, treeZ } from './layout.js';
import { packPose } from './checkpoint-pose.js';

const flightDuration = 1.05;
const paperDuration = 0.62;
const clearingRadius = 4.6;

export function createGiftEffects(scene, gifts, wraps, box, sphere, gold) {
  const templates = createGiftToyTemplates(box, sphere);
  scene.add(templates);
  const paper = new Group();
  paper.name = 'gift-wrapper-fragments';
  scene.add(paper);

  const fragmentsByGift = [...presents, ...santaPresents].map(({ size, height, wrap }) => {
    return Array.from({ length: 7 }, (_, piece) => {
      const lid = piece === 0;
      const ribbon = piece > 4;
      const fragment = new Mesh(box, ribbon ? gold : wraps[wrap]);
      const dimensions = lid ? [size, 0.06, size * 0.85]
        : ribbon ? [size * 0.13, 0.035, size * 0.53]
          : [size * 0.47, height * 0.58, 0.035];
      fragment.visible = false;
      paper.add(fragment);
      return { fragment, dimensions, angle: piece * Math.PI * 2 / 7 };
    });
  });
  const eruptions = new Map();
  const toys = new Set();

  function addToy(index, variant) {
    const template = templates.children[variant];
    const toy = template.clone();
    toy.userData.slot = index;
    toy.userData.variant = variant;
    toy.name = `gift-toy-${template.name}`;
    scene.add(toy);
    toys.add(toy);
    return toy;
  }

  function burst({ origin, direction, impact }, random = Math.random, fixedPose) {
    const index = impact.targetIndex;
    const toy = addToy(index, fixedPose?.[0] ?? Math.floor(random() * templates.children.length));
    const restHeight = toy.userData.restHeight;
    const launchHeight = Math.max(origin.y, groundY + restHeight);
    const angle = Math.atan2(direction.z, direction.x) + (random() - 0.5) * 0.8;
    const heading = new Vector2(Math.cos(angle), Math.sin(angle));
    const start = new Vector2(origin.x, origin.z - treeZ);
    const landing = start.clone().addScaledVector(heading, 3.45);
    // Place the landing within the clearing even if a previous reaction moved the box.
    landing.clampLength(0, clearingRadius);
    if (fixedPose) landing.set(fixedPose[1], fixedPose[2] - treeZ);
    const yaw = fixedPose?.[3] ?? (fixedPose ? 0 : -angle);

    gifts[index].visible = false;
    toy.position.set(origin.x, launchHeight, origin.z);
    toy.rotation.y = yaw;
    for (const { fragment, dimensions, angle: fragmentAngle } of fragmentsByGift[index]) {
      fragment.position.set(origin.x, launchHeight, origin.z);
      fragment.rotation.set(0, fragmentAngle, 0);
      fragment.scale.set(...dimensions);
      fragment.visible = true;
    }
    eruptions.set(index, { toy, origin, landing, launchHeight, yaw, age: 0 });
  }

  return {
    burst,
    addToy,
    capturePendingToys() {
      return Array.from(eruptions, ([slot, { toy, landing, yaw }]) => {
        const position = { x: landing.x, y: groundY + toy.userData.restHeight, z: treeZ + landing.y };
        const quaternion = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
        return [slot, toy.userData.variant, packPose(position, quaternion)];
      });
    },
    update(elapsed, onLand) {
      for (const [index, eruption] of eruptions) {
        eruption.age += elapsed;
        const { toy, origin, landing, launchHeight, yaw, age } = eruption;
        const progress = Math.min(age / flightDuration, 1);
        const lift = 6.8 * progress * (1 - progress);
        toy.position.set(
          MathUtils.lerp(origin.x, landing.x, progress),
          MathUtils.lerp(launchHeight, groundY + toy.userData.restHeight, progress) + lift,
          MathUtils.lerp(origin.z, treeZ + landing.y, progress),
        );
        if (progress === 1) {
          toy.rotation.set(0, yaw, 0);
          onLand?.(index, toy);
          eruptions.delete(index);
        } else {
          toy.rotation.set(2.7 * Math.sin(Math.PI * progress), yaw + progress * 2 * Math.PI, lift * 0.32);
        }

        const paperProgress = Math.min(age / paperDuration, 1);
        for (const [piece, { fragment, dimensions, angle }] of fragmentsByGift[index].entries()) {
          const radius = paperProgress * (0.78 + (piece % 3) * 0.22);
          fragment.visible = paperProgress < 1;
          fragment.position.set(
            origin.x + Math.cos(angle) * radius,
            MathUtils.lerp(launchHeight, groundY + 0.08, paperProgress)
              + (2.4 + (piece % 3) * 0.8) * paperProgress * (1 - paperProgress),
            origin.z + Math.sin(angle) * radius,
          );
          fragment.rotation.set(paperProgress * 4, angle + paperProgress * 3, paperProgress * 2);
          fragment.scale.set(...dimensions).multiplyScalar(Math.min(1, (1 - paperProgress) * 4));
        }
      }
    },
    clear() {
      for (const toy of toys) toy.removeFromParent();
      toys.clear();
      for (const [index, gift] of gifts.entries()) {
        gift.visible = true;
        for (const { fragment } of fragmentsByGift[index]) fragment.visible = false;
      }
      eruptions.clear();
    },
  };
}
