import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, ShaderLib, Texture } from 'three';
import { createImpactEffects } from '../src/impact-effects.js';

test('tree and landing bursts mix quarter-sized and full-sized sparkles at both strength limits', () => {
  const scene = new Scene();
  const effects = createImpactEffects(scene, new PerspectiveCamera(), new Texture());
  for (const [target, speed, expectedSize] of [
    ['tree', 0, 1.02],
    ['ground', 0, 1.44],
    ['tree', 17, 1.72],
    ['ground', 17, 1.72],
  ]) {
    effects.emit({ point: { x: 0, y: 0, z: -10 }, target, speed }, true);
    const burst = scene.children.findLast(({ visible }) => visible);
    const sizeScales = burst.geometry.getAttribute('sparkSizeScale').array.slice(0, burst.geometry.drawRange.count);
    assert.equal(burst.material.size, expectedSize);
    assert.equal(Math.min(...sizeScales) * burst.material.size, expectedSize * 0.25);
    assert.equal(Math.max(...sizeScales) * burst.material.size, expectedSize);
    assert.ok(new Set(sizeScales).size > 2);
  }
  const shader = { vertexShader: ShaderLib.points.vertexShader };
  scene.children[0].material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /gl_PointSize = size \* sparkSizeScale;/);
});

test('sparkles spread 40% wider horizontally and reuse twelve capped burst slots', () => {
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
  const previousRadius = 2 * 0.85 * 1.65 * (age + 0.06);
  const previousRise = 2 * (0.45 * 1.65 * (age + 0.06) - 3 * age ** 2);
  assert.ok(Math.abs(Math.hypot(positions.getX(0), positions.getZ(0)) - 1.4 * previousRadius) < 1e-6);
  assert.ok(Math.abs(positions.getY(0) - previousRise) < 1e-6);

  for (let index = 0; index < 12; index += 1) effects.emit({ ...impact, target: 'tree' }, true);
  const pooledBursts = scene.getObjectsByProperty('name', 'impact-sparks');
  assert.equal(pooledBursts.length, 12);
  assert.equal(first.material.depthTest, true);
  assert.equal(first.renderOrder, 0);
  for (const burst of pooledBursts) {
    assert.equal(burst.visible, true);
    assert.equal(burst.geometry.getAttribute('position').count, 64);
    assert.equal(burst.geometry.drawRange.count, 64);
  }

  effects.clear();
  assert.ok(scene.children.every(({ visible }) => !visible));
});
