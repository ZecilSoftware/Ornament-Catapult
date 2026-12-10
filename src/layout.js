export const projectileRadius = 0.28;
export const slingshotHeightScale = 2;
export const maxPull = 5.1;
export const launchOrigin = { x: -3.6, y: 1.4 * slingshotHeightScale, z: 4.6 };
export const treeZ = -11;
const laneLength = Math.hypot(launchOrigin.x, treeZ - launchOrigin.z);
export const launchForward = {
  x: -launchOrigin.x / laneLength,
  z: (treeZ - launchOrigin.z) / laneLength,
};
export const launchSpeed = 16;
const presetSpeed = 17.5;
export const testVelocity = { x: launchForward.x * presetSpeed, y: 3.9, z: launchForward.z * presetSpeed };

export const treeScale = 1.5;
export const trunk = { radius: 0.3 * treeScale, height: 1.3 * treeScale };
export const treeLayers = [
  { radius: 1.8, bottom: 0.65, height: 2.55 },
  { radius: 1.38, bottom: 1.75, height: 2.4 },
  { radius: 0.94, bottom: 2.9, height: 2.05 },
].map(({ radius, bottom, height }) => ({
  radius: radius * treeScale,
  bottom: bottom * treeScale,
  height: height * treeScale,
  tipRadius: 0.04 * treeScale,
}));

export const groundY = 0;
export const treeStar = {
  position: { x: 0, y: treeLayers.at(-1).bottom + treeLayers.at(-1).height + 0.23 * treeScale, z: 0 },
  points: 5,
  outerRadius: 0.41,
  innerRadius: 0.19,
  depth: 0.09,
  bevel: 0.035,
  yaw: -0.35,
};

// Decoration positions and hanger anchors are local to the tree root.
export const decorations = treeLayers.flatMap(({ radius, bottom, height }, branch) =>
  Array.from({ length: 9 - branch * 2 }, (_, index) => {
    const angle = index * 2 * Math.PI / (9 - branch * 2) + branch * 0.88 + 0.25;
    const lift = (0.12 + (index % 3) * 0.12) * treeScale;
    const size = (0.14 + (index % 3) * 0.022) * treeScale;
    const distance = radius * (1 - lift / height) + size * 0.45;
    const position = { x: Math.sin(angle) * distance, y: bottom + lift, z: Math.cos(angle) * distance };
    const anchor = {
      x: Math.sin(angle) * (distance - 0.23 * treeScale),
      y: position.y + size + 0.09 * treeScale,
      z: Math.cos(angle) * (distance - 0.23 * treeScale),
    };
    return { branch, position, anchor, radius: size };
  }));

export const slingshot = {
  origin: {
    x: launchOrigin.x - launchForward.x * 0.27,
    y: groundY,
    z: launchOrigin.z - launchForward.z * 0.27,
  },
  yaw: Math.atan2(-launchForward.x, -launchForward.z),
  // Band anchors are local to the slingshot root.
  anchors: [{ x: -0.69, y: 1.64 * slingshotHeightScale, z: 0 }, { x: 0.69, y: 1.64 * slingshotHeightScale, z: 0 }],
};

export const presents = [
  { x: -1.48, z: 1.04, size: 0.70, angle: -0.32 },
  { x: -0.91, z: 1.63, size: 0.46, angle: 0.35 },
  { x: 0.66, z: 1.60, size: 0.56, angle: 0.22 },
  { x: 1.48, z: 0.95, size: 0.89, angle: -0.22 },
  { x: 1.70, z: 0.10, size: 0.48, angle: 0.49 },
].map(({ x, z, size, angle }, index) => ({
  x: x * treeScale, z: treeZ + z * treeScale, size, angle,
  height: size * (index % 2 ? 0.79 : 0.64),
}));
