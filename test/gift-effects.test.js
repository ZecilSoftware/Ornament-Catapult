import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3 } from 'three';
import { groundY, presents, treeZ, trunk } from '../src/layout.js';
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

test('nine gifts fit around the trunk and burst independently with matching wrapping', () => {
  const { scene, gifts, giftEffects, dispose } = createScene();
  const paper = scene.getObjectByName('gift-wrapper-fragments');
  const boxes = gifts.map((gift) => new Box3().setFromObject(gift));
  const wrapMaterials = gifts.map((gift) => gift.children[0].children[0].material);
  try {
    assert.equal(gifts.length, 9);
    assert.equal(new Set(wrapMaterials).size, 5);
    assert.equal(new Set(presents.map(({ size }) => size)).size, gifts.length);
    for (const [index, box] of boxes.entries()) {
      const gift = gifts[index];
      const { x, z } = gift.position;
      assert.ok(Math.hypot(x, z - treeZ) < 4);
      assert.ok(Math.hypot(Math.max(box.min.x, -box.max.x, 0),
        Math.max(box.min.z - treeZ, treeZ - box.max.z, 0)) > trunk.radius * 1.18);
      assert.ok(boxes.slice(index + 1).every((other) => !box.intersectsBox(other)));

      giftEffects.burst({
        origin: gift.position,
        direction: { x: 0, z: 1 },
        impact: { targetIndex: index },
      });
      assert.equal(gift.visible, false);
      assert.equal(paper.children[index * 7].material, wrapMaterials[index]);
      assert.equal(scene.children.filter(({ name }) => name.startsWith('gift-toy-')).length, index + 1);
    }
    assert.equal(paper.children.filter(({ visible }) => visible).length, gifts.length * 7);

    giftEffects.clear();
    assert.ok(gifts.every(({ visible }) => visible));
    assert.ok(paper.children.every(({ visible }) => !visible));
    assert.ok(scene.children.every(({ name }) => !name.startsWith('gift-toy-')));
  } finally {
    dispose();
  }
});
