import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Points, PointsMaterial } from 'three';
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

  const markerGeometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
  const heading = new Points(markerGeometry, new PointsMaterial({
    color: 0xffdf85, size: 5, sizeAttenuation: false, depthTest: false, toneMapped: false, fog: false,
  }));
  heading.name = 'aim-heading';
  heading.visible = false;
  heading.renderOrder = 1;
  const endpoint = new Points(markerGeometry, new PointsMaterial({
    color: 0xff7797, size: 5, sizeAttenuation: false, depthWrite: false, toneMapped: false, fog: false,
  }));
  endpoint.visible = false;
  scene.add(sight, heading, endpoint);

  return {
    showHeading(origin, direction) {
      heading.position.copy(origin).addScaledVector(direction, 8);
      heading.visible = true;
    },
    showArc(round, position, velocity) {
      geometry.instanceCount = round.traceAim(position, velocity, segments);
      buffer.needsUpdate = true;
      sight.visible = geometry.instanceCount > 0;
      endpoint.visible = sight.visible;
      if (endpoint.visible) endpoint.position.fromArray(segments, geometry.instanceCount * 6 - 3);
    },
    clear() {
      sight.visible = false;
      heading.visible = false;
      endpoint.visible = false;
    },
    setReducedMotion(reducedMotion) {
      material.opacity = reducedMotion ? 0.65 : 0.9;
    },
  };
}
