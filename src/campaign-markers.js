import { BufferGeometry, Group, LineLoop, LineBasicMaterial, Vector3 } from 'three';
import { bellDropLane, groundY, presents, santaPresents, sideTrees } from './layout.js';

export function createCampaignMarkers(scene, setup) {
  const group = new Group();
  group.name = 'campaign-markers';
  scene.add(group);
  const material = new LineBasicMaterial({ color: 0x047b85, depthWrite: false });
  const giftMarkers = new Map();
  const deliveryMarkers = [];
  const geometries = [];

  function outline(points, x, y, z) {
    const geometry = new BufferGeometry().setFromPoints(points);
    geometries.push(geometry);
    const line = new LineLoop(geometry, material);
    line.position.set(x, y, z);
    group.add(line);
    return line;
  }

  function rectangle(x, z, width, depth) {
    outline([
      new Vector3(-width, 0, -depth), new Vector3(-width, 0, depth),
      new Vector3(width, 0, depth), new Vector3(width, 0, -depth),
    ], x, groundY + 0.055, z);
  }

  function circle({ x, z }, radius) {
    const points = Array.from({ length: 32 }, (_, index) => {
      const angle = index * Math.PI / 16;
      return new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    });
    return outline(points, x, groundY + 0.065, z);
  }

  for (const slot of setup.parking?.gifts ?? []) giftMarkers.set(slot, circle(presents[slot], 0.55));
  if (setup.santa) {
    for (const gift of santaPresents) deliveryMarkers.push(circle(gift, 0.52));
  }
  for (const index of setup.markedTrees ?? []) circle(sideTrees[index], 1);
  const aimMarker = circle({ x: 0, z: 0 }, 0.85);
  aimMarker.visible = false;
  if (setup.parking) rectangle(...setup.parking.patch);
  if (setup.reindeer?.marked) {
    const { x, z, halfWidth, halfDepth } = bellDropLane;
    rectangle(x, z, halfWidth, halfDepth);
  }

  return {
    update(round, toys, target) {
      const position = target?.kind === 'grove' ? sideTrees[target.index]
        : target?.kind === 'gift' ? round.gifts[target.index].position : undefined;
      aimMarker.visible = Boolean(position);
      if (position) {
        aimMarker.position.x = position.x;
        aimMarker.position.z = position.z;
      }
      for (const [index, marker] of deliveryMarkers.entries()) {
        const body = round.extraGifts[index];
        marker.visible = Boolean(body.world);
        marker.position.x = body.position.x;
        marker.position.z = body.position.z;
      }
      for (const [slot, marker] of giftMarkers) {
        const toy = toys.get(slot);
        const body = toy ?? round.gifts[slot];
        marker.visible = Boolean(body.world);
        marker.position.x = body.position.x;
        marker.position.z = body.position.z;
      }
    },
    dispose() {
      group.removeFromParent();
      material.dispose();
      geometries.forEach((geometry) => geometry.dispose());
    },
  };
}
