import {
  Body, Box, Cylinder, ObjectCollisionMatrix, Plane, PointToPointConstraint, Quaternion, RaycastResult, Sphere, Vec3, World,
} from 'cannon-es';
import {
  decorations, evergreenLayers, frostyShape, groundY, launchOrigin, parkingMarkerRadius, presents, projectileRadius, santaDecorations, santaPresents, sideTrees,
  sideTreeTrunk, treeLayers, treeScale, treeStar, treeZ, trunk,
} from './layout.js';
import { applyPose, packPose, packVector } from './checkpoint-pose.js';

export const fixedStep = 1 / 60;
const maxSubsteps = 5;
const maxCollisionSubsteps = 8;
const hangerBreakForce = 8;
const hangerLoadTolerance = 0.005;
const maxDislodgedSpeed = 6;
const minimumSecondarySpeed = 0.75;
const minimumMotionTransfer = 0.05;
const playerShotSource = { player: true };
const propTravelThreshold = 0.65;
const standardShotMass = 0.5;
const heavyShotMass = 1.25;
const projectileLinearDamping = 0.01;
const treeGroup = 1;
const projectileGroup = 2;
const propGroup = 4;
const groundGroup = 8;
const santaGroup = 16;
const reindeerGroup = 32;
const frostyGroup = 64;
const costumeGroup = 128;
const maxGlancingApproach = 0.55;
const minimumRicochetSpeed = 16;
const ricochetRetention = 0.8;

function collisionSubsteps(speed) {
  const distance = speed * fixedStep;
  // A fast shot can cross a thin collider between ticks. Limit travel to
  // about one projectile radius per collision step at supported launch speeds.
  if (distance <= 2 * projectileRadius) return 1;
  return Math.min(maxCollisionSubsteps, Math.ceil(distance / projectileRadius));
}

function contactPoint(body, contact) {
  const offset = contact.bi === body ? contact.ri : contact.rj;
  const { x, y, z } = body.position.vadd(offset);
  return { x, y, z };
}

