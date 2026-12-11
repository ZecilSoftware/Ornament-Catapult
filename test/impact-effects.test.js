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
  const shader = { uniforms: {}, vertexShader: ShaderLib.points.vertexShader, fragmentShader: ShaderLib.points.fragmentShader };
  scene.children[0].material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /gl_PointSize = size \* sparkSizeScale;/);
});

test('distance softening spares the foreground landing bursts and clears when disabled', () => {
  const scene = new Scene();
  const effects = createImpactEffects(scene, new PerspectiveCamera(), new Texture());
  const bursts = scene.getObjectsByProperty('name', 'impact-sparks');
  const strengths = bursts.slice(0, 2).map(({ material }) => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.points.vertexShader, fragmentShader: ShaderLib.points.fragmentShader };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /smoothstep\(26\.0, 52\.0, -mvPosition\.z\)/);
    assert.match(shader.fragmentShader, /diffuseColor\.a \*= 1\.0 - vParticleSoftening/);
    return shader.uniforms.particleSoftening;
  });
  effects.setParticleSoftening(true);
  const impact = { point: { x: 0, y: 0, z: -10 }, speed: 17 };
  effects.emit({ ...impact, target: 'tree' }, false);
  effects.emit({ ...impact, target: 'ground' }, false);
  assert.deepEqual(strengths.map(({ value }) => value), [0.24, 0]);
  effects.setParticleSoftening(false);
  assert.deepEqual(strengths.map(({ value }) => value), [0, 0]);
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

test('combo bloom builds on qualified bursts, caps, and expires after a gap', () => {
  const scene = new Scene();
  const effects = createImpactEffects(scene, new PerspectiveCamera(), new Texture());
  const impact = { point: { x: 0, y: 1, z: -10 }, speed: 17, target: 'ground' };
  const bursts = scene.getObjectsByProperty('name', 'impact-sparks');
  const intensity = (index) => bursts[index].material.color.r;
  effects.setBloomSources(true);
  const base = intensity(0);
  effects.addComboAwards(1);
  effects.emit(impact, false, true);
  effects.update(0.26, false);
  const low = intensity(0);
  effects.addComboAwards(20);
  effects.emit(impact, false, true);
  effects.emit(impact, false);
  effects.update(0.26, false);
  assert.ok(low > base && intensity(1) > low);
  assert.ok(intensity(1) <= base * 1.24);
  assert.equal(intensity(2), base);
  effects.update(2, false);
  effects.emit(impact, false, true);
  effects.update(0.26, false);
  assert.equal(intensity(3), base);
});

test('gift pulse and combo boost clear on motion preference, FX off, and reset', () => {
  const scene = new Scene();
  const effects = createImpactEffects(scene, new PerspectiveCamera(), new Texture());
  const point = { x: 2, y: 1, z: -10 };
  const pulse = scene.getObjectByName('gift-opening-pulse');
  const bursts = scene.getObjectsByProperty('name', 'impact-sparks');
  for (const clear of [
    () => effects.update(0, true),
    () => effects.setBloomSources(false),
    () => effects.clear(),
  ]) {
    effects.setBloomSources(true);
    const base = bursts[0].material.color.r;
    effects.pulseGift(point, true);
    assert.equal(pulse.visible, false);
    effects.pulseGift(point, false);
    assert.equal(pulse.visible, true);
    assert.equal(pulse.position.x, point.x);
    assert.equal(pulse.position.z, point.z);
    effects.addComboAwards(4);
    effects.emit({ point, speed: 17, target: 'ground' }, false, true);
    effects.update(0.1, false);
    assert.ok(pulse.material.opacity < 0.9 && pulse.scale.x > 0.48);
    assert.ok(bursts.some(({ material }) => material.color.r > base));
    clear();
    assert.equal(pulse.visible, false);
    assert.ok(bursts.every(({ material }) => material.color.r <= base));
    effects.clear();
  }
  effects.pulseGift(point, false);
  effects.update(0.22, false);
  assert.equal(pulse.visible, false);
});
