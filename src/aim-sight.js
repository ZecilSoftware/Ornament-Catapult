import { DynamicDrawUsage } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

export function createAimSight(scene) {
  // Forty segments at 20 samples per second show up to two seconds of flight.
  const segments = new Float32Array(40 * 6);
  const geometry = new LineSegmentsGeometry().setPositions(segments);
  const buffer = geometry.getAttribute('instanceStart').data.setUsage(DynamicDrawUsage);
  const material = new LineMaterial({
    color: 0xf12958,
    linewidth: 2.5,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const sight = new LineSegments2(geometry, material);
  sight.name = 'aim-sight';
  sight.visible = false;
  sight.frustumCulled = false;
  scene.add(sight);

  return {
    show(round, position, velocity) {
      geometry.instanceCount = round.traceAim(position, velocity, segments);
      buffer.needsUpdate = true;
      sight.visible = geometry.instanceCount > 0;
    },
    clear() {
      sight.visible = false;
    },
    setReducedMotion(reducedMotion) {
      material.opacity = reducedMotion ? 0.65 : 0.9;
    },
  };
}
