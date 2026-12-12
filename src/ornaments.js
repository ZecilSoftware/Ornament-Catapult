import * as THREE from 'three';
import { projectileRadius } from './layout.js';

function piece(geometry, color, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.24 }));
  mesh.position.set(x, y, z);
  return mesh;
}

function ball(radius, color, x, y, z) {
  return piece(new THREE.SphereGeometry(radius, 20, 12), color, x, y, z);
}

function relief(points, color, depth = 0.3, bevel = 0.035) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -depth / 2);
  return piece(geometry, color);
}

function lathe(profile, color) {
  return piece(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 28),
    color);
}

function ornament(name, capHeight, ...pieces) {
  const model = new THREE.Group();
  model.name = name;
  model.scale.setScalar(projectileRadius);
  model.add(...pieces);
  return { model, capAnchor: new THREE.Vector3(0, capHeight, 0) };
}

function frontOrnament(name, [capX, capY], ...pieces) {
  const variant = ornament(name, capY, ...pieces);
  variant.model.rotation.y = Math.PI / 4;
  variant.capAnchor.x = capX;
  return variant;
}

function snowflake() {
  const body = new THREE.Group();
  const arm = relief([
    [-0.09, 0], [-0.09, 0.48], [-0.36, 0.67], [-0.28, 0.79], [-0.09, 0.65],
    [-0.09, 0.96], [0.09, 0.96], [0.09, 0.65], [0.28, 0.79], [0.36, 0.67],
    [0.09, 0.48], [0.09, 0],
  ], 0xa8ebff, 0.19);
  for (let index = 0; index < 6; index += 1) {
    const branch = arm.clone();
    branch.rotation.z = index * Math.PI / 3;
    body.add(branch);
  }
  return body;
}

function candyCane() {
  const stripeCount = 12;
  const segmentsPerStripe = 4;
  const radialSegments = 10;
  const body = new THREE.Group();
  const points = [
    ...Array.from({ length: 7 }, (_, index) => new THREE.Vector3(-0.28, -0.76 + index * 0.21, 0)),
    ...Array.from({ length: 9 }, (_, index) => {
      const angle = Math.PI * (1 - (index + 1) / 9);
      return new THREE.Vector3(0.1 + 0.38 * Math.cos(angle), 0.5 + 0.38 * Math.sin(angle), 0);
    }),
  ];
  const path = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(path, stripeCount * segmentsPerStripe, 0.17, radialSegments);
  const mesh = piece(geometry, 0xffe8c7);
  const red = new THREE.MeshStandardMaterial({ color: 0xe82d47, roughness: 0.24 });
  geometry.clearGroups();
  const indicesPerStripe = segmentsPerStripe * radialSegments * 6;
  for (let stripe = 0; stripe < stripeCount; stripe += 1) {
    geometry.addGroup(stripe * indicesPerStripe, indicesPerStripe, stripe % 2);
  }
  mesh.material = [mesh.material, red];
  body.add(mesh, ball(0.17, 0xffe8c7, -0.28, -0.76, 0), ball(0.17, 0xe82d47, 0.48, 0.5, 0));
  return body;
}

function gift() {
  return [
    piece(new THREE.BoxGeometry(1.26, 1.24, 1.15), 0xc72355),
    piece(new THREE.BoxGeometry(0.26, 1.26, 1.17), 0xffd35d),
    piece(new THREE.BoxGeometry(1.28, 1.26, 0.26), 0xffd35d),
    ...[-1, 1].map((side) => {
      const loop = piece(new THREE.TorusGeometry(0.23, 0.055, 8, 16), 0xffd35d,
        side * 0.23, 0.78);
      loop.scale.y = 0.65;
      loop.rotation.z = side * 0.55;
      return loop;
    }),
  ];
}

function snowman() {
  const front = 0.37;
  const nose = piece(new THREE.ConeGeometry(0.1, 0.28, 12), 0xff792c, 0, 0.46, front);
  nose.rotation.x = Math.PI / 2;
  return [
    ball(0.59, 0xfff6e2, 0, -0.31, 0),
    ball(0.40, 0xfff6e2, 0, 0.44, 0),
    piece(new THREE.CylinderGeometry(0.43, 0.42, 0.13, 24), 0xe82d52, 0, 0.15),
    ball(0.055, 0x172934, -0.13, 0.56, front),
    ball(0.055, 0x172934, 0.13, 0.56, front),
    ball(0.075, 0x172934, 0, -0.32, 0.59),
    nose,
  ];
}

