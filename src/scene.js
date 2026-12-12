import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGiftEffects } from './gift-effects.js';
import { buildSanta } from './santa-model.js';
import { createImpactEffects } from './impact-effects.js';
import {
  canopyProfile, canopyScallop, decorations as decorationLayout, evergreenTier, groundY, launchOrigin, presents,
  projectileRadius, santaDecorations, santaPresents, sideTrees, sideTreeTrunk, slingshot as slingshotLayout,
  slingshotHeightScale, treeLayers, treeScale, treeStar, treeZ, trunk,
} from './layout.js';
import { createFraming } from './framing.js';
import { createLauncherOrnaments } from './ornaments.js';
import { addParticleSoftening } from './particle-softening.js';

const { PI } = Math;
const tau = 2 * PI;

function standard(color, options) {
  return new THREE.MeshStandardMaterial({ color, ...options });
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function group(parent, { x = 0, y = 0, z = 0 } = {}) {
  const object = new THREE.Group();
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function beam(parent, start, end, startRadius, endRadius, material) {
  const a = new THREE.Vector3().copy(start);
  const axis = new THREE.Vector3().subVectors(end, start);
  const object = mesh(parent,
    new THREE.CylinderGeometry(endRadius, startRadius, axis.length(), 12), material);
  object.position.copy(a).addScaledVector(axis, 0.5);
  object.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis.normalize());
  return object;
}

function bauble(parent, position, radius, material, trim, sphere, striped) {
  const ornament = group(parent, position);
  mesh(ornament, sphere, material).scale.setScalar(radius);
  mesh(ornament, new THREE.CylinderGeometry(radius * 0.27, radius * 0.31, radius * 0.24, 12),
    trim, 0, radius, 0);
  if (striped) {
    const stripe = mesh(ornament, new THREE.TorusGeometry(radius * 0.968, radius * 0.032, 6, 32),
      trim, 0, 0, 0);
    stripe.rotation.set(PI / 2, 0, 0.25);
  }
  return ornament;
}

function radialTexture(core = 0) {
  const size = 32;
  const values = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const radius = Math.hypot((2 * x + 1) / size - 1, (2 * y + 1) / size - 1);
      const fade = THREE.MathUtils.clamp((1 - radius) / (1 - core), 0, 1);
      values[4 * (y * size + x) + 3] = Math.round(255 * fade ** 2);
    }
  }
  const texture = new THREE.DataTexture(values, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function shadow(parent, map, x, z, width, depth, opacity) {
  const object = mesh(parent, new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({
    color: 0x597698, map, transparent: true, opacity, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -2,
  }), x, groundY + 0.004, z);
  object.rotation.x = -PI / 2;
}

function canopyGeometry(radius, height, phase) {
  const geometry = new THREE.LatheGeometry(
    canopyProfile.map(([r, y]) => new THREE.Vector2(r * radius, y * height)), 54,
  );
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const angle = Math.atan2(x, z) + phase;
    const scallop = Math.cos(angle * 9);
    const strength = (1 - y / height) ** 3 * Math.min(1, Math.hypot(x, z) / radius);
    const radialScale = 1 + scallop * strength * canopyScallop.radius;
    positions.setXYZ(index, x * radialScale, y + scallop * strength * canopyScallop.height, z * radialScale);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function starGeometry() {
  const shape = new THREE.Shape();
  const { points, outerRadius, innerRadius, depth, bevel } = treeStar;
  for (let index = 0; index < points * 2; index += 1) {
    const angle = PI / 2 + index * PI / points;
    const radius = index % 2 === 0 ? outerRadius : innerRadius;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function buildTree(scene, texture, gold, baubleMaterials, sphere) {
  const tree = group(scene, { z: treeZ });
  mesh(tree, new THREE.CylinderGeometry(trunk.radius, trunk.radius * 1.18, trunk.height, 16),
    standard(0x633529), 0, trunk.height / 2, 0);
  const foliageMaterials = [0x0b5a4e, 0x0c6955, 0x14785c].map((color) =>
    standard(color, { roughness: 0.72 }));
  const cord = standard(0xb48035, { roughness: 0.4 });
  const warmLights = [0xffd896, 0xff8259, 0xffb959];
  const bulbs = warmLights.map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const glows = warmLights.map((color) => new THREE.SpriteMaterial({
    color, map: texture, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.73,
    depthWrite: false,
  }));

  const branches = treeLayers.map(({ radius, bottom, height }, index) => {
    const branch = group(tree, { y: bottom });
    branch.name = `tree-branch-${index}`;
    mesh(branch, canopyGeometry(radius, height, index * 0.13), foliageMaterials[index]);
    const points = [];
    for (let step = 0; step <= 48; step += 1) {
      const angle = step / 48 * tau + index * 1.9;
      const y = (0.39 + 0.09 * Math.sin(3 * angle) + 0.08 * step / 48) * treeScale;
      const r = radius * (1.01 - y / height) + 0.065 * treeScale;
      points.push(new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r));
    }
    const garland = new THREE.CatmullRomCurve3(points);
    mesh(branch, new THREE.TubeGeometry(garland, 64, 0.020 * treeScale, 5, false), cord);
    const lightCount = 19 - index * 4;
    for (let light = 0; light < lightCount; light += 1) {
      const point = garland.getPointAt((light + 0.5) / lightCount);
      const color = (light + index) % bulbs.length;
      mesh(branch, sphere, bulbs[color], point.x, point.y, point.z).scale.setScalar(0.047 * treeScale);
      const glow = new THREE.Sprite(glows[color]);
      glow.position.copy(point);
      glow.scale.setScalar(0.43 * treeScale);
      branch.add(glow);
    }
    return branch;
  });
  function buildDecoration({ branch, position, anchor, radius }, index, prefix) {
    const tier = treeLayers[branch];
    const anchorHeight = anchor.y - tier.bottom;
    const rootDistance = tier.radius * (1 - anchorHeight / tier.height) * 0.9;
    const rootScale = rootDistance / Math.hypot(anchor.x, anchor.z);
    const twig = beam(branches[branch],
      { x: anchor.x * rootScale, y: anchorHeight, z: anchor.z * rootScale },
      { ...anchor, y: anchorHeight }, 0.044 * treeScale, 0.02 * treeScale, foliageMaterials[branch]);
    const ornament = bauble(tree, position, radius,
      baubleMaterials[index % baubleMaterials.length], gold, sphere, index % 3 === 0);
    ornament.name = `${prefix}-${index}`;
    const hanger = beam(ornament, { x: 0, y: radius, z: 0 },
      { x: anchor.x - position.x, y: anchor.y - position.y, z: anchor.z - position.z },
      0.012 * treeScale, 0.012 * treeScale, cord);
    hanger.name = 'hanger';
    return { ornament, hanger, twig };
  }
  const decorations = decorationLayout.map((layout, index) => buildDecoration(layout, index, 'tree-decoration'));
  function buildExtraDecorations() {
    return santaDecorations.map((layout, index) => {
      const model = buildDecoration(layout, index + decorationLayout.length, 'santa-decoration');
      model.ornament.visible = false;
      model.twig.visible = false;
      return model;
    });
  }

  const { position, yaw } = treeStar;
  const star = mesh(branches.at(-1), starGeometry(), standard(0xffca4e, {
    roughness: 0.28, emissive: 0xff9719, emissiveIntensity: 0.66,
  }), position.x, position.y - treeLayers.at(-1).bottom, position.z);
  star.rotation.y = yaw;
  star.scale.setScalar(treeScale);
  return { tree, branches, decorations, buildExtraDecorations, bulbs, glows, warmLights };
}

function buildPresents(scene, gold, box) {
  const wraps = {
    red: standard(0xb92444),
    teal: standard(0x279982),
    blue: standard(0x365e9c),
    plum: standard(0x823f94),
    amber: standard(0xd37126),
  };
  const groupOfPresents = group(scene);
  const extraPresentGroup = group(scene);
  const bow = new THREE.TorusGeometry(0.12, 0.033, 8, 16);
  for (const [index, { x, z, size, angle, height, wrap }] of [...presents, ...santaPresents].entries()) {
    const isExtra = index >= presents.length;
    const model = group(isExtra ? extraPresentGroup : groupOfPresents, { x, y: groundY + height / 2, z });
    model.name = `present-${index}`;
    model.visible = !isExtra;
    model.rotation.y = angle;
    const gift = group(model, { y: -height / 2 });
    // Keep each gift independently movable with one draw call per material.
    const paper = [
      box.clone().scale(size, height, size * 0.84).translate(0, height / 2, 0),
      box.clone().scale(size * 1.05, 0.08, size * 0.9).translate(0, height, 0),
    ];
    const ribbonY = height / 2 + 0.024;
    const ribbon = [
      box.clone().scale(0.15 * size, height + 0.056, size * 0.91).translate(0, ribbonY, 0),
      box.clone().scale(size * 1.06, height + 0.057, 0.15 * size).translate(0, ribbonY, 0),
    ];
    for (const side of [-1, 1]) {
      ribbon.push(bow.clone().scale(size * 1.2, size * 0.68, size)
        .rotateZ(side * 0.42).translate(side * 0.10 * size, height + 0.14 * size + 0.04, 0));
    }
    mesh(gift, mergeGeometries(paper), wraps[wrap]);
    mesh(gift, mergeGeometries(ribbon), gold);
    for (const geometry of [...paper, ...ribbon]) geometry.dispose();
  }
  bow.dispose();
  return { groupOfPresents, extraPresentGroup, wraps };
}

function buildSlingshot(scene, gold, sphere) {
  const support = group(scene, slingshotLayout.origin);
  support.rotation.y = slingshotLayout.yaw;
  const frame = new THREE.Group();
  frame.scale.y = slingshotHeightScale;
  support.add(frame);
  const wood = standard(0xa84735);
  const base = standard(0x66333c);
  const band = standard(0xeab565, { roughness: 0.83 });
  mesh(frame, new THREE.CylinderGeometry(0.91, 1.02, 0.24, 32), base, 0, 0.13, -0.05)
    .scale.z = 0.72;
  mesh(frame, new THREE.CylinderGeometry(0.89, 0.92, 0.036, 32), gold, 0, 0.252, -0.05)
    .scale.z = 0.72;
  const bandGeometry = new THREE.CylinderGeometry(0.048, 0.047, 1, 12);
  const bands = slingshotLayout.anchors.map((anchor) => {
    const side = Math.sign(anchor.x);
    const elbow = { x: side * 0.54, y: 1.04, z: -0.09 };
    const foot = { x: side * 0.32, y: 0.25, z: 0.04 };
    const fork = { ...anchor, y: anchor.y / slingshotHeightScale };
    beam(frame, foot, elbow, 0.21, 0.17, wood);
    beam(frame, elbow, fork, 0.17, 0.15, wood);
    mesh(frame, sphere, wood, elbow.x, elbow.y, elbow.z).scale.setScalar(0.17);
    mesh(frame, sphere, gold, fork.x, fork.y, fork.z).scale.setScalar(0.165);
    const strap = mesh(support, bandGeometry, band);
    strap.name = 'slingshot-band';
    return {
      anchor: new THREE.Vector3().copy(anchor),
      endOffset: new THREE.Vector3(side * projectileRadius * 0.64, -projectileRadius * 0.38,
        projectileRadius * 0.48),
      mesh: strap,
    };
  });
  const localPosition = new THREE.Vector3();
  const end = new THREE.Vector3();
  const axis = new THREE.Vector3();

  function moveBands(position) {
    support.worldToLocal(localPosition.copy(position));
    for (const { anchor, endOffset, mesh: strap } of bands) {
      end.copy(localPosition).add(endOffset);
      axis.subVectors(anchor, end);
      strap.position.copy(end).addScaledVector(axis, 0.5);
      strap.scale.y = axis.length();
      strap.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis.normalize());
    }
  }

  moveBands(launchOrigin);
  return { slingshot: support, moveBands };
}

function buildClearing(scene, texture, sphere) {
  const ground = mesh(scene, new THREE.PlaneGeometry(150, 150), standard(0xe2edf9), 0, groundY, 0);
  ground.rotation.x = -PI / 2;
  shadow(scene, texture, 0, treeZ, 8.5 * treeScale, 6.8 * treeScale, 0.68);
  shadow(scene, texture, slingshotLayout.origin.x, slingshotLayout.origin.z, 3.4, 2.6, 0.80);
  for (const { x, z, size } of presents) {
    shadow(scene, texture, x, z, size * 2.8, size * 2.4, 0.53);
  }

  const drift = standard(0xe2edf9, { roughness: 1 });
  const hills = [
    [-10, treeZ - 8, 9, 2.7], [0, treeZ - 16, 11, 3.8], [13, treeZ - 14, 12, 4.1],
    [-8.7, treeZ - 0.8, 4.8, 0.88], [8, treeZ - 4.6, 5.4, 1.15], [9.5, 2.2, 6.4, 0.69],
    [-6.8, 3.6, 3.8, 0.26], [4.8, 6.7, 2.6, 0.25],
    [9.5, 6.2, 4.1, 0.77], [13.5, 3.0, 4.0, 1.15], [18.2, 9.2, 6.6, 2.2],
  ];
  for (const [x, z, width, height] of hills) {
    mesh(scene, sphere, drift, x, groundY - 0.17, z).scale.set(width, height, width * 0.46);
  }

  const pine = standard(0x42677e, { flatShading: true });
  const frost = standard(0xb8cfdf, { flatShading: true });
  const cone = new THREE.ConeGeometry(1, 1, 8);
  const grove = [
    [-11, -10, 4.8], [-8.4, -8.9, 3.4], [-7.3, -9.9, 5.6], [-4.9, -11.7, 3.8],
    [-2.4, -12.5, 3.5], [0.3, -12.8, 5.0], [3.3, -11.1, 3.6], [4.9, -8.7, 4.9],
    [7.4, -9.8, 6.1], [9.5, -6.9, 4.4], [12.4, -9.4, 6.4], [13.7, -5.2, 4.9],
    [-8.3, -3.8, 2.5], [7.4, -2.8, 3.2], [9.7, -2.1, 3.9],
    [15, -4.4, 4.1], [17, -8.5, 5.7], [17.2, -2.1, 4.9], [20.3, -5.3, 5.6],
    // Far-side rows behind the launch lane. Grove Z coordinates are relative to treeZ.
    [18.0, 7.0, 4.7], [19.0, 9.7, 6.1], [20.4, 12.6, 5.6], [19.1, 15.3, 6.7],
    [10.8, 7.1, 3.0], [13.5, 9.3, 4.3], [10.5, 12.0, 3.1], [12.8, 13.7, 4.6],
    [7.8, 12.5, 2.5], [8.9, 14.0, 3.2], [11.7, 16.3, 3.7],
  ];
  function buildEvergreen({ x, z, height }) {
    const tree = group(scene, { x, y: groundY, z });
    for (let tier = 0; tier < 3; tier += 1) {
      const { radius, y, depth } = evergreenTier(height, tier);
      mesh(tree, cone, pine, 0, y, 0).scale.set(radius, depth, radius);
      mesh(tree, cone, frost, 0, y + height * 0.058, 0)
        .scale.set(radius * 0.89, height * 0.47, radius * 0.89);
    }
    return tree;
  }

  for (const [x, z, height] of grove) buildEvergreen({ x, z: treeZ + z, height });
  const bark = standard(0x635954);
  const stem = new THREE.CylinderGeometry(sideTreeTrunk.radius, sideTreeTrunk.radius, sideTreeTrunk.height, 8);
  const sideTreeModels = sideTrees.map((layout, index) => {
    const tree = buildEvergreen(layout);
    tree.name = `side-tree-${index}`;
    mesh(tree, stem, bark, 0, sideTreeTrunk.height / 2, 0);
    return tree;
  });
  return { ground, sideTreeModels };
}

function buildSnow(scene, texture) {
  const count = 580;
  const positions = new Float32Array(count * 3);
  const sizeScales = new Float32Array(count);
  let seed = 8491;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let index = 0; index < positions.length; index += 3) {
    positions[index] = (random() - 0.5) * 26;
    positions[index + 1] = groundY + random() * 10;
    positions[index + 2] = 11 - random() * 34;
  }
  // Keep the existing seeded position sequence before drawing sizes.
  for (let index = 0; index < count; index += 1) {
    sizeScales[index] = 1 + random() * 3;
  }
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.setAttribute('snowSizeScale', new THREE.BufferAttribute(sizeScales, 1));
  const material = new THREE.PointsMaterial({
    color: 0xffffff, toneMapped: false, size: 0.15, map: texture, opacity: 0.92, transparent: true, depthWrite: false,
  });
  const softening = addParticleSoftening(material, 'snowSizeScale', 24, 42);
  const snow = new THREE.Points(geometry, material);
  snow.name = 'snowfall';
  snow.frustumCulled = false;
  scene.add(snow);

  function updateSnow(elapsed) {
    for (let index = 0; index < positions.length; index += 3) {
      positions[index] += elapsed * (0.20 + (index % 7) * 0.035);
      if (positions[index] > 13) positions[index] -= 26;
      positions[index + 1] -= elapsed * (0.36 + (index % 11) * 0.078);
      if (positions[index + 1] < groundY) positions[index + 1] += 10;
    }
    attribute.needsUpdate = true;
  }

  return { updateSnow, softening };
}

export function createScene() {
  const scene = new THREE.Scene();
  const sky = 0xa7b4d4;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 15, 53);
  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 85);
  scene.add(new THREE.HemisphereLight(0xe4efff, 0xa5aee1, 1.7));
  const key = new THREE.DirectionalLight(0xffe1bd, 2.7);
  key.position.set(-7, 10, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9bdafa, 1.65);
  fill.position.set(5, 7, -8);
  scene.add(fill);

  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const texture = radialTexture();
  const sparkleTexture = radialTexture(0.32);
  const gold = standard(0xf6bb53, { roughness: 0.27, metalness: 0.36 });
  const baubleMaterials = [0xd61035, 0xe3a12f, 0x27a8a9, 0xf2978f, 0x3268b8].map((color) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, metalness: 0.22, clearcoat: 1 }));
  const { ground, sideTreeModels } = buildClearing(scene, texture, sphere);
  const { tree, branches, decorations, buildExtraDecorations, bulbs, glows, warmLights } = buildTree(scene, texture, gold, baubleMaterials, sphere);
  const { groupOfPresents, extraPresentGroup, wraps } = buildPresents(scene, gold, box);
  const gifts = groupOfPresents.children;
  const extraGifts = extraPresentGroup.children;
  const santa = buildSanta(scene, sphere, box, gold);
  const { slingshot, moveBands } = buildSlingshot(scene, gold, sphere);
  const { templates, loadOrnament } = createLauncherOrnaments();
  templates.position.copy(launchOrigin);
  scene.add(templates);
  const frameCamera = createFraming([tree, groupOfPresents, slingshot, templates]);
  const extraDecorations = buildExtraDecorations();
  const { updateSnow, softening: snowSoftening } = buildSnow(scene, texture);
  const impactEffects = createImpactEffects(scene, camera, sparkleTexture);
  const giftEffects = createGiftEffects(scene, [...gifts, ...extraGifts], wraps, box, sphere, gold);

  return {
    scene, camera, templates, tree, branches, decorations, extraDecorations, gifts, extraGifts, santa,
    ground, sideTreeModels, slingshot, loadOrnament, moveBands,
    resize(aspect) {
      frameCamera(camera, aspect);
    },
    updateSnow,
    setParticleSoftening(enabled) {
      snowSoftening.value = enabled ? 0.62 : 0;
      impactEffects.setParticleSoftening(enabled);
    },
    setComposerLighting(enabled) {
      // The composer maps the whole HDR frame, including the clear color and fog.
      // Match the direct sky swatch after ACES and give the tree room to read through the fog.
      const fogColor = enabled ? 0x93a5da : sky;
      scene.background.setHex(fogColor);
      scene.fog.color.setHex(fogColor);
      scene.fog.near = enabled ? 20 : 15;
      scene.fog.far = enabled ? 60 : 53;
      bulbs.forEach(({ color }, index) => {
        color.setHex(warmLights[index]).multiplyScalar(enabled ? 4.5 : 1);
        glows[index].color.setHex(warmLights[index]).multiplyScalar(enabled ? 1.8 : 1);
      });
      impactEffects.setBloomSources(enabled);
    },
    impactEffects,
    giftEffects,
    dispose() {
      const geometries = new Set();
      const materials = new Set();
      scene.traverse(({ geometry, material, isSprite }) => {
        if (geometry && !isSprite) geometries.add(geometry);
        if (Array.isArray(material)) material.forEach((item) => materials.add(item));
        else if (material) materials.add(material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      texture.dispose();
      sparkleTexture.dispose();
    },
  };
}
