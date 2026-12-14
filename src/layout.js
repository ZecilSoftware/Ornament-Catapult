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

// Each point is [radius fraction, height fraction] from the underside to the tip.
export const canopyProfile = [
  [0, 0.08], [0.75, 0], [0.98, 0.015], [1, 0.065], [0.84, 0.24], [0.63, 0.49],
  [0.36, 0.72], [0.12, 0.91], [0, 1],
];
export const canopyScallop = { radius: 0.07, height: 0.075 * treeScale };

function foliageRadiusInBand(minY, maxY) {
  return Math.max(...treeLayers.map(({ bottom, height, radius }) => {
    const low = Math.max(0, (minY - bottom - canopyScallop.height) / height);
    const high = Math.min(1, (maxY - bottom + canopyScallop.height) / height);
    if (low > high) return 0;

    let widest = 0;
    // The first point closes the underside. The rest define the outer profile.
    for (let index = 2; index < canopyProfile.length; index += 1) {
      const [startRadius, start] = canopyProfile[index - 1];
      const [endRadius, end] = canopyProfile[index];
      const first = Math.max(low, start);
      const last = Math.min(high, end);
      if (first > last) continue;
      const slope = (endRadius - startRadius) / (end - start);
      widest = Math.max(widest, startRadius + (first - start) * slope, startRadius + (last - start) * slope);
    }
    return widest * radius * (1 + canopyScallop.radius * (1 - low) ** 3);
  }));
}

export const groundY = 0;
export const parkingMarkerRadius = 0.55;
// Fixed world-space drop window for marked campaign reindeer passes.
export const bellDropLane = { x: -1.3, z: treeZ + 7.7, halfWidth: 2.25, halfDepth: 0.65 };
export const frostyShape = {
  body: [{ y: 0.51, radius: 0.51 }, { y: 1.18, radius: 0.42 }, { y: 1.77, radius: 0.36 }],
  hat: { y: 2.29, halfWidth: 0.39, halfHeight: 0.22 },
};
// Grove Z coordinates are relative to the Christmas tree.
export const sideTrees = [
  [-5.3, -2.3, 3.8], [5.2, -2.7, 4.3],
  [-11, -10, 4.8], [-8.4, -8.9, 3.4], [-7.3, -9.9, 5.6], [-4.9, -11.7, 3.8],
  [-2.4, -12.5, 3.5], [0.3, -12.8, 5.0], [3.3, -11.1, 3.6], [4.9, -8.7, 4.9],
  [7.4, -9.8, 6.1], [9.5, -6.9, 4.4], [12.4, -9.4, 6.4], [13.7, -5.2, 4.9],
  [-8.3, -3.8, 2.5], [7.4, -2.8, 3.2], [9.7, -2.1, 3.9],
  [15, -4.4, 4.1], [17, -8.5, 5.7], [17.2, -2.1, 4.9], [20.3, -5.3, 5.6],
  // Far-side rows behind the launch lane.
  [18.0, 7.0, 4.7], [19.0, 9.7, 6.1], [20.4, 12.6, 5.6], [19.1, 15.3, 6.7],
  [10.8, 7.1, 3.0], [13.5, 9.3, 4.3], [10.5, 12.0, 3.1], [12.8, 13.7, 4.6],
  [7.8, 12.5, 2.5], [8.9, 14.0, 3.2], [11.7, 16.3, 3.7],
].map(([x, z, height]) => ({ x, z: treeZ + z, height }));

export function sideTreeTrunk(height) {
  return { radius: height * 0.038, height: height * 0.17 };
}