function gingerbread() {
  const cookie = relief([
    [-0.31, 0.28], [-0.41, 0.53], [-0.32, 0.8], [-0.14, 0.94], [0.14, 0.94],
    [0.32, 0.8], [0.41, 0.53], [0.31, 0.28], [0.80, 0.31], [0.86, 0.07],
    [0.48, -0.15], [0.38, -0.14], [0.54, -0.84], [0.26, -0.91], [0, -0.52],
    [-0.26, -0.91], [-0.54, -0.84], [-0.38, -0.14], [-0.48, -0.15], [-0.86, 0.07],
    [-0.8, 0.31],
  ], 0xca702e);
  const icing = 0xffefd1;
  return [
    cookie, ball(0.075, icing, -0.14, 0.64, 0.16), ball(0.075, icing, 0.14, 0.64, 0.16),
    ball(0.09, 0xffce44, 0, 0.04, 0.16), ball(0.09, 0xe7414c, 0, -0.25, 0.16),
  ];
}

function peppermint() {
  const radius = 0.87;
  return Array.from({ length: 12 }, (_, index) => {
    const start = index * Math.PI / 6;
    const points = [[0, 0]];
    for (let step = 1; step <= 6; step += 1) {
      const fraction = step / 6;
      const angle = start + (1 - fraction) * 0.67;
      points.push([radius * fraction * Math.cos(angle), radius * fraction * Math.sin(angle)]);
    }
    for (let step = 1; step <= 5; step += 1) {
      const angle = start + step * Math.PI / 30;
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
    for (let step = 5; step >= 1; step -= 1) {
      const fraction = step / 6;
      const angle = start + Math.PI / 6 + (1 - fraction) * 0.67;
      points.push([radius * fraction * Math.cos(angle), radius * fraction * Math.sin(angle)]);
    }
    return relief(points, index % 2 === 0 ? 0xfff0d3 : 0xf12a53, 0.42, 0);
  });
}

function pinecone() {
  const scales = [];
  const tiers = [
    { y: -0.57, radius: 0.36, size: 0.29, count: 6 },
    { y: -0.23, radius: 0.52, size: 0.29, count: 8 },
    { y: 0.12, radius: 0.50, size: 0.27, count: 8 },
    { y: 0.45, radius: 0.37, size: 0.25, count: 6 },
    { y: 0.71, radius: 0.20, size: 0.20, count: 5 },
  ];
  const scale = ball(1, 0xaf643d);
  const pale = new THREE.MeshStandardMaterial({ color: 0xde9d60, roughness: 0.35 });
  tiers.forEach(({ y, radius, size, count }, tier) => {
    for (let index = 0; index < count; index += 1) {
      const angle = (index + tier / 2) * Math.PI * 2 / count;
      const plate = scale.clone();
      plate.material = tier % 2 === 0 ? scale.material : pale;
      plate.position.set(radius * Math.sin(angle), y, radius * Math.cos(angle));
      plate.scale.set(size, size * 1.22, size * 0.55);
      plate.rotation.set(0.38, angle, 0, 'YXZ');
      scales.push(plate);
    }
  });
  return [ball(0.61, 0x754332), ...scales];
}

export function createLauncherOrnaments() {
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = Math.PI / 2 + index * Math.PI / 5;
    const radius = index % 2 === 0 ? 1 : 0.44;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  const hat = piece(new THREE.ConeGeometry(0.6, 1.35, 24), 0xf32841, 0.03, 0.11);
  hat.rotation.z = -0.27;
  const variants = [
    ornament('Round bauble', 1, ball(1, 0xf34852)),
    ornament('Faceted globe', 0.85065, piece(new THREE.IcosahedronGeometry(1, 0), 0xffbb38)),
    ornament('Diamond', 1, piece(new THREE.OctahedronGeometry(1), 0x47d5eb)),
    ornament('Wreath', 1, piece(new THREE.TorusGeometry(0.73, 0.27, 12, 32), 0x4fda83)),
    ornament('Cube', 0.575, piece(new THREE.BoxGeometry(1.15, 1.15, 1.15), 0x9b6afd)),
    ornament('Drop', 1, lathe([
      [0, -1], [0.68, -0.6], [1, 0], [0.85, 0.52], [0.32, 0.87], [0, 1],
    ], 0xf965aa)),
    frontOrnament('Star', [0, 1], relief(points, 0xffcf43)),
    frontOrnament('Snowflake', [0, 1], snowflake()),
    frontOrnament('Candy cane', [0.1, 1], candyCane()),
    ornament('Bell', 0.82, lathe([
      [0, -0.56], [0.86, -0.56], [0.91, -0.43], [0.68, -0.35],
      [0.53, 0.43], [0.34, 0.75], [0.14, 0.82], [0, 0.82],
    ], 0xffae35), ball(0.19, 0xd88633, 0, -0.63)),
    ornament('Gift', 0.93, ...gift()),
    frontOrnament('Snowman', [0, 0.84], ...snowman()),
    frontOrnament('Christmas tree', [0, 1], relief([
      [0, 1], [0.48, 0.40], [0.28, 0.40], [0.67, -0.05], [0.43, -0.05],
      [0.84, -0.61], [0.21, -0.61], [0.21, -0.89], [-0.21, -0.89],
      [-0.21, -0.61], [-0.84, -0.61], [-0.43, -0.05], [-0.67, -0.05],
      [-0.28, 0.40], [-0.48, 0.40],
    ], 0x1fa75c), ball(0.12, 0xffc448, -0.27, -0.32, 0.18),
    ball(0.11, 0xf64d64, 0.13, 0.18, 0.18), ball(0.12, 0x90effa, 0.42, -0.38, 0.18)),
    frontOrnament('Gingerbread', [0, 0.94], ...gingerbread()),
    frontOrnament('Peppermint', [0, 0.87], ...peppermint()),
    ornament('Striped bauble', 1, ball(1, 0x164591),
      ...[-0.52, 0, 0.52].map((y) => {
        const band = piece(new THREE.TorusGeometry(Math.sqrt(1 - y * y), 0.07, 8, 28),
          0xffcf4e, 0, y);
        band.rotation.x = Math.PI / 2;
        return band;
      })),
    ornament('Pinecone', 0.94, ...pinecone()),
    frontOrnament('Mitten', [0, 0.84], relief([
      [-0.37, 0.63], [-0.20, 0.79], [0.18, 0.84], [0.44, 0.68], [0.56, 0.42],
      [0.51, -0.15], [0.32, -0.84], [-0.31, -0.84], [-0.44, -0.39], [-0.79, -0.02],
      [-0.83, 0.23], [-0.61, 0.31], [-0.35, 0.12],
    ], 0x9756eb), piece(new THREE.BoxGeometry(0.73, 0.28, 0.43), 0xffeac9, 0, -0.70)),
    frontOrnament('Santa hat', [0.21, 0.97], hat,
      piece(new THREE.CylinderGeometry(0.62, 0.68, 0.23, 24), 0xfff2db, -0.14, -0.55),
      ball(0.24, 0xfff2db, 0.21, 0.74)),
    frontOrnament('Heart', [0, 0.58], relief([
      [0, 0.51], [0.22, 0.77], [0.56, 0.80], [0.80, 0.65], [0.92, 0.38],
      [0.86, 0.08], [0.65, -0.25], [0, -0.91], [-0.65, -0.25], [-0.86, 0.08],
      [-0.92, 0.38], [-0.80, 0.65], [-0.56, 0.80], [-0.22, 0.77],
    ], 0xff4279)),
  ];

  const goldShell = ball(1, 0xffbc35);
  goldShell.material.metalness = 0.45;
  const goldRim = piece(new THREE.TorusGeometry(0.98, 0.065, 8, 28), 0xffe399);
  const heavyGold = ornament('Super Bauble', 1, goldShell, goldRim);

  const iceShell = ball(1, 0x79d8ff);
  iceShell.material.roughness = 0.2;
  const iceShot = ornament('Ice bauble', 1, iceShell,
    piece(new THREE.TorusGeometry(0.965, 0.09, 8, 28), 0xe6fcff),
    piece(new THREE.TorusGeometry(0.965, 0.09, 8, 28), 0xb8f0ff));
  iceShot.model.children.at(-1).rotation.x = Math.PI / 2;

  const templates = new THREE.Group();
  templates.visible = false;
  const cap = piece(new THREE.CylinderGeometry(0.072, 0.085, 0.09, 10), 0xffcf68);
  cap.name = 'ornament-cap';
  templates.add(...variants.map(({ model }) => model), heavyGold.model, iceShot.model, cap);
  const models = [...variants, heavyGold, iceShot];

  return {
    templates,
    loadOrnament(heavyShot = false, freezeShot = false, variant) {
      const selected = models[variant] ??
        (freezeShot ? iceShot : heavyShot ? heavyGold : variants[Math.floor(Math.random() * variants.length)]);
      const { model, capAnchor } = selected;
      const ornament = new THREE.Group();
      ornament.name = 'launcher-projectile';
      ornament.userData.variant = models.indexOf(selected);
      const ornamentCap = cap.clone();
      ornamentCap.position.copy(capAnchor).applyQuaternion(model.quaternion).multiplyScalar(projectileRadius);
      ornament.add(model.clone(), ornamentCap);
      return ornament;
    },
  };
}
