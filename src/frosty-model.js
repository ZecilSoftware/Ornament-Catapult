import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { frostyShape } from './layout.js';

export function buildFrosty(scene, sphere) {
  const snow = new MeshStandardMaterial({ color: 0xf5fbff, roughness: 0.78 });
  const ice = new MeshStandardMaterial({ color: 0x7cd7ff, roughness: 0.23, metalness: 0.14 });
  const coal = new MeshStandardMaterial({ color: 0x202335 });
  const ribbon = new MeshStandardMaterial({ color: 0xa5334e });
  const scarf = new MeshStandardMaterial({ color: 0x2a8f85 });
  const carrot = new MeshStandardMaterial({ color: 0xf78b36 });
  const twig = new MeshStandardMaterial({ color: 0x704330 });
  const noseGeometry = new ConeGeometry(0.085, 0.31, 12);
  const stick = new CylinderGeometry(0.032, 0.048, 0.65, 8);

  function mesh(parent, geometry, material, x, y, z) {
    const part = new Mesh(geometry, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }

  function ball(parent, material, radius, x, y, z) {
    const part = mesh(parent, sphere, material, x, y, z);
    part.scale.setScalar(radius);
    return part;
  }

  const { halfWidth, halfHeight, y: hatHeight } = frostyShape.hat;
  const brim = new CylinderGeometry(halfWidth, halfWidth, 0.075, 24);
  const crown = new CylinderGeometry(0.225, 0.278, 0.37, 24);
  const band = new CylinderGeometry(0.267, 0.281, 0.09, 24);
  const models = [];

  function makeSnowman(index) {
    const helper = index > 0;
    const name = index === 0 ? 'frosty' : index === 1 ? 'frosty-rescuer' : `frosty-rescuer-${index}`;
    const root = new Group();
    const body = new Group();
    const balls = frostyShape.body.map(({ y, radius }) => ball(body, snow, radius, 0, y, 0));
    root.name = name;
    root.visible = false;
    root.add(body);
    scene.add(root);

    const nose = mesh(body, noseGeometry, carrot, 0, 1.78, 0.41);
    nose.rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      ball(body, coal, 0.048, side * 0.125, 1.89, 0.34);
      ball(body, coal, 0.032, side * 0.085, 1.64, 0.34);
    }
    for (const y of [0.98, 1.16, 1.34]) ball(body, coal, 0.055, 0, y, 0.4);
    const arms = [-1, 1].map((side) => {
      const arm = mesh(body, stick, twig, side * 0.58, 1.25, 0);
      arm.rotation.z = -side * 1.05;
      return arm;
    });
    const cloth = helper && index % 2 === 1 ? scarf : ribbon;
    if (helper) {
      mesh(body, new CylinderGeometry(0.33, 0.38, 0.13, 20), cloth, 0, 1.53, 0);
      const tail = mesh(body, new CylinderGeometry(0.055, 0.09, 0.38, 10), cloth, 0.15, 1.36, 0.33);
      tail.rotation.z = 0.23;
    }

    const mount = new Group();
    mount.position.y = hatHeight;
    body.add(mount);

    // The broad brim seats against the snow, with the ribbon at the base of the crown.
    const hat = new Group();
    hat.name = `${name}-top-hat`;
    hat.visible = false;
    mesh(hat, brim, coal, 0, -halfHeight + 0.0375, 0).name = 'hat-brim';
    mesh(hat, crown, coal, 0, 0.025, 0).name = 'hat-crown';
    mesh(hat, band, cloth, 0, -0.107, 0).name = 'hat-band';
    scene.add(hat);

    return {
      root,
      hat,
      readHatMount(position, orientation) {
        mount.getWorldPosition(position);
        mount.getWorldQuaternion(orientation);
      },
      setFrozen(frozen) {
        for (const part of balls) part.material = frozen ? ice : snow;
      },
      animate({ sway = 0, bob = 0, reach = 0 } = {}) {
        body.rotation.z = sway;
        body.position.y = bob;
        arms[0].rotation.x = reach;
        arms[1].rotation.x = reach;
        arms[0].rotation.z = 1.05 + sway;
        arms[1].rotation.z = -1.05 + sway;
      },
    };
  }

  return {
    get(index) {
      return models[index] ??= makeSnowman(index);
    },
  };
}
