import { Box3, Vector3 } from 'three';

export function createFraming(subjects) {
  const corners = subjects.flatMap((subject) => {
    const { min, max } = new Box3().setFromObject(subject);
    return [min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
  });
  const direction = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const center = new Vector3();

  return function frame(camera, aspect) {
    // Turn toward the lane on narrow screens so the foreground takes less horizontal space.
    const side = Math.min(1, Math.max(0, (aspect - 0.65) / 0.95));
    const landscape = Math.min(1, Math.max(0, (aspect - 1.35) / 0.4));
    // Swing farther across the lane on wide screens so the tree and launcher span the canvas.
    const wide = Math.min(1, Math.max(0, (aspect - 2.05) / 0.4));
    const sideOffset = 0.38 + 0.62 * side + (1.55 + 2.9 * wide) * landscape;
    const elevation = 0.33 + (0.14 * Math.hypot(sideOffset, 1) - 0.33) * landscape;
    direction.set(-sideOffset, elevation, 1)
      .normalize();
    right.crossVectors(camera.up, direction).normalize();
    up.crossVectors(direction, right);
    const padding = 0.86;
    const verticalSlope = Math.tan(camera.fov * Math.PI / 360);
    const ySlope = verticalSlope * (padding + 0.045 * landscape);
    const horizontalSlope = verticalSlope * aspect;
    const xSlope = horizontalSlope * padding;

    // Each corner contributes a limit for the four sides of the padded viewing frustum.
    let left = -Infinity;
    let rightEdge = -Infinity;
    let bottom = -Infinity;
    let top = -Infinity;
    for (const point of corners) {
      const depth = point.dot(direction);
      const x = point.dot(right);
      const y = point.dot(up);
      left = Math.max(left, depth - x / xSlope);
      rightEdge = Math.max(rightEdge, depth + x / xSlope);
      bottom = Math.max(bottom, depth - y / ySlope);
      top = Math.max(top, depth + y / ySlope);
    }

    const distance = Math.max((left + rightEdge) / 2, (bottom + top) / 2);
    const centeredX = (rightEdge - left) * xSlope / 2;
    center.copy(right).multiplyScalar(centeredX)
      .addScaledVector(up, (top - bottom) * ySlope / 2);
    camera.aspect = aspect;
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);

    // Use spare width to shift the image without swinging the camera around the launcher.
    let projectedRight = -Infinity;
    for (const point of corners) {
      const depth = distance - point.dot(direction);
      projectedRight = Math.max(projectedRight, (point.dot(right) - centeredX) / (depth * horizontalSlope));
    }
    camera.filmOffset = (projectedRight - padding) * landscape * horizontalSlope * camera.getFilmWidth();
    camera.updateProjectionMatrix();
  };
}