export function createRoundPhysics({ observe, canOpenGift, trackGiftSlides = false, trackOrnamentTreeHits = false } = {}) {
  const world = new World({ gravity: new Vec3(0, -9.81, 0), allowSleep: true });
  // The world swaps these each step. Use body IDs so removing a shot preserves other contacts.
  world.collisionMatrix = new ObjectCollisionMatrix();
  world.collisionMatrixPrevious = new ObjectCollisionMatrix();
  world.solver.iterations = 16;
  world.defaultContactMaterial.restitution = 0.24;

  const ground = new Body({
    shape: new Plane(),
    position: new Vec3(0, groundY, 0),
    collisionFilterGroup: groundGroup,
  });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);

  // Only loose ornaments in Bank Holiday gain the matching tree collision mask.
  const treeMask = projectileGroup | (trackOrnamentTreeHits ? propGroup : 0);
  const looseOrnamentMask = projectileGroup | propGroup | groundGroup | (trackOrnamentTreeHits ? treeGroup : 0);
  const tree = new Body({
    position: new Vec3(0, 0, treeZ),
    collisionFilterGroup: treeGroup,
    collisionFilterMask: treeMask,
  });
  tree.addShape(new Cylinder(trunk.radius, trunk.radius * 1.18, trunk.height, 12),
    new Vec3(0, trunk.height / 2, 0));
  world.addBody(tree);

  const sideTreeBodies = sideTrees.map(({ x, z, height }) => {
    const body = new Body({
      position: new Vec3(x, groundY, z),
      collisionFilterGroup: treeGroup,
      collisionFilterMask: treeMask,
    });
    for (const layer of evergreenLayers(height)) {
      // A tiny tip radius keeps Cannon's convex faces well formed at the visible cone tip.
      body.addShape(new Cylinder(0.01, layer.radius, layer.height, 8), new Vec3(0, layer.y, 0));
    }
    const stem = sideTreeTrunk(height);
    body.addShape(new Cylinder(stem.radius, stem.radius, stem.height, 8), new Vec3(0, stem.height / 2, 0));
    world.addBody(body);
    return body;
  });
  const sideTreeIndices = new Map(sideTreeBodies.map((body, index) => [body, index]));

  const branches = treeLayers.map(({ radius, bottom, height, tipRadius }, index) => {
    const body = new Body({
      mass: 4 - index,
      position: new Vec3(0, bottom, treeZ),
      collisionFilterGroup: treeGroup,
      collisionFilterMask: treeMask,
    });
    body.addShape(new Cylinder(tipRadius, radius, height, 12), new Vec3(0, height / 2, 0));
    if (index === treeLayers.length - 1) {
      const { position, points, outerRadius, depth, bevel, yaw } = treeStar;
      // The prism connects the star's outer tips and includes the bevel.
      const starRadius = (outerRadius + Math.SQRT2 * bevel) * treeScale;
      const thickness = (depth + 2 * bevel) * treeScale;
      const orientation = new Quaternion().setFromEuler(-Math.PI / 2, yaw, 0, 'YXZ');
      body.addShape(new Cylinder(starRadius, starRadius, thickness, points),
        new Vec3(position.x, position.y - bottom, position.z), orientation);
    }
    world.addBody(body);
    world.addConstraint(new PointToPointConstraint(tree, new Vec3(0, bottom, 0), body, new Vec3()));
    return body;
  });

  const branchIndices = new Map(branches.map((body, index) => [body, index]));
  function makeHanger(body, { branch, position, anchor }) {
    return new PointToPointConstraint(
      branches[branch], new Vec3(anchor.x, anchor.y - treeLayers[branch].bottom, anchor.z),
      body, new Vec3(anchor.x - position.x, anchor.y - position.y, anchor.z - position.z),
    );
  }

  function makeOrnament(layout) {
    const { branch, position, radius } = layout;
    const body = new Body({
      mass: 0.24,
      position: new Vec3(position.x, position.y, treeZ + position.z),
      shape: new Sphere(radius),
      angularDamping: 0.45,
      collisionFilterGroup: propGroup,
      collisionFilterMask: projectileGroup | propGroup | groundGroup,
    });
    return { body, hanger: makeHanger(body, layout), branch };
  }

  const ornaments = decorations.map(makeOrnament);
  const santaOrnaments = santaDecorations.map(makeOrnament);
  const allOrnaments = [...ornaments, ...santaOrnaments];
  for (const { body, hanger } of ornaments) {
    world.addBody(body);
    world.addConstraint(hanger);
  }

  function makeGift({ x, z, size, angle, height }) {
    const body = new Body({
      mass: 0.65 + size,
      position: new Vec3(x, groundY + height / 2, z),
      shape: new Box(new Vec3(size / 2, height / 2, size * 0.42)),
      collisionFilterGroup: propGroup,
      collisionFilterMask: projectileGroup | propGroup | groundGroup,
    });
    body.quaternion.setFromEuler(0, angle, 0);
    return body;
  }

  const gifts = presents.map(makeGift);
  const extraGifts = santaPresents.map(makeGift);
  for (const gift of gifts) world.addBody(gift);

  const reactionBodies = [...branches, ...ornaments.map(({ body }) => body), ...gifts];
  for (const body of reactionBodies) {
    // Keep the layout pose through flight. Only the first tree contact wakes the scene.
    body.allowSleep = false;
    body.sleep();
  }

  const previewPosition = new Vec3();
  const previewVelocity = new Vec3();
  const segmentStart = new Vec3();
  const previewHit = new RaycastResult();
  const rayOptions = {
    collisionFilterGroup: projectileGroup,
    collisionFilterMask: treeGroup | propGroup | santaGroup | reindeerGroup | frostyGroup,
    skipBackfaces: true,
  };

  function traceAim(position, velocity, segments) {
    if (position.y < groundY) return 0;
    previewPosition.copy(position);
    previewVelocity.copy(velocity);
    let count = 0;
    for (let offset = 0; offset < segments.length; offset += 6) {
      segmentStart.copy(previewPosition);
      // Sample every third fixed tick with cannon-es damping and integration order.
      for (let step = 0; step < 3; step += 1) {
        const substeps = collisionSubsteps(previewVelocity.length());
        const dt = fixedStep / substeps;
        const damping = (1 - projectileLinearDamping) ** dt;
        for (let substep = 0; substep < substeps; substep += 1) {
          previewVelocity.scale(damping, previewVelocity);
          previewVelocity.addScaledVector(dt, world.gravity, previewVelocity);
          previewPosition.addScaledVector(dt, previewVelocity, previewPosition);
        }
      }
      // Clip to the infinite snow plane before querying the bounded scene colliders.
      const hitsGround = previewPosition.y < groundY;
      if (hitsGround) {
        const fraction = (segmentStart.y - groundY) / (segmentStart.y - previewPosition.y);
        segmentStart.lerp(previewPosition, fraction, previewPosition);
      }
      const hit = world.raycastClosest(segmentStart, previewPosition, rayOptions, previewHit);
      const end = hit ? previewHit.hitPointWorld : previewPosition;
      segments[offset] = segmentStart.x;
      segments[offset + 1] = segmentStart.y;
      segments[offset + 2] = segmentStart.z;
      segments[offset + 3] = end.x;
      segments[offset + 4] = end.y;
      segments[offset + 5] = end.z;
      count += 1;
      if (hit || hitsGround) break;
    }
    return count;
  }

  const roles = new Map([[ground, { role: 'ground', index: null }]]);
  const ornamentsByBody = new Map(ornaments.map((ornament, index) => {
    roles.set(ornament.body, { role: 'decoration', index });
    return [ornament.body, ornament];
  }));
  [...gifts, ...extraGifts].forEach((body, index) => roles.set(body, { role: 'present', index }));
  const toys = [];
  const toySlots = new Set();
  let nextToyIndex = gifts.length + extraGifts.length;
  const giftSlides = new Map();

  let accumulated = 0;
  let tick = 0;
  let firstTreeImpact;
  let nextReactionId = 1;
  const pendingHits = new Map();
  let treeImpacts = [];
  const pendingGiftBursts = new Map();
  let giftBursts = [];
  const directHits = new Map();
  const attachedShots = new Map();
  const dislodgedBodies = new Set();
  const liftedProps = new Map();
  let nextDecorationIndex = ornaments.length;
  const santa = new Body({
    type: Body.KINEMATIC,
    collisionFilterGroup: santaGroup,
    collisionFilterMask: projectileGroup,
  });
  santa.addShape(new Box(new Vec3(0.41, 0.67, 0.31)), new Vec3(0, 0.83, 0));
  santa.addShape(new Sphere(0.38), new Vec3(0, 1.72, 0));
  let santaHittable = true;
  let santaImpacts = [];
  const reindeer = new Body({
    type: Body.KINEMATIC,
    collisionFilterGroup: reindeerGroup,
    collisionFilterMask: projectileGroup,
  });
  reindeer.addShape(new Box(new Vec3(0.81, 0.41, 0.43)), new Vec3(0, 1.27, 0));
  reindeer.addShape(new Sphere(0.32), new Vec3(0.94, 2.06, 0));
  let reindeerImpact;
  const reindeerBells = new Set();
  const snowmen = [];
  const snowmanTargets = new Map();
  const pendingSnowmanHits = new Map();
  let snowmanImpacts = [];

  function moveSnowmanCollider(collider) {
    collider.aabbNeedsUpdate = true;
    collider.collisionFilterMask = projectileGroup;
    if (!collider.world) world.addBody(collider);
  }

  function addSnowman() {
    const body = new Body({ type: Body.KINEMATIC, collisionFilterGroup: frostyGroup });
    for (const { y, radius } of frostyShape.body) body.addShape(new Sphere(radius), new Vec3(0, y, 0));
    const { halfWidth, halfHeight } = frostyShape.hat;
    const hatShape = () => new Box(new Vec3(halfWidth, halfHeight, halfWidth));
    const wornHat = new Body({
      type: Body.KINEMATIC, shape: hatShape(), collisionFilterGroup: frostyGroup,
    });
    const looseHat = new Body({
      mass: 0.22,
      shape: hatShape(),
      collisionFilterGroup: costumeGroup,
      collisionFilterMask: groundGroup,
      linearDamping: 0.36,
      angularDamping: 0.42,
    });
    const snowman = {
      index: snowmen.length,
      body,
      head: body.shapes.at(-1),
      wornHat,
      looseHat,
      move(position, hatPosition, hatOrientation) {
        body.position.copy(position);
        moveSnowmanCollider(body);
        if (hatPosition) {
          wornHat.position.copy(hatPosition);
          if (hatOrientation) wornHat.quaternion.copy(hatOrientation);
          moveSnowmanCollider(wornHat);
        } else if (wornHat.world) {
          world.removeBody(wornHat);
        }
      },
      remove() {
        if (body.world) world.removeBody(body);
        if (wornHat.world) world.removeBody(wornHat);
      },
      dropHat(position, orientation, velocity) {
        looseHat.position.copy(position);
        looseHat.quaternion.copy(orientation);
        if (velocity) {
          const length = Math.hypot(velocity.x, velocity.z) || 1;
          looseHat.velocity.set(velocity.x * 2.1 / length, 1.65, velocity.z * 2.1 / length);
          looseHat.angularVelocity.set(8, 4, -6);
        } else {
          looseHat.velocity.setZero();
          looseHat.angularVelocity.setZero();
        }
        looseHat.aabbNeedsUpdate = true;
        if (!looseHat.world) world.addBody(looseHat);
        looseHat.wakeUp();
      },
      liftHat() {
        if (looseHat.world) world.removeBody(looseHat);
      },
    };
    snowmen.push(snowman);
    snowmanTargets.set(body, snowman);
    snowmanTargets.set(wornHat, snowman);
    return snowman;
  }

  let secondaryImpacts = [];
  let detachments = [];
  let movedProps = [];
  const scoredTravel = new WeakSet();
  const travelOrigins = new Map();
  const reportedPairs = new Set();
  const motionSource = new WeakMap();
  const hangerLoadSource = new WeakMap();
  const strainedHangers = new Map();
  const contactCauses = new Map();
  const motionTransfers = new Map();
  const velocityAtContact = new Vec3();
  const contactPosition = new Vec3();

  function sourceId(source) {
    if (source === 'santa') return -1;
    return source?.player ? source.reactionId ?? 0 : null;
  }

  const restoredSources = new Map([[0, playerShotSource], [-1, 'santa']]);
  function restoreSource(id) {
    if (id === null) return undefined;
    if (!restoredSources.has(id)) restoredSources.set(id, { player: true, reactionId: id });
    return restoredSources.get(id);
  }

  function captureProp(body) {
    const pose = packPose(body.position, body.quaternion);
    const origin = travelOrigins.get(body);
    const moving = body.sleepState !== Body.SLEEPING;
    return [pose, moving ? [...packVector(body.velocity), ...packVector(body.angularVelocity)] : null,
      sourceId(motionSource.get(body)), scoredTravel.has(body) ? 1 : 0, origin ? packVector(origin) : null];
  }

  function restoreProp(body, [pose, speed, source, spent, origin]) {
    applyPose(pose, body.position, body.quaternion);
    if (speed) {
      body.wakeUp();
      body.velocity.set(...speed.slice(0, 3));
      body.angularVelocity.set(...speed.slice(3));
    } else body.sleep();
    body.aabbNeedsUpdate = true;
    motionSource.set(body, restoreSource(source));
    if (spent) scoredTravel.add(body);
    if (origin) travelOrigins.set(body, new Vec3(...origin));
  }

  function transferMotion(body, strength, source) {
    if (body.type !== Body.DYNAMIC) return;
    const current = motionTransfers.get(body);
    if (!current || strength > current.strength || (strength === current.strength && source?.player)) {
      const role = roles.get(body)?.role;
      const movableProp = role === 'present' || role === 'toy' ||
        (role === 'decoration' && !ornamentsByBody.get(body)?.hanger);
      const trackTravel = source?.reactionId !== undefined && movableProp && !scoredTravel.has(body) &&
        (motionSource.get(body) !== source || !travelOrigins.has(body));
      motionTransfers.set(body, { strength, source, origin: trackTravel ? body.position.clone() : undefined });
    }
  }

  function contactApproach(body, offset, normal) {
    body.position.vadd(offset, contactPosition);
    body.getVelocityAtWorldPoint(contactPosition, velocityAtContact);
    return velocityAtContact.dot(normal);
  }

  function trackContact(contact) {
    const previous = contactCauses.get(contact);
    if (previous) return previous;
    const { bi, bj, ri, rj, ni } = contact;
    const approachA = contactApproach(bi, ri, ni);
    const approachB = -contactApproach(bj, rj, ni);
    const speed = approachA + approachB;
    let source;
    if (speed >= minimumMotionTransfer) {
      const aDrives = approachA >= approachB;
      source = motionSource.get(aDrives ? bi : bj);
      const driver = aDrives ? bi : bj;
      const recipient = aDrives ? bj : bi;
      transferMotion(recipient, speed, source);
      if (trackOrnamentTreeHits && speed >= minimumSecondarySpeed && source?.player &&
          recipient.collisionFilterGroup === treeGroup && roles.get(driver)?.role === 'decoration' &&
          !attachedShots.has(driver) && !ornamentsByBody.get(driver)?.hanger) {
        observe?.('ornamentTreeHit');
      }
      const role = trackGiftSlides && roles.get(recipient);
      if (role?.role === 'present' && role.index < gifts.length && driver !== ground) {
        const pending = giftSlides.get(recipient);
        if (pending?.driver !== driver) {
          giftSlides.delete(recipient);
          if (source?.player && roles.get(driver)?.role === 'decoration' &&
              !ornamentsByBody.get(driver)?.hanger && !attachedShots.has(driver)) {
            giftSlides.set(recipient, { driver, origin: recipient.position.clone() });
          }
        }
      }
    } else if (Math.abs(approachA) < minimumMotionTransfer && Math.abs(approachB) < minimumMotionTransfer) {
      // The solver can separate an overlapping placement even at zero closing speed.
      if (motionSource.get(bi) === 'santa') transferMotion(bj, 0, 'santa');
      if (motionSource.get(bj) === 'santa') transferMotion(bi, 0, 'santa');
    }
    const cause = { speed, playerCaused: Boolean(source?.player), reactionId: source?.reactionId };
    contactCauses.set(contact, cause);
    return cause;
  }

  function releaseAttachedShot(attachedShot, contact, source) {
    const { body } = attachedShot;
    // Release before the solver so the loose ornament receives the collision impulse.
    attachedShots.delete(body);
    attachedShot.attachment = null;
    body.type = Body.DYNAMIC;
    dislodgedBodies.add(body);
    motionSource.set(body, source);
    const { reactionId } = source;
    if (reactionId !== undefined && !scoredTravel.has(body)) travelOrigins.set(body, body.position.clone());
    body.collisionFilterMask = looseOrnamentMask;
    detachments.push({ point: contactPoint(body, contact), reactionId,
      ...(observe && { replaced: attachedShot }) });
  }

  function launch({ x, y, z }, position = launchOrigin, heavyShot = false, freezeShot = false) {
    const ammoImpact = heavyShot ? { superBauble: true } : {};
    const projectile = new Body({
      mass: heavyShot ? heavyShotMass : standardShotMass,
      allowSleep: false,
      linearDamping: projectileLinearDamping,
      shape: new Sphere(projectileRadius),
      collisionFilterGroup: projectileGroup,
      collisionFilterMask: treeGroup | propGroup | groundGroup | santaGroup | reindeerGroup | frostyGroup,
    });
    const shot = {
      body: projectile,
      grounded: false,
      groundImpactSpeed: 0,
      hitPresent: false,
      impact: null,
      ricocheted: false,
      santaImpact: null,
      reindeerHit: false,
      frostyImpact: null,
      attachment: null,
    };
    motionSource.set(projectile, playerShotSource);
    projectile.addEventListener('collide', ({ body, contact }) => {
      trackContact(contact);
      if (shot.impact) {
        if (!shot.attachment) recordSecondary(projectile, { body, contact });
        return;
      }
      const snowman = snowmanTargets.get(body);
      if (snowman) {
        if (shot.frostyImpact || !body.collisionFilterMask) return;
        if (snowman.pendingShot && snowman.pendingShot !== shot) return;
        const wornHatHit = body === snowman.wornHat;
        // Cannon can swap the shape order for sphere contacts.
        const headHit = contact.si === snowman.head || contact.sj === snowman.head;
        // For one projectile and snowman, prefer hat, then head, then torso.
        const priority = wornHatHit ? 2 : headHit ? 1 : 0;
        const pending = pendingSnowmanHits.get(shot);
        if (pending && (pending.snowman !== snowman || pending.priority >= priority)) return;

        const speed = contact.getImpactVelocityAlongNormal();
        if (speed >= minimumSecondarySpeed) {
          snowman.pendingShot = shot;
          pendingSnowmanHits.set(shot, {
            snowman,
            priority,
            impact: {
              source: 'projectile',
              target: 'frosty',
              targetIndex: snowman.index,
              point: contactPoint(body, contact),
              speed,
              tick,
              hatHit: wornHatHit || (headHit && Boolean(snowman.wornHat.world)),
              freeze: freezeShot,
              velocity: projectile.velocity.clone(),
              ...ammoImpact,
            },
          });
        }
        return;
      }
      if (body === reindeer) {
        const speed = contact.getImpactVelocityAlongNormal();
        if (!reindeerImpact && !shot.reindeerHit && speed >= minimumSecondarySpeed) {
          reindeer.collisionFilterMask = 0;
          shot.reindeerHit = true;
          reindeerImpact = {
            source: 'projectile', target: 'reindeer', point: contactPoint(reindeer, contact), speed,
            ...ammoImpact,
          };
        }
        return;
      }
      if (body === santa) {
        const speed = contact.getImpactVelocityAlongNormal();
        if (santaHittable && !shot.santaImpact && speed >= minimumSecondarySpeed) {
          santaHittable = false;
          shot.santaImpact = {
            source: 'projectile',
            target: 'santa',
            point: contactPoint(santa, contact),
            speed,
            branchIndex: null,
            tick,
            ...ammoImpact,
          };
          santaImpacts.push(shot.santaImpact);
        }
        return;
      }
      const hitPresent = roles.get(body);
      if (hitPresent?.role === 'toy' && contact.getImpactVelocityAlongNormal() >= minimumSecondarySpeed) {
        observe?.('toyKnock', body);
      }
      if (hitPresent?.role === 'present') shot.hitPresent = true;
      if (hitPresent?.role === 'present' && !pendingGiftBursts.has(body)) {
        const speed = contact.getImpactVelocityAlongNormal();
        const directShot = shot.grounded || shot.ricocheted ? undefined : shot;
        // A rejected contact still pushes the gift through the normal collision solver.
        if (speed >= minimumSecondarySpeed && canOpenGift?.(hitPresent.index, directShot) !== false) {
          // Capture the approach before the contact solver changes the shot's velocity.
          const normal = contact.bi === body ? contact.ni : contact.ni.negate();
          const approach = projectile.velocity.vsub(body.velocity);
          const reflected = approach.addScaledVector(-2 * approach.dot(normal), normal);
          const direction = Math.hypot(reflected.x, reflected.z) > 0.001 ? reflected : normal;
          pendingGiftBursts.set(body, {
            origin: body.position.clone(),
            direction: { x: direction.x, z: direction.z },
            impact: {
              source: 'projectile',
              target: 'present',
              targetIndex: hitPresent.index,
              point: contactPoint(body, contact),
              speed,
              branchIndex: null,
              ...ammoImpact,
            },
          });
          observe?.('aimContact', { kind: 'gift', index: hitPresent.index, shot: directShot });
        }
      }
      const attachedShot = attachedShots.get(body);
      const replacedAttachment = attachedShot?.attachment;
      const ornament = ornamentsByBody.get(body);
      const branchIndex = attachedShot?.impact.branchIndex ??
        (ornament?.hanger ? ornament.branch : branchIndices.get(body));
      if (branchIndex === treeLayers.length - 1) observe?.('upperTierContact');
      if (pendingHits.has(shot) && !attachedShot) return;
      if (body === ground) {
        if (!shot.grounded) {
          shot.groundImpactSpeed = Math.abs(contact.getImpactVelocityAlongNormal());
          if (heavyShot) shot.superBaubleLanding = contactPoint(ground, contact);
        }
        shot.grounded = true;
        return;
      }
      const sideTreeSupport = attachedShot?.support ?? body;
      const sideTreeIndex = sideTreeIndices.get(sideTreeSupport);
      if (sideTreeIndex !== undefined) {
        if (attachedShot) releaseAttachedShot(attachedShot, contact, shot.reactionSource ?? playerShotSource);
        pendingHits.set(shot, {
          body,
          support: sideTreeSupport,
          attachment: {
            position: replacedAttachment?.position ?? sideTreeSupport.pointToLocalFrame(projectile.position),
            quaternion: projectile.quaternion.clone(),
          },
          impact: {
            source: 'projectile',
            target: 'side-tree',
            targetIndex: sideTreeIndex,
            point: contactPoint(projectile, contact),
            speed: Math.abs(contact.getImpactVelocityAlongNormal()),
            branchIndex: null,
            ricochet: shot.ricocheted,
            ...ammoImpact,
          },
        });
        return;
      }
      if (!attachedShot && body !== tree && branchIndex === undefined) return;
      const reactionSource = shot.reactionSource ??= { player: true, reactionId: nextReactionId++ };
      motionSource.set(projectile, reactionSource);
      // A hanging ornament's listener can see the contact before the shot identifies the tree hit.
      contactCauses.delete(contact);
      trackContact(contact);
      if (attachedShot) releaseAttachedShot(attachedShot, contact, reactionSource);
      // Wake the scene before the first tree contact transfers its impulse.
      if (!firstTreeImpact) {
        for (const reactionBody of reactionBodies) {
          if (reactionBody.world === world) reactionBody.wakeUp();
        }
      }
      const attachmentBody = branches[branchIndex] ?? tree;
      if (ornament?.hanger) directHits.set(body, { point: contactPoint(body, contact), source: reactionSource });
      let rebound;
      // The first shape is the solid trunk or tier. The topper and loose props still catch shots.
      const hitShape = contact.bi === body ? contact.si : contact.sj;
      if (!shot.ricocheted && (body === tree || branchIndices.has(body)) && hitShape === body.shapes[0]) {
        const normal = contact.bi === body ? contact.ni : contact.ni.negate();
        const speed = projectile.velocity.length();
        const approach = -projectile.velocity.dot(normal);
        if (speed >= minimumRicochetSpeed && approach > 0 && approach <= speed * maxGlancingApproach) {
          rebound = projectile.velocity.addScaledVector(2 * approach, normal).scale(ricochetRetention);
        }
      }
      pendingHits.set(shot, {
        body,
        rebound,
        support: attachmentBody,
        attachment: {
          position: replacedAttachment?.position ?? attachmentBody.pointToLocalFrame(projectile.position),
          quaternion: attachmentBody.quaternion.conjugate().mult(projectile.quaternion),
        },
        impact: {
          source: 'projectile',
          target: 'tree',
          point: contactPoint(projectile, contact),
          speed: Math.abs(contact.getImpactVelocityAlongNormal()),
          branchIndex: branchIndex ?? null,
          reactionId: reactionSource.reactionId,
          ...ammoImpact,
        },
      });
    });
    projectile.position.copy(position);
    projectile.velocity.set(x, y, z);
    world.addBody(projectile);
    return shot;
  }

  function recordSecondary(source, { body: target, contact }) {
    // A contact can have several equations and both props can receive the same event.
    const { speed, playerCaused, reactionId } = trackContact(contact);
    if (!firstTreeImpact || speed < minimumSecondarySpeed || !roles.has(target)) return;
    const key = source.id < target.id ? `${source.id}:${target.id}` : `${target.id}:${source.id}`;
    if (reportedPairs.has(key)) return;
    reportedPairs.add(key);
    const from = roles.get(source);
    const to = roles.get(target);
    secondaryImpacts.push({
      source: from.role,
      sourceIndex: from.index,
      target: to.role,
      targetIndex: to.index,
      point: contactPoint(target === ground ? ground : source, contact),
      speed,
      branchIndex: null,
      playerCaused,
      reactionId,
    });
  }

  for (const ornament of allOrnaments) {
    ornament.body.addEventListener('collide', (event) => {
      if (!ornament.hanger) recordSecondary(ornament.body, event);
      else trackContact(event.contact);
    });
  }
  for (const gift of [...gifts, ...extraGifts]) {
    gift.addEventListener('collide', (event) => recordSecondary(gift, event));
  }

  function addLandedToy(index, position, orientation, halfExtents, parking = false) {
    const body = new Body({
      mass: 0.35,
      ...(parking && { linearDamping: 0.83, angularDamping: 0.87 }),
      shape: new Box(new Vec3(halfExtents.x, halfExtents.y, halfExtents.z)),
      collisionFilterGroup: propGroup,
      collisionFilterMask: projectileGroup | propGroup | groundGroup,
    });
    body.position.copy(position);
    body.quaternion.copy(orientation);
    // The aim ray can query the sleeping body before the world steps.
    body.aabbNeedsUpdate = true;
    world.addBody(body);
    body.sleep();
    const scoringIndex = toySlots.has(index) ? nextToyIndex++ : index;
    toySlots.add(index);
    roles.set(body, { role: 'toy', index: scoringIndex });
    toys.push(body);
    body.addEventListener('collide', (event) => recordSecondary(body, event));
    observe?.('toyLanded', { slot: index, body });
    return body;
  }

  const up = new Vec3(0, 1, 0);
  const branchUp = new Vec3();
  const restoringTorque = new Vec3();

  const tierAnchor = new Vec3();
  const ornamentAnchor = new Vec3();

  function rememberStrainedHangers() {
    strainedHangers.clear();
    for (const { body, hanger } of allOrnaments) {
      if (!hanger || !body.world || !hangerLoadSource.has(hanger)) continue;
      const tier = hanger.bodyA;
      tier.pointToWorldFrame(hanger.pivotA, tierAnchor);
      body.pointToWorldFrame(hanger.pivotB, ornamentAnchor);
      // Keep the source of an anchor separation already present before new impulses arrive.
      if (tierAnchor.distanceSquared(ornamentAnchor) > hangerLoadTolerance ** 2) {
        strainedHangers.set(hanger, hangerLoadSource.get(hanger));
      }
    }
  }

  function simulateStep(dt) {
    for (const branch of branches) {
      branch.quaternion.vmult(up, branchUp);
      branchUp.cross(up, restoringTorque);
      branch.torque.set(
        restoringTorque.x * 185 - branch.angularVelocity.x * 14,
        -branch.quaternion.y * 190 - branch.angularVelocity.y * 24,
        restoringTorque.z * 185 - branch.angularVelocity.z * 14,
      );
    }

    rememberStrainedHangers();
    contactCauses.clear();
    motionTransfers.clear();
    world.step(dt);
    // A hit to a still-hanging ornament transfers motion through its constraint.
    for (const { body, hanger, branch } of allOrnaments) {
      const transfer = motionTransfers.get(body);
      if (hanger && transfer) transferMotion(branches[branch], transfer.strength, transfer.source);
    }
    // Apply transfers together so simultaneous contacts read the same pre-step provenance.
    for (const [body, { source, origin }] of motionTransfers) {
      if (motionSource.get(body) !== source) travelOrigins.delete(body);
      motionSource.set(body, source);
      if (origin) travelOrigins.set(body, origin);
    }
    for (const [body, burst] of pendingGiftBursts) {
      world.removeBody(body);
      roles.delete(body);
      giftBursts.push(burst);
    }
    pendingGiftBursts.clear();
    for (const [body, origin] of travelOrigins) {
      if (!body.world || body.sleepState === Body.SLEEPING) {
        travelOrigins.delete(body);
      } else if (Math.hypot(body.position.x - origin.x, body.position.z - origin.z) >= propTravelThreshold) {
        travelOrigins.delete(body);
        scoredTravel.add(body);
        movedProps.push({ point: body.position.clone(), reactionId: motionSource.get(body).reactionId });
      }
    }
    if (pendingHits.size === 0 && !firstTreeImpact) return;

    // Keep the released ornament in the clearing after a full-speed hit.
    for (const body of dislodgedBodies) {
      const speed = body.velocity.length();
      if (speed > maxDislodgedSpeed) body.velocity.scale(maxDislodgedSpeed / speed, body.velocity);
    }
    dislodgedBodies.clear();

    for (const ornament of allOrnaments) {
      const { hanger } = ornament;
      if (!hanger || !ornament.body.world) continue;
      const { body, branch } = ornament;
      const directHit = directHits.get(body);
      const localTransfer = motionTransfers.get(body);
      const newLoadSource = localTransfer ? localTransfer.source : motionSource.get(branches[branch]);
      const loadSource = strainedHangers.get(hanger) ?? newLoadSource;
      const tension = Math.hypot(hanger.equationX.multiplier, hanger.equationY.multiplier, hanger.equationZ.multiplier);
      if (tension < hangerBreakForce && !directHit) {
        if (loadSource) hangerLoadSource.set(hanger, loadSource);
        else hangerLoadSource.delete(hanger);
        continue;
      }
      world.removeConstraint(hanger);
      ornament.hanger = null;
      body.collisionFilterMask = looseOrnamentMask;
      const breakSource = directHit?.source ?? loadSource;
      motionSource.set(body, breakSource);
      if (breakSource?.player) {
        const { reactionId } = breakSource;
        if (reactionId !== undefined && !scoredTravel.has(body)) travelOrigins.set(body, body.position.clone());
        detachments.push({
          point: directHit?.point ?? body.position.clone(),
          reactionId,
          starting: ornaments.includes(ornament),
          ...(observe && { body }),
        });
      }
    }

    for (const [shot, { body, impact, attachment, support, rebound }] of pendingHits) {
      impact.tick = tick;
      if (body === tree) {
        // The rigid trunk passes a short, off-center jolt to the lowest tier.
        const offset = new Vec3(impact.point.x, 0.65, impact.point.z - treeZ);
        const impulseScale = 0.4 * (shot.body.mass / standardShotMass);
        branches[0].applyImpulse(new Vec3(-offset.x, 0, -offset.z).scale(impact.speed * impulseScale), offset);
        // This impulse can load a hanger in the next solve, after this step's breaks.
        motionSource.set(branches[0], shot.reactionSource);
      }
      const projectile = shot.body;
      if (impact.target === 'tree') {
        if (!shot.grounded && !shot.ricocheted) {
          observe?.('aimContact', { kind: 'fir', index: impact.branchIndex, shot });
        }
        observe?.('treeHit', impact);
        observe?.('reactionStarted', impact);
        treeImpacts.push(impact);
        firstTreeImpact ??= impact;
      }
      if (rebound) {
        shot.ricocheted = true;
        projectile.velocity.copy(rebound);
        continue;
      }
      attachShot(shot, attachment, support, impact, nextDecorationIndex++);
    }
    pendingHits.clear();
    directHits.clear();

    for (const [body, { attachment, support }] of attachedShots) {
      support.pointToWorldFrame(attachment.position, body.position);
      support.quaternion.mult(attachment.quaternion, body.quaternion);
      body.aabbNeedsUpdate = true;
    }
  }

  function attachShot(shot, attachment, support, impact, index) {
    const { body } = shot;
    body.type = Body.KINEMATIC;
    motionSource.delete(body);
    body.collisionFilterGroup = propGroup;
    body.collisionFilterMask = projectileGroup;
    body.velocity.setZero();
    body.angularVelocity.setZero();
    attachedShots.set(body, shot);
    roles.set(body, { role: 'decoration', index });
    shot.attachment = attachment;
    shot.support = support;
    shot.impact = impact;
    if (impact.target === 'side-tree') observe?.('sideAttach', shot);
    support.pointToWorldFrame(attachment.position, body.position);
    support.quaternion.mult(attachment.quaternion, body.quaternion);
    body.aabbNeedsUpdate = true;
  }

  function placeGift(body) {
    liftedProps.delete(body);
    travelOrigins.delete(body);
    motionSource.set(body, 'santa');
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.aabbNeedsUpdate = true;
    world.addBody(body);
    body.wakeUp();
  }

  function captureCheckpoint() {
    return {
      tick, firstHit: Boolean(firstTreeImpact), nextReactionId, nextDecorationIndex,
      branches: branches.map(captureProp),
      ornaments: allOrnaments.map(({ body, hanger }) => {
        const role = roles.get(body);
        const lifted = liftedProps.get(body);
        if (!role || (!lifted && !body.world)) return null;
        return [role.index, hanger ? [sourceId(hangerLoadSource.get(hanger))] : null, lifted ?? captureProp(body)];
      }),
      gifts: [...gifts, ...extraGifts].map((body) => liftedProps.get(body) ?? (body.world ? captureProp(body) : null)),
    };
  }

  function restoreCheckpoint(saved) {
    tick = saved.tick;
    firstTreeImpact = saved.firstHit ? { tick } : undefined;
    nextReactionId = saved.nextReactionId;
    nextDecorationIndex = saved.nextDecorationIndex;
    branches.forEach((body, index) => restoreProp(body, saved.branches[index]));
    allOrnaments.forEach((ornament, index) => {
      const { body } = ornament;
      const record = saved.ornaments[index];
      if (!record) return;
      const [id, hanger, state] = record;
      roles.set(body, { role: 'decoration', index: id });
      ornamentsByBody.set(body, ornament);
      if (!body.world) {
        world.addBody(body);
        if (!firstTreeImpact) reactionBodies.push(body);
        if (hanger) world.addConstraint(ornament.hanger);
      }
      if (!hanger) {
        world.removeConstraint(ornament.hanger);
        ornament.hanger = null;
        body.collisionFilterMask = looseOrnamentMask;
      } else hangerLoadSource.set(ornament.hanger, restoreSource(hanger[0]));
      restoreProp(body, state);
    });
    [...gifts, ...extraGifts].forEach((body, index) => {
      const state = saved.gifts[index];
      if (!state) {
        if (body.world) world.removeBody(body);
        roles.delete(body);
        return;
      }
      roles.set(body, { role: 'present', index });
      if (!body.world) world.addBody(body);
      restoreProp(body, state);
    });
  }

  function captureShot(shot) {
    const { body, attachment, impact } = shot;
    if (!body.world) return null;
    const target = impact.target === 'side-tree' ? impact.targetIndex : -2 - (impact.branchIndex ?? -1);
    const pose = attachment ? packPose(attachment.position, attachment.quaternion) : null;
    return [roles.get(body).index, target, pose, captureProp(body)];
  }

  function restoreShot([index, target, local, state], heavy, freeze) {
    const branchIndex = target <= -2 ? -2 - target : null;
    const impact = { target: target >= 0 ? 'side-tree' : 'tree', targetIndex: target, branchIndex };
    const shot = launch(new Vec3(), launchOrigin, heavy, freeze);
    if (local) {
      const attachment = { position: new Vec3(), quaternion: new Quaternion() };
      applyPose(local, attachment.position, attachment.quaternion);
      const support = sideTreeBodies[target] ?? branches[branchIndex] ?? tree;
      attachShot(shot, attachment, support, impact, index);
    } else {
      shot.impact = impact;
      shot.body.collisionFilterGroup = propGroup;
      shot.body.collisionFilterMask = looseOrnamentMask;
      roles.set(shot.body, { role: 'decoration', index });
      restoreProp(shot.body, state);
    }
    return shot;
  }

  return {
    traceAim,
    captureCheckpoint,
    restoreCheckpoint,
    captureShot,
    restoreShot,
    captureToy(body) {
      return [roles.get(body).index, captureProp(body)];
    },
    restoreToy(slot, [index, state], halfExtents) {
      const body = addLandedToy(slot, new Vec3(), new Quaternion(), halfExtents);
      roles.set(body, { role: 'toy', index });
      nextToyIndex = Math.max(nextToyIndex, index + 1);
      restoreProp(body, state);
      return body;
    },
    branches,
    ornaments,
    gifts,
    extraGifts,
    santaOrnaments,
    santa,
    moveSanta(x, z, yaw) {
      santa.position.set(x, groundY, z);
      santa.quaternion.setFromEuler(0, yaw, 0);
      santa.aabbNeedsUpdate = true;
      if (!santa.world) world.addBody(santa);
    },
    removeSanta() {
      if (santa.world) world.removeBody(santa);
    },
    setSantaHittable(hittable) {
      santaHittable = hittable;
      santa.collisionFilterMask = hittable ? projectileGroup : 0;
    },
    moveReindeer(x, z, yaw) {
      reindeer.position.set(x, groundY, z);
      reindeer.quaternion.setFromEuler(0, yaw, 0);
      reindeer.aabbNeedsUpdate = true;
      if (!reindeer.world) {
        reindeer.collisionFilterMask = projectileGroup;
        world.addBody(reindeer);
      }
    },
    removeReindeer() {
      if (reindeer.world) world.removeBody(reindeer);
    },
    takeReindeerImpact() {
      const impact = reindeerImpact;
      reindeerImpact = undefined;
      return impact;
    },
    dropReindeerBells(position, orientation) {
      const body = new Body({
        mass: 0.15,
        shape: new Sphere(0.23),
        collisionFilterGroup: costumeGroup,
        collisionFilterMask: groundGroup,
        linearDamping: 0.7,
        angularDamping: 0.82,
        position: new Vec3(position.x, position.y, position.z),
        angularVelocity: new Vec3(3, 0.7, -2),
      });
      body.quaternion.copy(orientation);
      world.addBody(body);
      reindeerBells.add(body);
      return body;
    },
    removeReindeerBells(body) {
      world.removeBody(body);
      reindeerBells.delete(body);
    },
    addSnowman,
    drainSnowmanImpacts() {
      const impacts = snowmanImpacts;
      snowmanImpacts = [];
      return impacts;
    },
    liftProp(body) {
      if (body.world) liftedProps.set(body, captureProp(body));
      travelOrigins.delete(body);
      if (body.world) world.removeBody(body);
    },
    deliverSantaGift(index) {
      const body = extraGifts[index];
      roles.set(body, { role: 'present', index: gifts.length + index });
      placeGift(body);
    },
    placeGift,
    hangSantaOrnaments(indices) {
      for (const index of indices) {
        const ornament = santaOrnaments[index];
        const { body, branch } = ornament;
        liftedProps.delete(body);
        ornament.hanger ??= makeHanger(body, santaDecorations[index]);
        hangerLoadSource.set(ornament.hanger, 'santa');
        travelOrigins.delete(body);
        const { position } = santaDecorations[index];
        const tier = branches[branch];
        motionSource.set(body, 'santa');
        motionSource.set(tier, 'santa');
        tier.pointToWorldFrame(new Vec3(position.x, position.y - treeLayers[branch].bottom, position.z),
          body.position);
        body.quaternion.copy(tier.quaternion);
        body.aabbNeedsUpdate = true;
        world.addBody(body);
        body.velocity.setZero();
        body.angularVelocity.setZero();
        world.addConstraint(ornament.hanger);
        body.wakeUp();
        if (!roles.has(body)) {
          ornamentsByBody.set(body, ornament);
          roles.set(body, { role: 'decoration', index: nextDecorationIndex++ });
          if (!firstTreeImpact) reactionBodies.push(body);
        }
        if (!firstTreeImpact) {
          body.allowSleep = false;
          body.sleep();
        }
      }
    },
    drainTreeImpacts() {
      const impacts = treeImpacts;
      treeImpacts = [];
      return impacts;
    },
    drainSantaImpacts() {
      const impacts = santaImpacts;
      santaImpacts = [];
      return impacts;
    },
    get hasTreeHit() {
      return Boolean(firstTreeImpact);
    },
    get firstTreeImpact() {
      return firstTreeImpact;
    },
    get hasMovingProps() {
      for (const body of reindeerBells) {
        if (body.sleepState !== Body.SLEEPING) return true;
      }
      if (snowmen.some(({ looseHat }) => looseHat.world && looseHat.sleepState !== Body.SLEEPING)) return true;
      return [...toys, ...extraGifts].some((body) => body.world && body.sleepState !== Body.SLEEPING);
    },
    addLandedToy,
    toyParked(body, { patch: [x, z, halfWidth, halfDepth], allowMarkerOverlap }) {
      if (body.velocity.lengthSquared() > 0.04 || body.angularVelocity.lengthSquared() > 0.16) return false;
      if (body.aabbNeedsUpdate) body.updateAABB();
      const { lowerBound: min, upperBound: max } = body.aabb;
      if (min.y > groundY + 0.035) return false;
      if (allowMarkerOverlap) {
        const dx = Math.max(0, Math.abs(body.position.x - x) - halfWidth);
        const dz = Math.max(0, Math.abs(body.position.z - z) - halfDepth);
        return dx * dx + dz * dz <= parkingMarkerRadius ** 2 + 1e-9;
      }
      return min.x >= x - halfWidth && max.x <= x + halfWidth &&
        min.z >= z - halfDepth && max.z <= z + halfDepth;
    },
    launch,
    removeShot(shot) {
      world.removeBody(shot.body);
    },
    get tick() {
      return tick;
    },
    step(elapsed, { simulate = true, onReactionTick } = {}) {
      accumulated += Math.min(elapsed, maxSubsteps * fixedStep);
      while (accumulated + 1e-9 >= fixedStep) {
        accumulated -= fixedStep;
        tick += 1;
        if (!simulate) continue;
        let fastestShot = 0;
        for (const body of world.bodies) {
          if (body.collisionFilterGroup === projectileGroup) {
            fastestShot = Math.max(fastestShot, body.velocity.length());
          }
        }
        const substeps = collisionSubsteps(fastestShot);
        reportedPairs.clear();
        for (let substep = 0; substep < substeps; substep += 1) simulateStep(fixedStep / substeps);
        for (const [body, { origin }] of giftSlides) {
          if (!body.world) giftSlides.delete(body);
          else if (Math.hypot(body.position.x - origin.x, body.position.z - origin.z) >= 0.2) {
            giftSlides.delete(body);
            observe('giftSlide');
          } else if (body.sleepState === Body.SLEEPING) giftSlides.delete(body);
        }
        for (const [shot, { snowman, impact }] of pendingSnowmanHits) {
          shot.frostyImpact = impact;
          snowmanImpacts.push(impact);
          snowman.body.collisionFilterMask = 0;
          snowman.wornHat.collisionFilterMask = 0;
          snowman.pendingShot = undefined;
        }
        pendingSnowmanHits.clear();
        if (secondaryImpacts.length || detachments.length || movedProps.length) onReactionTick?.(tick);
      }
    },
    drainSecondaryImpacts() {
      const impacts = secondaryImpacts;
      secondaryImpacts = [];
      return impacts;
    },
    drainDetachments() {
      const events = detachments;
      detachments = [];
      return events;
    },
    drainMovedProps() {
      const events = movedProps;
      movedProps = [];
      return events;
    },
    drainGiftBursts() {
      const bursts = giftBursts;
      giftBursts = [];
      return bursts;
    },
  };
}
