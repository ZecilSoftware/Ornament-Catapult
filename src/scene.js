import * as THREE from 'three';
import { launchOrigin, treeLayers, treeZ, trunk } from './layout.js';
import { createLauncherOrnaments } from './ornaments.js';

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x41646e);
  scene.fog = new THREE.FogExp2(0x41646e, 0.041);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  camera.position.set(8, 6.1, 11.2);
  camera.lookAt(0, 1.7, -1.5);
  scene.add(new THREE.HemisphereLight(0xf0fbff, 0x7b645d, 2));
  const keyLight = new THREE.DirectionalLight(0xffe0b0, 2.4);
  keyLight.position.set(-4, 8, 5);
  scene.add(keyLight);

  function mesh(geometry, color, x, y, z) {
    const material = new THREE.MeshStandardMaterial({ color });
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    scene.add(object);
    return object;
  }

  const snow = mesh(new THREE.PlaneGeometry(120, 120), 0xdcebee, 0, 0, 0);
  snow.rotation.x = -Math.PI / 2;

  mesh(new THREE.CylinderGeometry(trunk.radius, trunk.radius, trunk.height, 12),
    0x644036, 0, trunk.height / 2, treeZ);
  const greens = [0x18513d, 0x1b6851, 0x317355];
  treeLayers.forEach(({ radius, bottom, height }, index) => {
    mesh(new THREE.ConeGeometry(radius, height, 12),
      greens[index], 0, bottom + height / 2, treeZ);
  });
  mesh(new THREE.OctahedronGeometry(0.28), 0xffce62, 0, 5.03, treeZ);

  const ornaments = [
    [-0.78, 1.12, 1.03], [0.64, 1.05, 1.23], [1.24, 1.03, 0.66],
    [0.19, 1.64, 1.05], [0.68, 2.04, 0.95], [-0.63, 2.24, 0.79],
    [0.52, 2.66, 0.67], [0.08, 3.16, 0.84], [0.33, 3.62, 0.55],
  ];
  const colors = [0xd52c41, 0xffb848, 0x81d5de];
  ornaments.forEach(([x, y, z], index) => {
    mesh(new THREE.SphereGeometry(0.13, 16, 12), colors[index % colors.length], x, y, treeZ + z);
  });

  const bandGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.6, 1.5, launchOrigin.z + 0.15),
    new THREE.Vector3(launchOrigin.x, launchOrigin.y, launchOrigin.z),
    new THREE.Vector3(0.6, 1.5, launchOrigin.z + 0.15),
  ]);
  const bands = new THREE.Line(bandGeometry, new THREE.LineBasicMaterial({ color: 0xffce82 }));
  bands.frustumCulled = false;
  scene.add(bands);
  for (const side of [-1, 1]) {
    const prong = mesh(new THREE.CylinderGeometry(0.10, 0.14, 1.65, 10),
      0x9b5239, side * 0.44, 0.83, launchOrigin.z + 0.15);
    prong.rotation.z = side * -0.22;
  }
  mesh(new THREE.BoxGeometry(1.65, 0.24, 0.72), 0x654035, 0, 0.12, launchOrigin.z + 0.15);

  const { projectile, loadOrnament } = createLauncherOrnaments();
  scene.add(projectile);

  return {
    scene,
    camera,
    projectile,
    loadOrnament,
    moveBands({ x, y, z }) {
      const positions = bandGeometry.attributes.position;
      positions.setXYZ(1, x, y, z);
      positions.needsUpdate = true;
    },
  };
}
