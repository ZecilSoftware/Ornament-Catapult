import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoundPhysics } from '../src/physics.js';
import { projectileRadius, treeZ } from '../src/layout.js';

test('the first tree contact removes the projectile at its contact pose', () => {
  const laneVelocity = { x: 0, y: 0, z: -14 };
  const shots = [
    { branchIndex: null, position: { x: 0, y: 0.55, z: treeZ + 1.8 } },
    { branchIndex: 0, position: { x: 0, y: 1.9, z: treeZ + 4 } },
    { branchIndex: 1, position: { x: 0, y: 3.25, z: treeZ + 4 } },
    { branchIndex: 2, position: { x: 0, y: 4.9, z: treeZ + 4 } },
  ];

  for (const { branchIndex, position } of shots) {
    const round = createRoundPhysics();
    round.launch(laneVelocity, position);

    let impact;
    for (let frame = 0; frame < 30 && !impact; frame += 1) impact = round.step(0.08);
    assert.ok(impact);
    assert.equal(impact.branchIndex, branchIndex);
    assert.equal(impact.source, 'projectile');
    assert.equal(impact.target, 'tree');
    assert.ok(impact.speed > 0);
    assert.equal(round.projectile.world, null);

    const center = round.projectile.position.clone();
    assert.ok(Math.abs(center.distanceTo(impact.point) - projectileRadius) < 1e-9);
    assert.equal(round.step(0.08), undefined);
    assert.deepEqual(round.projectile.position, center);
  }
});

test('ground contact keeps the projectile in play and does not emit a tree impact', () => {
  const round = createRoundPhysics();
  round.launch({ x: 0, y: -5, z: 0 }, { x: 0, y: 0.6, z: 0 });

  let bounced = false;
  for (let frame = 0; frame < 30 && !bounced; frame += 1) {
    assert.equal(round.step(1 / 60), undefined);
    bounced = round.projectile.velocity.y > 0;
  }

  assert.ok(bounced);
  assert.ok(round.projectile.world);
});
