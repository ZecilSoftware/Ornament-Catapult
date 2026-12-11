import { Quaternion, Vec3 } from 'cannon-es';
import { groundY, presents, santaDecorations, santaPath, santaPresents, treeLayers, treeZ } from './layout.js';

const arrival = 1.4;
const tidy = 3.2;
const deliver = 4.2;
const toss = 5.1;
const hang = 6.15;
const depart = 9.35;
const leave = 11.45;

const lerp = (from, to, progress) => from + (to - from) * progress;

export function createSantaVisit(round, random = Math.random) {
  const disturbed = new Set();
  const carried = [];
  const hand = new Vec3(santaPath.work.x - 0.44, groundY + 1.2, santaPath.work.z - 0.15);
  const bag = new Vec3(santaPath.work.x + 0.42, groundY + 0.85, santaPath.work.z);
  let age = null;
  let phase = 'waiting';
  let flinch = 0;

  function disturb(index) {
    if (disturbed.has(index)) return;
    disturbed.add(index);
    if (disturbed.size >= 2 || random() < 0.5) age = 0;
  }

  function startTidying() {
    const nearby = round.gifts
      .map((body, index) => ({
        body, index, distance: Math.hypot(body.position.x, body.position.z - treeZ),
      }))
      .filter(({ body, distance }) => body.world && distance < 4.8)
      .sort((a, b) => Number(disturbed.has(b.index)) - Number(disturbed.has(a.index)) ||
        a.body.position.distanceSquared(bag) - b.body.position.distanceSquared(bag));

    for (const { body, index } of nearby.slice(0, 3)) {
      if (!round.liftGift(index)) continue;
      const { x, z, height, angle } = presents[index];
      carried.push({
        body,
        from: body.position.clone(),
        rotation: body.quaternion.clone(),
        target: new Vec3(x, groundY + height / 2, z),
        upright: new Quaternion().setFromEuler(0, angle + 0.12, 0),
      });
    }
  }

  function moveGifts(progress) {
    for (const { body, from, rotation, target, upright } of carried) {
      from.lerp(target, progress, body.position);
      body.position.y += 0.7 * Math.sin(Math.PI * progress);
      rotation.slerp(upright, progress, body.quaternion);
    }
  }

  function deliverGifts(progress) {
    for (const [index, body] of round.extraGifts.entries()) {
      const { x, z, height } = santaPresents[index];
      body.position.set(lerp(bag.x, x, progress),
        lerp(bag.y, groundY + height / 2, progress) + 0.72 * Math.sin(Math.PI * progress),
        lerp(bag.z, z, progress));
    }
  }

  const destination = new Vec3();
  const localPosition = new Vec3();

  function throwOrnaments(progress) {
    for (const [index, { body }] of round.santaOrnaments.entries()) {
      const { branch, position } = santaDecorations[index];
      localPosition.set(position.x, position.y - treeLayers[branch].bottom, position.z);
      round.branches[branch].pointToWorldFrame(localPosition, destination);
      hand.lerp(destination, progress, body.position);
      body.position.y += 1.65 * Math.sin(Math.PI * progress);
      body.quaternion.setFromEuler(progress * 6, index + progress * 4, progress * 3);
    }
  }

  return {
    get active() { return age !== null && age < leave; },
    get phase() { return phase; },
    get age() { return age ?? 0; },
    get flinch() { return flinch; },
    recordDisturbance(bursts) {
      if (age !== null) return;
      for (const { impact } of bursts) {
        disturb(impact.targetIndex);
        if (age !== null) return;
      }
      for (const [index, body] of round.gifts.entries()) {
        const home = presents[index];
        if (!body.world || Math.hypot(body.position.x - home.x, body.position.z - home.z) < 0.48) continue;
        disturb(index);
        if (age !== null) return;
      }
    },
    hit() {
      flinch = 1;
    },
    update(elapsed) {
      if (age === null || age >= leave) return;
      const previousAge = age;
      age += elapsed;
      flinch = Math.max(0, flinch - elapsed * 3.8);
      if (age < arrival) return;
      const { entrance, work, exit } = santaPath;
      if (age < tidy) {
        phase = 'entering';
        const progress = (age - arrival) / (tidy - arrival);
        round.moveSanta(lerp(entrance.x, work.x, progress), lerp(entrance.z, work.z, progress), 1);
        return;
      }

      // Process milestones in order so a completed action is committed before the next starts.
      if (previousAge < tidy) startTidying();
      if (previousAge < deliver) {
        moveGifts(Math.min(1, (age - tidy) / (deliver - tidy)));
        if (age >= deliver) {
          for (const { body } of carried) round.placeGift(body);
          carried.length = 0;
        }
      }
      if (age >= deliver && previousAge < toss) {
        deliverGifts(Math.min(1, (age - deliver) / (toss - deliver)));
        if (age >= toss) {
          for (const body of round.extraGifts) round.placeGift(body);
        }
      }
      if (age >= toss && previousAge < hang) {
        if (age >= hang) round.hangSantaOrnaments();
        else throwOrnaments((age - toss) / (hang - toss));
      }

      if (age >= leave) {
        phase = 'gone';
        round.removeSanta();
      } else if (age >= depart) {
        phase = 'leaving';
        const progress = (age - depart) / (leave - depart);
        round.moveSanta(lerp(work.x, exit.x, progress), lerp(work.z, exit.z, progress), 1.16);
      } else {
        phase = age >= hang ? 'watching' : age >= toss ? 'tossing' : age >= deliver ? 'delivering' : 'tidying';
        round.moveSanta(work.x, work.z, phase === 'watching' ? -0.27 : -0.65);
      }
    },
  };
}
