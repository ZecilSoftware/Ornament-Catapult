export function packVector({ x, y, z }) {
  return [x, y, z].map((value) => Math.round(value * 1000) / 1000);
}

export function packPose(position, quaternion) {
  const rotation = [quaternion.x, quaternion.y, quaternion.z, quaternion.w];
  return [...packVector(position), ...rotation.map((value) => Math.round(value * 10000) / 10000)];
}

export function applyPose(pose, position, quaternion) {
  position.set(pose[0], pose[1], pose[2]);
  quaternion.set(pose[3], pose[4], pose[5], pose[6]);
  quaternion.normalize();
}
