import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, Texture } from 'three';
import { createImpactEffects } from '../src/impact-effects.js';

test('sparkles double the original travel and reuse twelve capped burst slots', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const effects = createImpactEffects(scene, camera, new Texture());
  const impact = { point: { x: 0, y: 0, z: -10 }, speed: 17 };

  effects.emit({ ...impact, target: 'ground' }, true);
  const [first] = scene.children;
  assert.equal(first.material.depthTest, false);
  assert.equal(effects.getCamera(), camera);

  const age = 0.1;
  effects.update(age, true);
  const positions = first.geometry.getAttribute('position');
  const originalRadius = 0.85 * 1.65 * (age + 0.06);
  const originalRise = 0.45 * 1.65 * (age + 0.06) - 3 * age ** 2;
  assert.ok(Math.abs(Math.hypot(positions.getX(0), positions.getZ(0)) - 2 * originalRadius) < 1e-6);
  assert.ok(Math.abs(positions.getY(0) - 2 * originalRise) < 1e-6);

  for (let index = 0; index < 12; index += 1) effects.emit({ ...impact, target: 'tree' }, true);
  assert.equal(scene.children.length, 12);
  assert.equal(first.material.depthTest, true);
  assert.equal(first.renderOrder, 0);
  for (const burst of scene.children) {
    assert.equal(burst.visible, true);
    assert.equal(burst.geometry.getAttribute('position').count, 64);
    assert.equal(burst.geometry.drawRange.count, 64);
  }

  effects.clear();
  assert.ok(scene.children.every(({ visible }) => !visible));
});
