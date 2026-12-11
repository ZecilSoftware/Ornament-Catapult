import {
  Box3, BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three';

export function createGiftToyTemplates(box, sphere) {
  const shapes = {
    box,
    ball: sphere,
    cone: new ConeGeometry(0.5, 1, 16),
    drum: new CylinderGeometry(0.5, 0.5, 1, 24),
    sail: new CylinderGeometry(0.5, 0.5, 1, 3),
    ring: new TorusGeometry(0.37, 0.13, 10, 24),
  };
  const colors = {
    red: 0xf34c51, yellow: 0xffd148, teal: 0x31d6bd, blue: 0x3177df, white: 0xffefd6,
    pink: 0xf291c2, green: 0x73ca47, brown: 0xc17e43, dark: 0x30384e,
  };
  const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) =>
    [name, new MeshStandardMaterial({ color, roughness: 0.42 })]));
  const templates = new Group();
  templates.visible = false;

  function toy(name, build) {
    const model = new Group();
    model.name = name;
    const parts = new Group();
    model.add(parts);
    function part(shape, color, x, y, z, width, height, depth) {
      const mesh = new Mesh(shapes[shape], materials[color]);
      mesh.position.set(x, y, z);
      // The shared scene sphere has unit radius. Other primitives have unit diameter.
      mesh.scale.set(width, height, depth).multiplyScalar(shape === 'ball' ? 0.5 : 1);
      parts.add(mesh);
      return mesh;
    }

    build(part);
    const bounds = new Box3().setFromObject(parts, true);
    parts.position.copy(bounds.getCenter(new Vector3())).negate();
    const size = bounds.getSize(new Vector3());
    const scale = 0.76 / Math.max(size.x, size.y, size.z);
    model.scale.setScalar(scale);
    const halfExtents = size.multiplyScalar(scale / 2);
    model.userData.halfExtents = { x: halfExtents.x, y: halfExtents.y, z: halfExtents.z };
    model.userData.restHeight = halfExtents.y;
    templates.add(model);
  }

  function eyes(part, y, z, spacing = 0.16) {
    for (const side of [-1, 1]) part('ball', 'dark', side * spacing, y, z, 0.08, 0.09, 0.055);
  }

  toy('race-car', (part) => {
    part('box', 'red', 0, 0, 0, 1.12, 0.24, 0.56);
    part('box', 'blue', -0.1, 0.2, 0, 0.49, 0.22, 0.44);
    for (const x of [-0.36, 0.36]) {
      for (const z of [-0.29, 0.29]) part('drum', 'dark', x, -0.09, z, 0.28, 0.13, 0.28).rotation.x = Math.PI / 2;
    }
  });
  toy('rocket', (part) => {
    part('drum', 'white', 0, 0, 0, 0.42, 0.68, 0.42);
    part('cone', 'red', 0, 0.53, 0, 0.44, 0.4, 0.44);
    part('ball', 'blue', 0, 0.11, 0.2, 0.22, 0.22, 0.08);
    for (const side of [-1, 1]) part('cone', 'red', side * 0.25, -0.28, 0, 0.29, 0.42, 0.22);
  });
  toy('rubber-duck', (part) => {
    part('ball', 'yellow', 0, 0, 0, 0.77, 0.44, 0.78);
    part('ball', 'yellow', 0, 0.28, 0.21, 0.42, 0.43, 0.42);
    part('ball', 'red', 0, 0.23, 0.43, 0.23, 0.12, 0.24);
    eyes(part, 0.31, 0.36, 0.13);
  });
  toy('teddy-bear', (part) => {
    part('ball', 'brown', 0, -0.14, 0, 0.62, 0.67, 0.55);
    part('ball', 'brown', 0, 0.34, 0.06, 0.64, 0.58, 0.54);
    part('ball', 'white', 0, 0.25, 0.3, 0.30, 0.20, 0.14);
    for (const side of [-1, 1]) {
      part('ball', 'brown', side * 0.26, 0.58, 0.03, 0.24, 0.24, 0.18);
      part('ball', 'brown', side * 0.32, -0.28, 0.12, 0.26, 0.28, 0.42);
    }
    eyes(part, 0.39, 0.31);
  });
  toy('robot', (part) => {
    part('box', 'teal', 0, 0.03, 0, 0.57, 0.54, 0.36);
    part('box', 'blue', 0, 0.42, 0, 0.48, 0.28, 0.33);
    part('ball', 'red', 0, 0.63, 0, 0.13, 0.20, 0.13);
    part('box', 'yellow', 0, 0.08, 0.195, 0.26, 0.15, 0.05);
    for (const side of [-1, 1]) {
      part('box', 'blue', side * 0.38, 0.01, 0, 0.16, 0.42, 0.20);
      part('box', 'dark', side * 0.17, -0.31, 0.04, 0.22, 0.19, 0.34);
    }
    eyes(part, 0.45, 0.17);
  });
  toy('building-blocks', (part) => {
    part('box', 'red', -0.21, -0.19, 0, 0.48, 0.46, 0.48);
    part('box', 'blue', 0.27, -0.19, 0.02, 0.46, 0.46, 0.46);
    part('box', 'yellow', 0.01, 0.25, 0, 0.42, 0.43, 0.42).rotation.y = 0.29;
  });
  toy('airplane', (part) => {
    part('ball', 'white', 0, 0, 0, 0.29, 0.28, 1.05);
    part('box', 'red', 0, 0, 0.08, 1.24, 0.1, 0.28);
    part('box', 'red', 0, 0.1, -0.4, 0.12, 0.3, 0.19);
    part('ball', 'blue', 0, 0.13, 0.18, 0.19, 0.15, 0.29);
  });
  toy('spinning-top', (part) => {
    part('cone', 'red', 0, -0.12, 0, 0.86, 0.47, 0.86).rotation.z = Math.PI;
    part('drum', 'yellow', 0, 0.12, 0, 0.86, 0.13, 0.86);
    part('drum', 'blue', 0, 0.31, 0, 0.15, 0.29, 0.15);
  });
  toy('toy-drum', (part) => {
    part('drum', 'red', 0, 0, 0, 0.84, 0.64, 0.84);
    for (const y of [-0.29, 0.29]) part('drum', 'white', 0, y, 0, 0.88, 0.12, 0.88);
    for (const side of [-1, 1]) {
      part('box', 'yellow', side * 0.13, 0.39, 0, 0.065, 0.70, 0.065).rotation.set(1.21, 0, side * 0.43);
    }
  });
  toy('dinosaur', (part) => {
    part('ball', 'green', 0, 0, 0, 0.44, 0.51, 0.75);
    part('ball', 'green', 0, 0.34, 0.27, 0.40, 0.37, 0.45);
    part('cone', 'green', 0, -0.01, -0.42, 0.31, 0.43, 0.31).rotation.x = -Math.PI / 2;
    for (const z of [-0.24, -0.04, 0.16]) part('cone', 'yellow', 0, 0.25, z, 0.16, 0.20, 0.17);
    for (const side of [-1, 1]) part('ball', 'green', side * 0.16, -0.23, 0.11, 0.19, 0.26, 0.35);
    eyes(part, 0.4, 0.42, 0.125);
  });
  toy('toy-train', (part) => {
    part('box', 'dark', 0, -0.12, 0, 0.54, 0.16, 1.02);
    part('box', 'red', 0, 0.14, -0.25, 0.49, 0.48, 0.38);
    part('drum', 'green', 0, 0.1, 0.17, 0.39, 0.58, 0.39).rotation.x = Math.PI / 2;
    part('drum', 'yellow', 0, 0.34, 0.3, 0.17, 0.25, 0.17);
    for (const x of [-0.28, 0.28]) {
      for (const z of [-0.34, 0, 0.34]) part('drum', 'red', x, -0.17, z, 0.24, 0.10, 0.24).rotation.z = Math.PI / 2;
    }
  });
  toy('stacking-rings', (part) => {
    part('box', 'blue', 0, -0.3, 0, 0.8, 0.15, 0.8);
    part('drum', 'white', 0, 0.04, 0, 0.16, 0.65, 0.16);
    for (const [level, color] of ['red', 'yellow', 'teal'].entries()) {
      const width = 0.84 - level * 0.16;
      part('ring', color, 0, level * 0.18 - 0.13, 0, width, width, 0.67).rotation.x = Math.PI / 2;
    }
  });
  toy('sailboat', (part) => {
    part('ball', 'blue', 0, -0.24, 0, 1.06, 0.31, 0.53);
    part('drum', 'brown', -0.08, 0.07, 0, 0.056, 0.77, 0.056);
    part('sail', 'white', 0.14, 0.11, 0.045, 0.59, 0.06, 0.66).rotation.x = Math.PI / 2;
  });
  toy('yo-yo', (part) => {
    part('drum', 'white', 0, 0, 0, 0.3, 0.31, 0.3).rotation.x = Math.PI / 2;
    for (const z of [-0.17, 0.17]) part('drum', 'pink', 0, 0, z, 0.8, 0.17, 0.8).rotation.x = Math.PI / 2;
    part('ring', 'yellow', 0, 0, 0.26, 0.57, 0.57, 0.23);
  });
  toy('penguin', (part) => {
    part('ball', 'dark', 0, 0, 0, 0.63, 0.87, 0.53);
    part('ball', 'white', 0, -0.04, 0.18, 0.47, 0.58, 0.23);
    part('cone', 'yellow', 0, 0.13, 0.29, 0.18, 0.22, 0.13).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) part('ball', 'yellow', side * 0.14, -0.39, 0.15, 0.23, 0.15, 0.30);
    eyes(part, 0.23, 0.24, 0.13);
  });
  toy('toy-camera', (part) => {
    part('box', 'teal', 0, 0, 0, 0.93, 0.59, 0.35);
    part('box', 'yellow', -0.25, 0.31, 0, 0.22, 0.12, 0.21);
    part('drum', 'dark', 0.08, -0.01, 0.22, 0.42, 0.20, 0.42).rotation.x = Math.PI / 2;
    part('ball', 'blue', 0.08, -0.01, 0.32, 0.27, 0.27, 0.09);
  });
  toy('xylophone', (part) => {
    part('box', 'brown', 0, 0, 0, 0.94, 0.15, 0.42);
    for (const [index, color] of ['red', 'yellow', 'green', 'teal', 'blue'].entries()) {
      part('box', color, index * 0.18 - 0.36, 0.12, 0, 0.15, 0.08, 0.65 - index * 0.08);
    }
  });
  toy('wind-up-mouse', (part) => {
    part('ball', 'blue', 0, 0, 0, 0.5, 0.46, 0.79);
    part('cone', 'pink', 0, -0.015, 0.36, 0.33, 0.37, 0.33).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) part('ball', 'pink', side * 0.17, 0.19, 0.17, 0.21, 0.26, 0.13);
    part('ring', 'yellow', 0.25, 0.07, -0.11, 0.31, 0.31, 0.18).rotation.y = Math.PI / 2;
    eyes(part, 0.07, 0.33, 0.145);
  });
  toy('scoop-truck', (part) => {
    part('box', 'yellow', 0, 0, 0, 0.52, 0.22, 0.77);
    part('box', 'yellow', 0, 0.21, -0.14, 0.45, 0.31, 0.37);
    part('box', 'blue', 0, 0.23, 0.055, 0.32, 0.19, 0.06);
    part('box', 'red', 0, -0.04, 0.47, 0.71, 0.12, 0.38);
    for (const x of [-0.27, 0.27]) {
      for (const z of [-0.24, 0.24]) part('drum', 'dark', x, -0.1, z, 0.28, 0.13, 0.28).rotation.z = Math.PI / 2;
    }
  });
  toy('toy-phone', (part) => {
    part('box', 'teal', 0, -0.13, 0, 0.88, 0.24, 0.58);
    part('drum', 'yellow', 0, 0.034, 0.16, 0.32, 0.095, 0.32);
    part('box', 'red', 0, 0.19, -0.11, 0.91, 0.14, 0.13);
    for (const side of [-1, 1]) part('ball', 'red', side * 0.35, 0.13, -0.105, 0.26, 0.27, 0.27);
  });

  return templates;
}
