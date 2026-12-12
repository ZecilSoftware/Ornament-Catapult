import { Quaternion, Vec3 } from 'cannon-es';
import { groundY, presents, santaDecorations, santaPath, santaPresents, treeLayers, treeZ } from './layout.js';

const arrival = 1.4;
const laugh = 2.2;
const tidy = 3.2;
const deliver = 4.2;
const toss = 5.1;
const hang = 6.15;
const depart = 9.35;
const leave = 11.45;
const visitChance = 0.2;
const revisitCooldown = 10;
const disturbanceDistance = 0.48;
const resetDistance = 0.24;
export const santaRecovery = { fall: 0.34, shake: 0.72, stand: 0.62 };

const lerp = (from, to, progress) => from + (to - from) * progress;

export function createSantaVisit(round, random = Math.random, onCue = () => {}, checkpoint, observe) {
  const disturbed = new Set(checkpoint?.disturbed);
  const carried = [];
  const gifts = [...round.gifts, ...round.extraGifts];
  const giftLayout = [...presents, ...santaPresents];
  const deliveries = new Set();
  const baublesInFlight = new Set();
  const hand = new Vec3(santaPath.work.x - 0.44, groundY + 1.2, santaPath.work.z - 0.15);
  const bag = new Vec3(santaPath.work.x + 0.42, groundY + 0.85, santaPath.work.z);
  let age = null;
  let phase = 'waiting';
  let cooldown = checkpoint?.cooldown ?? 0;
  let recovery = null;
  let visits = checkpoint?.visits ?? 0;

  function start() {
    if (age !== null || cooldown > 1e-9) return false;
    age = 0;
    phase = 'waiting';
    return true;
  }

  function disturb(index) {
    if (disturbed.has(index)) return;
    disturbed.add(index);
    if (age === null && cooldown === 0 && random() < visitChance) start();
  }

  function startTidying() {
    const nearby = gifts
      .map((body, index) => ({
        body, index, distance: Math.hypot(body.position.x, body.position.z - treeZ),
      }))
      .filter(({ body, distance }) => body.world && distance < 4.8)
      .sort((a, b) => Number(disturbed.has(b.index)) - Number(disturbed.has(a.index)) ||
        a.body.position.distanceSquared(bag) - b.body.position.distanceSquared(bag));

    for (const { body, index } of nearby.slice(0, 3)) {
      round.liftProp(body);
      const { x, z, height, angle } = giftLayout[index];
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

  function startDelivery() {
    for (const [index, body] of round.extraGifts.entries()) {
      if (body.world) continue;
      deliveries.add(index);
      body.quaternion.setFromEuler(0, santaPresents[index].angle, 0);
    }
  }

  function deliverGifts(progress) {
    for (const index of deliveries) {
      const body = round.extraGifts[index];
      const { x, z, height } = santaPresents[index];
      body.position.set(lerp(bag.x, x, progress),
        lerp(bag.y, groundY + height / 2, progress) + 0.72 * Math.sin(Math.PI * progress),
        lerp(bag.z, z, progress));
    }
  }

  const destination = new Vec3();
  const localPosition = new Vec3();

  function startToss() {
    for (const [index, { body, hanger }] of round.santaOrnaments.entries()) {
      if (body.world && hanger) continue;
      round.liftProp(body);
      baublesInFlight.add(index);
    }
  }

  function throwOrnaments(progress) {
    for (const index of baublesInFlight) {
      const { body } = round.santaOrnaments[index];
      const { branch, position } = santaDecorations[index];
      localPosition.set(position.x, position.y - treeLayers[branch].bottom, position.z);
      round.branches[branch].pointToWorldFrame(localPosition, destination);
      hand.lerp(destination, progress, body.position);
      body.position.y += 1.65 * Math.sin(Math.PI * progress);
      body.quaternion.setFromEuler(progress * 6, index + progress * 4, progress * 3);
    }
  }

  return {
    captureCheckpoint() {
      return { disturbed: [...disturbed], visits, cooldown: age === null ? Math.ceil(cooldown) : revisitCooldown };
    },
    start,
    get canStart() { return age === null && cooldown <= 1e-9; },
    get visits() { return visits; },
    get active() { return age !== null; },
    get phase() { return phase; },
    get age() { return age ?? 0; },
    get recovery() { return recovery; },
    deliveries,
    baublesInFlight,
    recordDisturbance(bursts) {
      for (const { impact } of bursts) disturb(impact.targetIndex);
      for (const [index, body] of gifts.entries()) {
        if (!body.world) continue;
        const home = giftLayout[index];
        const distance = Math.hypot(body.position.x - home.x, body.position.z - home.z);
        if (distance >= disturbanceDistance) disturb(index);
        else if (distance < resetDistance) disturbed.delete(index);
      }
    },
    hit() {
      recovery = 0;
      round.setSantaHittable(false);
    },
    update(elapsed) {
      cooldown = Math.max(0, cooldown - elapsed);
      if (age === null) return;
      if (recovery !== null) {
        recovery += elapsed;
        const duration = santaRecovery.fall + santaRecovery.shake + santaRecovery.stand;
        if (recovery < duration) return;
        // Resume the same action, even if the hit interrupted a placement or toss.
        elapsed = recovery - duration;
        recovery = null;
        round.setSantaHittable(true);
      }
      const previousAge = age;
      age += elapsed;
      if (age < arrival) return;
      if (previousAge < arrival) {
        visits += 1;
        onCue('arrival');
      }
      if (previousAge < laugh && age >= laugh && (visits - 1) % 3 === 0) onCue('laugh');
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
          if (carried.length > 0) onCue('present', carried.length);
          carried.length = 0;
        }
      }
      if (age >= deliver && previousAge < deliver) startDelivery();
      if (age >= deliver && previousAge < toss) {
        deliverGifts(Math.min(1, (age - deliver) / (toss - deliver)));
        if (age >= toss) {
          for (const index of deliveries) {
            round.deliverSantaGift(index);
            observe?.('delivery', { slot: presents.length + index, visit: visits });
            disturbed.delete(presents.length + index);
          }
          if (deliveries.size > 0) onCue('present', deliveries.size);
          deliveries.clear();
        }
      }
      if (age >= toss && previousAge < toss) {
        startToss();
        if (baublesInFlight.size > 0) onCue('toss');
      }
      if (age >= toss && previousAge < hang) {
        if (age >= hang) {
          round.hangSantaOrnaments(baublesInFlight);
          if (observe) for (const index of baublesInFlight) {
            observe('santaHanger', { body: round.santaOrnaments[index].body, visit: visits });
          }
          if (baublesInFlight.size > 0) onCue('hang', baublesInFlight.size);
          baublesInFlight.clear();
        } else {
          throwOrnaments((age - toss) / (hang - toss));
        }
      }

      if (age >= leave) {
        phase = 'gone';
        age = null;
        cooldown = revisitCooldown;
        round.removeSanta();
      } else if (age >= depart) {
        phase = 'leaving';
        const progress = (age - depart) / (leave - depart);
        round.moveSanta(lerp(work.x, exit.x, progress), lerp(work.z, exit.z, progress), 1.16);
      } else {
        if (age < deliver) phase = 'tidying';
        else if (deliveries.size > 0) phase = 'delivering';
        else if (baublesInFlight.size > 0) phase = 'tossing';
        else phase = 'watching';
        round.moveSanta(work.x, work.z, phase === 'watching' ? -0.27 : -0.65);
      }
    },
  };
}
