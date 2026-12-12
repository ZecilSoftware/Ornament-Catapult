import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createRoundPhysics } from '../src/physics.js';
import { createReindeerCrossing } from '../src/reindeer-crossing.js';
import { createScene } from '../src/scene.js';

test('the reindeer walks or runs from either side and pauses to laugh after a clean crossing', () => {
  const playfield = createScene();
  try {
    for (const [aspect, rolls, delay, gait, duration, direction] of [
      [390 / 844, [0, 0, 0], 9, 'hoof', 7.4, 1],
      [16 / 9, [0.5, 0.75, 0.75], 12.5, 'gallop', 3.3, -1],
    ]) {
      playfield.resize(aspect);
      playfield.camera.updateMatrixWorld();
      const { reindeer: model, camera } = playfield;
      const cues = [];
      const crossing = createReindeerCrossing({
        round: createRoundPhysics(), model, camera, random: () => rolls.shift() ?? 0,
        playCue: (cue) => cues.push(cue),
      });
      crossing.update(delay - 0.01, false);
      assert.equal(model.root.visible, false);
      crossing.update(0.02, false);
      assert.equal(model.root.visible, true);
      const projectedX = () => model.root.position.clone().add(new Vector3(0, 1.27, 0)).project(camera).x;
      assert.ok(Math.abs(projectedX() + direction * 1.18) < 0.001);
      for (let tick = 0; tick < Math.floor(duration / 0.05) - 2; tick += 1) crossing.update(0.05, false);
      assert.ok(cues.length > 5);
      assert.ok(cues.every((cue) => cue === gait));
      crossing.update(0.16, false);
      assert.equal(cues.at(-1), 'laugh');
      assert.ok(Math.abs(projectedX() - direction * 0.69) < 0.001);
      const pause = model.root.position.clone();
      crossing.update(0.6, false);
      assert.ok(model.root.position.equals(pause));
      assert.equal(cues.filter((cue) => cue === 'laugh').length, 1);
      for (let time = 0; time < 3; time += 0.05) crossing.update(0.05, false);
      assert.equal(model.root.visible, false);
      crossing.clear();
    }
  } finally {
    playfield.dispose();
  }
});

test('an ornament strike claims one hit and ends the crossing without a laugh', () => {
  const playfield = createScene();
  try {
    const { reindeer: model, camera } = playfield;
    playfield.resize(1.25);
    camera.updateMatrixWorld();
    const round = createRoundPhysics();
    const cues = [];
    const crossing = createReindeerCrossing({ round, model, camera, random: () => 0, playCue: (cue) => cues.push(cue) });
    crossing.update(9, false);
    for (let tick = 0; tick < 210; tick += 1) crossing.update(1 / 60, false);
    const { x, z } = model.root.position;
    const start = { x, y: 1.27, z: z + 2.1 };
    const velocity = { x: 0, y: 0, z: -60 };
    const segments = new Float32Array(240);
    assert.equal(round.traceAim(start, velocity, segments), 1);
    const first = round.launch(velocity, start);
    const second = round.launch(velocity, start);
    round.step(0.05);
    assert.equal(round.takeReindeerImpact()?.target, 'reindeer');
    assert.equal(Number(first.reindeerHit) + Number(second.reindeerHit), 1);
    assert.equal(round.takeReindeerImpact(), undefined);
    crossing.hit();
    crossing.update(0.16, false);
    assert.equal(model.root.visible, true);
    assert.ok(model.root.children[0].rotation.z > 0);
    assert.notEqual(round.traceAim(start, velocity, segments), 1);
    for (let tick = 0; tick < 240; tick += 1) crossing.update(1 / 60, false);
    assert.equal(cues.includes('laugh'), false);
    crossing.clear();
    assert.equal(model.root.visible, false);
  } finally {
    playfield.dispose();
  }
});
