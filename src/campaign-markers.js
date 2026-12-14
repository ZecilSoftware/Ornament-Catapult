import {
  BufferGeometry, CanvasTexture, Group, LineLoop, LineBasicMaterial, Mesh, MeshBasicMaterial, PlaneGeometry,
  SRGBColorSpace, Vector3,
} from 'three';
import { bellDropLane, groundY, parkingMarkerRadius, presents, santaPresents, sideTrees } from './layout.js';

function createChristmasRug([x, z, halfWidth, halfDepth]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f7d489';
  context.fillRect(0, 0, 256, 256);
  context.fillStyle = '#174b38';
  context.fillRect(4, 12, 248, 232);
  context.fillStyle = '#f7d489';
  context.fillRect(21, 27, 214, 202);
  context.fillStyle = '#a1192f';
  context.fillRect(26, 32, 204, 192);
  for (let column = 3; column < 256; column += 8) {
    context.clearRect(column, 0, 3, 12);
    context.clearRect(column, 244, 3, 12);
  }

  context.translate(128, 128);
  context.strokeStyle = '#fff3d0';
  context.lineWidth = 7;
  context.lineCap = 'round';
  for (let arm = 0; arm < 6; arm += 1) {
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, -64);
    context.moveTo(-17, -51);
    context.lineTo(0, -37);
    context.lineTo(17, -51);
    context.stroke();
    context.rotate(Math.PI / 3);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const rug = new Mesh(
    new PlaneGeometry(halfWidth * 2, halfDepth * 2),
    new MeshBasicMaterial({ map: texture, alphaTest: 0.5 }),
  );
  rug.name = 'christmas-rug';
  rug.position.set(x, groundY + 0.025, z);
  rug.rotation.x = -Math.PI / 2;
  return rug;
}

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

  for (const slot of setup.parking?.gifts ?? []) giftMarkers.set(slot, circle(presents[slot], parkingMarkerRadius));
  if (setup.santa) {
    for (const gift of santaPresents) deliveryMarkers.push(circle(gift, 0.52));
  }
  for (const index of setup.markedTrees ?? []) circle(sideTrees[index], 1);
  const aimMarker = circle({ x: 0, z: 0 }, 0.85);
  aimMarker.visible = false;
  const rug = setup.parking?.rug ? createChristmasRug(setup.parking.patch) : undefined;
  if (rug) group.add(rug);
  else if (setup.parking) rectangle(...setup.parking.patch);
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
      if (rug) {
        rug.geometry.dispose();
        rug.material.map.dispose();
        rug.material.dispose();
      }
    },
  };
}
