export const projectileRadius = 0.28;
export const launchOrigin = { x: 0, y: 1.4, z: 4.6 };
export const testVelocity = { x: 0, y: 2.4, z: -14 };

export const treeZ = -4;
export const trunk = { radius: 0.3, height: 1.3 };
export const treeLayers = [
  { radius: 1.8, bottom: 0.65, height: 2.55 },
  { radius: 1.38, bottom: 1.75, height: 2.4 },
  { radius: 0.94, bottom: 2.9, height: 2.05 },
];

export const groundY = 0;
export const treeTop = {
  x: 0,
  y: treeLayers.at(-1).bottom + treeLayers.at(-1).height + 0.23,
  z: 0,
};

// Decoration positions and hanger anchors are local to the tree root.
export const decorations = treeLayers.flatMap(({ radius, bottom, height }, branch) =>
  Array.from({ length: 9 - branch * 2 }, (_, index) => {
    const angle = index * 2 * Math.PI / (9 - branch * 2) + branch * 0.88 + 0.25;
    const lift = 0.12 + (index % 3) * 0.12;
    const size = 0.14 + (index % 3) * 0.022;
    const distance = radius * (1 - lift / height) + size * 0.45;
    const position = { x: Math.sin(angle) * distance, y: bottom + lift, z: Math.cos(angle) * distance };
    const anchor = {
      x: Math.sin(angle) * (distance - 0.23),
      y: position.y + size + 0.09,
      z: Math.cos(angle) * (distance - 0.23),
    };
    return { branch, position, anchor, radius: size };
  }));

export const slingshot = {
  origin: { x: launchOrigin.x, y: groundY, z: launchOrigin.z + 0.27 },
  // Band anchors are local to the slingshot root.
  anchors: [{ x: -0.69, y: 1.64, z: 0 }, { x: 0.69, y: 1.64, z: 0 }],
};

export const presents = [
  { x: -1.48, z: treeZ + 1.04, size: 0.70, angle: -0.32 },
  { x: -0.91, z: treeZ + 1.63, size: 0.46, angle: 0.35 },
  { x: 0.66, z: treeZ + 1.60, size: 0.56, angle: 0.22 },
  { x: 1.48, z: treeZ + 0.95, size: 0.89, angle: -0.22 },
  { x: 1.70, z: treeZ + 0.10, size: 0.48, angle: 0.49 },
];