export function evergreenLayers(treeHeight) {
  return Array.from({ length: 3 }, (_, tier) => {
    const radius = treeHeight * (0.24 - tier * 0.045);
    const y = treeHeight * (0.36 + tier * 0.21);
    return [
      { radius, y, height: treeHeight * 0.51, snow: false },
      { radius: radius * 0.89, y: y + treeHeight * 0.058, height: treeHeight * 0.47, snow: true },
    ];
  }).flat();
}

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
export const decorations = treeLayers.flatMap(({ bottom }, branch) =>
  Array.from({ length: 9 - branch * 2 }, (_, index) => {
    const angle = index * 2 * Math.PI / (9 - branch * 2) + branch * 0.88 + 0.25;
    const lift = (0.12 + (index % 3) * 0.12) * treeScale;
    const size = (0.14 + (index % 3) * 0.022) * treeScale;
    const y = bottom + lift;
    const anchorY = y + size + 0.09 * treeScale;
    const distance = foliageRadiusInBand(y - size, anchorY) + size + 0.02 * treeScale;
    const position = { x: Math.sin(angle) * distance, y, z: Math.cos(angle) * distance };
    const anchor = { ...position, y: anchorY };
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
  { x: -1.43, z: 1.04, size: 0.70, angle: -0.32, wrap: 'red' },
  { x: -0.91, z: 1.63, size: 0.46, angle: 0.35, wrap: 'teal' },
  { x: 0.66, z: 1.60, size: 0.56, angle: 0.22, wrap: 'blue' },
  { x: 1.48, z: 0.95, size: 0.89, angle: -0.22, wrap: 'red' },
  { x: 1.68, z: 1.50, size: 0.48, angle: 0.49, wrap: 'teal' },
  { x: -2.17, z: 0.70, size: 0.83, angle: 0.25, wrap: 'plum' },
  { x: -0.42, z: 1.55, size: 0.58, angle: -0.30, wrap: 'blue' },
  { x: 0.47, z: 1.08, size: 0.60, angle: 0.28, wrap: 'amber' },
  { x: 2.28, z: 1.14, size: 0.73, angle: -0.38, wrap: 'teal' },
  { x: -2.43, z: 0.05, size: 0.50, angle: -0.23, wrap: 'amber' },
  { x: 2.47, z: 0.07, size: 0.57, angle: 0.34, wrap: 'blue' },
  { x: -1.76, z: 1.85, size: 0.59, angle: -0.23, wrap: 'plum' },
  { x: 0.88, z: 2.37, size: 0.67, angle: 0.34, wrap: 'red' },
  { x: 1.59, z: 2.25, size: 0.62, angle: -0.23, wrap: 'plum' },
  { x: -0.57, z: 2.22, size: 0.52, angle: 0.34, wrap: 'teal' },
  { x: -1.18, z: 2.20, size: 0.42, angle: -0.23, wrap: 'blue' },
  { x: 2.13, z: 1.89, size: 0.44, angle: 0.34, wrap: 'amber' },
  { x: -2.30, z: -0.93, size: 0.74, angle: -0.23, wrap: 'red' },
].map(({ x, z, size, angle, wrap }, index) => ({
  x: x * treeScale, z: treeZ + z * treeScale, size, angle, wrap,
  height: size * (index % 2 ? 0.79 : 0.64),
}));

// Santa brings these boxes after tidying the original pile.
export const santaPresents = [
  { x: -1.25, z: treeZ + 4.05, size: 0.54, angle: -0.22, wrap: 'amber', height: 0.42 },
  { x: 0.14, z: treeZ + 3.35, size: 0.64, angle: 0.14, wrap: 'teal', height: 0.46 },
  { x: 2.23, z: treeZ + 4.12, size: 0.50, angle: -0.18, wrap: 'red', height: 0.38 },
];

export const santaDecorations = treeLayers.flatMap(({ bottom }, branch) => {
  const count = 9 - branch * 2;
  return Array.from({ length: 3 }, (_, index) => {
    // Set each new bauble between two starting baubles at the front of its tier.
    const angle = (index - 0.5 - branch) * 2 * Math.PI / count + branch * 0.88 + 0.25;
    const radius = 0.21;
    const y = bottom + 0.24;
    const anchorY = y + radius + 0.15;
    const distance = foliageRadiusInBand(y - radius, anchorY) + radius + 0.06;
    const position = { x: Math.sin(angle) * distance, y, z: Math.cos(angle) * distance };
    return { branch, radius, position, anchor: { ...position, y: anchorY } };
  });
});

export const santaPath = {
  entrance: { x: -4.4, z: treeZ + 3.4 },
  work: { x: -0.32, z: treeZ + 4.04 },
  exit: { x: 4.7, z: treeZ + 3.6 },
};
