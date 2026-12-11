import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3 } from 'three';
import { groundY, treeZ } from '../src/layout.js';
import { createScene } from '../src/scene.js';

test('each gift toy can tumble to the snow and reset restores the intact gift', () => {
  const { scene, gifts, giftEffects, dispose } = createScene();
  const origin = gifts[0].position.clone();
  const paper = scene.getObjectByName('gift-wrapper-fragments');
  const seen = new Set();
  try {
    for (let interval = 0; interval < 20; interval += 1) {
      const rolls = [(interval + 0.5) / 20, 0.5];
      giftEffects.burst({
        origin,
        direction: { x: 0, z: 1 },
        impact: { targetIndex: 0 },
      }, () => rolls.shift());
      const toy = scene.children.find(({ name }) => name.startsWith('gift-toy-'));
      seen.add(toy.name);
      assert.equal(gifts[0].visible, false);
      assert.equal(paper.children.filter(({ visible }) => visible).length, 7);

      giftEffects.update(0.52);
      assert.ok(toy.position.y > origin.y + 1.4);
      assert.ok(Math.abs(toy.rotation.x) > 1);
      giftEffects.update(0.6);
      assert.ok(paper.children.every(({ visible }) => !visible));
      assert.ok(Math.abs(new Box3().setFromObject(toy, true).min.y - groundY) < 1e-6);
      assert.ok(Math.hypot(toy.position.x, toy.position.z - treeZ) <= 4.6 + 1e-6);
      assert.ok(toy.position.distanceTo(origin) > 2);

      giftEffects.clear();
      assert.equal(toy.parent, null);
      assert.equal(gifts[0].visible, true);
    }
    assert.equal(seen.size, 20);
  } finally {
    dispose();
  }
});
