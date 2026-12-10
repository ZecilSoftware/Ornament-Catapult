import { Box3, MathUtils, Vector3 } from 'three';

function boxCorners({ min, max }) {
  return [min.x, max.x].flatMap((x) =>
    [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
}

export function createFraming(subjects) {
  const corners = subjects.flatMap((subject) => boxCorners(new Box3().setFromObject(subject)));
  const meshCorners = [];
  for (const subject of subjects) {
    subject.traverse((object) => {
      if (!object.isMesh) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      for (const corner of boxCorners(object.geometry.boundingBox)) {
        meshCorners.push(corner.applyMatrix4(object.matrixWorld));
      }
    });
  }
  const direction = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const center = new Vector3();

  return function frame(camera, aspect) {
    // Keep the portrait camera pose on taller playfields and open up the lens vertically.
    const fittingAspect = Math.max(aspect, 0.68);
    const landscape = Math.min(1, Math.max(0, (aspect - 1.35) / 0.4));
    const wide = Math.min(1, Math.max(0, (aspect - 1.8) / 0.8));
    // Leave more lateral space between the tree and launcher as the playfield widens.
    const sideOffset = 0.30 + 0.60 * landscape + 0.65 * wide;
    const elevation = 0.55 + 0.35 * landscape + 0.25 * wide;
    direction.set(-sideOffset, elevation, 1)
      .normalize();
    right.crossVectors(camera.up, direction).normalize();
    up.crossVectors(direction, right);
    const padding = 0.86;
    const verticalSlope = Math.tan(camera.fov * Math.PI / 360);
    const ySlope = verticalSlope * (padding + 0.06 * landscape);
    const horizontalSlope = verticalSlope * fittingAspect;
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

    // Fit the height to the meshes in landscape. A whole-tree box pairs the wide
    // lower branches with the height of the narrow topper and wastes vertical space.
    if (landscape > 0) {
      let meshBottom = -Infinity;
      let meshTop = -Infinity;
      for (const point of meshCorners) {
        const depth = point.dot(direction);
        const y = point.dot(up);
        meshBottom = Math.max(meshBottom, depth - y / ySlope);
        meshTop = Math.max(meshTop, depth + y / ySlope);
      }
      bottom += (meshBottom - bottom) * landscape;
      top += (meshTop - top) * landscape;
    }

    const distance = Math.max((left + rightEdge) / 2, (bottom + top) / 2);
    const centeredX = (rightEdge - left) * xSlope / 2;
    center.copy(right).multiplyScalar(centeredX)
      .addScaledVector(up, (top - bottom) * ySlope / 2);
    camera.aspect = aspect;
    // Leave space for the ornament to move toward the foreground at full draw.
    const drawZoom = 1 - 0.15 * MathUtils.smoothstep(aspect, 0.5, 0.68);
    camera.zoom = aspect / fittingAspect * drawZoom;
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);

    // Place the launcher farther left in landscape, within the padded subject bounds.
    const preferredRight = 0.46;
    let projectedLeft = Infinity;
    let projectedRight = -Infinity;
    for (const point of corners) {
      const depth = distance - point.dot(direction);
      const x = (point.dot(right) - centeredX) / (depth * horizontalSlope);
      projectedLeft = Math.min(projectedLeft, x);
      projectedRight = Math.max(projectedRight, x);
    }
    const shift = Math.min(projectedRight - preferredRight, projectedLeft + padding);
    camera.filmOffset = shift * landscape * horizontalSlope * camera.getFilmWidth();
    // Taller portrait views have room to lower the composition. Fade out the
    // shift as the playfield gets shorter to preserve room below the ornament.
    const portraitDrop = 0.05 * Math.min(1, Math.max(0, (0.73 - aspect) / 0.16));
    const landscapeLift = 0.035 * landscape;
    // The wider bauble display shifts the fitted subjects right in tall playfields.
    const portraitShift = portraitDrop * 0.25;
    camera.setViewOffset(aspect, 1, aspect * portraitShift, landscapeLift - portraitDrop, aspect, 1);
  };
}
