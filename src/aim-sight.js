import { BufferGeometry, CanvasTexture, DynamicDrawUsage, Float32BufferAttribute, Points, PointsMaterial, SRGBColorSpace } from 'three';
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

  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const ink = dot.getContext('2d');
  ink.beginPath();
  ink.arc(16, 16, 12, 0, 2 * Math.PI);
  ink.fillStyle = '#fff0f4';
  ink.fill();
  ink.strokeStyle = '#671832';
  ink.lineWidth = 5;
  ink.stroke();
  const dotTexture = new CanvasTexture(dot);
  dotTexture.colorSpace = SRGBColorSpace;
  const endpoint = new Points(markerGeometry, new PointsMaterial({
    map: dotTexture,
    size: 12,
    sizeAttenuation: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    fog: false,
  }));
  endpoint.name = 'aim-endpoint';
  endpoint.renderOrder = sight.renderOrder + 2;
  endpoint.visible = false;
  scene.add(sight, heading, endpoint);

  function clearArc() {
    sight.visible = false;
    endpoint.visible = false;
  }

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
    clearArc,
    clear() {
      clearArc();
      heading.visible = false;
    },
    setReducedMotion(reducedMotion) {
      material.opacity = reducedMotion ? 0.65 : 0.9;
    },
    dispose() {
      dotTexture.dispose();
    },
  };
}
