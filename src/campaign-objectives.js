// A milestone carries attempt-local identities from the system that owns the action.
// Keep ordered and concurrent goals here so scoring, actors, and physics also serve Free Play.
export function createCampaignObjectives(level) {
  const counts = Object.create(null);
  const distinct = new Map();
  const deliveries = new Map();
  const opened = new Map();
  const hung = new Map();
  const directAttachments = new Set();
  const superReactions = new Map();
  const deliveryReactions = new Map();
  const frozen = new Set();
  const thawed = new Set();
  const markedBells = new Set();
  const knockedToys = new Set();
  const parkedToys = new Map();
  let ordinaryRescue;
  let hatChain;
  let freezeChain;
  let frostCycle;
  let thawedFrosty = false;
  const coldSnapCycles = new Set();
  let gallopDropped = false;
  let markedDrop = false;
  let bellChain;
  let parkingTicks = 0;
  let parkingReady = 0;
  let failure;
  const aimRoute = level.aimRoute ?? [];
  const markedGifts = new Set(aimRoute.filter(({ kind }) => kind === 'gift').map(({ index }) => index));
  const eligibleShots = new WeakMap();
  let aimStep = 0;
  let aimRouteOpen = false;

  function aimContact({ kind, index, shot }) {
    if (!shot || eligibleShots.get(shot) !== aimStep) return;
    const target = aimRoute[aimStep];
    if (target?.kind === kind && target.index === index) {
      aimStep += 1;
      counts.aimRoute = aimStep;
    } else if (kind === 'gift' && aimRoute.slice(aimStep).some((remaining) =>
      remaining.kind === kind && remaining.index === index)) {
      failure = 'Open the marked gifts in order with separate direct shots.';
    }
  }

  function add(goal, id) {
    if (!distinct.has(goal)) distinct.set(goal, new Set());
    const ids = distinct.get(goal);
    ids.add(id);
    counts[goal] = ids.size;
  }

  function progressChain(goal, chain, loss) {
    if (chain?.losses.includes(loss)) {
      chain.returned.add(loss);
      counts[goal] = chain.returned.size;
    }
  }

  function observe(type, event) {
    switch (type) {
      case 'aimContact':
        aimContact(event);
        break;
      case 'santaCalled':
        counts.santaCalled = 1;
        break;
      case 'upperTierContact':
        if (level.setup?.forbidUpper) failure = 'The upper tier was hit.';
        break;
      case 'treeHit':
        if (event.superBauble && !superReactions.has(event.reactionId)) {
          superReactions.set(event.reactionId, { breaks: new Set(), freeze: frozen.has(frostCycle) ? frostCycle : undefined });
        }
        break;
      case 'detach': {
        if (event.replaced && directAttachments.delete(event.replaced)) {
          const index = event.replaced.impact.targetIndex;
          if (!level.setup?.markedTrees || level.setup.markedTrees.includes(index)) add('sideReplacement', index);
        }
        if (!event.starting) {
          const visit = hung.get(event.body);
          const reaction = deliveryReactions.get(event.reactionId);
          if (visit !== undefined && reaction?.visits.has(visit)) reaction.detached = true;
          if (reaction?.detached && reaction.combo) counts.santaCombo = 1;
          break;
        }
        const reaction = superReactions.get(event.reactionId);
        if (!reaction) break;
        reaction.breaks.add(event.body);
        counts.superReaction = Math.max(counts.superReaction ?? 0, reaction.breaks.size);
        if (reaction.freeze && reaction.breaks.size >= 5) coldSnapCycles.add(reaction.freeze);
        break;
      }
      case 'reactionStarted':
        if (!deliveryReactions.has(event.reactionId)) {
          deliveryReactions.set(event.reactionId, { visits: new Set(opened.values()) });
        }
        break;
      case 'combo': {
        counts.combo = 1;
        const reaction = deliveryReactions.get(event.reactionId);
        if (reaction) {
          reaction.combo = true;
          if (reaction.detached) counts.santaCombo = 1;
        }
        break;
      }
      case 'sideAttach':
        if (event.impact.ricochet) {
          const index = event.impact.targetIndex;
          if (!level.setup?.bankTrees || level.setup.bankTrees.includes(index)) add('bank', index);
        } else if (!event.grounded) {
          const index = event.impact.targetIndex;
          directAttachments.add(event);
          aimContact({ kind: 'grove', index, shot: event });
          if (gallopDropped && (!level.setup?.markedTrees || level.setup.markedTrees.includes(index))) {
            add('groveAfterGallop', index);
          }
        }
        break;
      case 'delivery':
        deliveries.set(event.slot, event);
        break;
      case 'santaHanger':
        hung.set(event.body, event.visit);
        break;
      case 'giftOpened': {
        const delivery = deliveries.get(event.slot);
        if (!delivery) break;
        deliveries.delete(event.slot);
        if (delivery.visit > 1 && [...opened.keys()].some(({ slot, visit }) => slot === event.slot && visit < delivery.visit)) {
          counts.santaRefill = 1;
        }
        opened.set(delivery, delivery.visit);
        add('santaGift', delivery);
        break;
      }
      case 'toyLanded': {
        const delivery = [...opened.keys()].findLast(({ slot }) => slot === event.slot);
        if (delivery) delivery.toy = event.body;
        if (level.setup?.parking?.gifts.includes(event.slot)) parkedToys.set(event.slot, event.body);
        break;
      }
      case 'toyKnock':
        if (opened.size >= 2 && [...opened.keys()].some(({ toy }) => toy === event)) counts.santaToy = 1;
        knockedToys.add(event);
        break;
      case 'giftSlide':
        counts.giftSlide = 1;
        break;
      case 'hatLoss': {
        const { loss, main, ice, standard, escaping, interrupted } = event;
        if (ice) frozen.add(loss);
        if (main && ice) {
          frostCycle = loss;
          if (escaping && ordinaryRescue?.crossing === event.crossing) ordinaryRescue.freeze = loss;
        }
        if (main && standard) ordinaryRescue = { loss, crossing: event.crossing };
        if (!main && interrupted) {
          if (standard && interrupted === ordinaryRescue?.loss && !ordinaryRescue.returned && !hatChain) {
            hatChain = { losses: [interrupted, loss], returned: new Set() };
          }
          if (ice && interrupted === frostCycle && frozen.has(interrupted) && !freezeChain) {
            freezeChain = { losses: [interrupted, loss], returned: new Set() };
          }
        }
        break;
      }
      case 'freeze':
        frozen.add(event.loss);
        if (event.main) frostCycle = event.loss;
        break;
      case 'hatReturned':
        if (event.loss === ordinaryRescue?.loss) {
          ordinaryRescue.returned = true;
          counts.hatReturn = 1;
        }
        if (event.loss === ordinaryRescue?.freeze) counts.secondChance = 1;
        if (frozen.delete(event.loss)) {
          thawed.add(event.loss);
          if (event.loss === frostCycle) {
            thawedFrosty = true;
            counts.thaw = 1;
          }
        }
        progressChain('hatRescueChain', hatChain, event.loss);
        progressChain('doubleThaw', freezeChain, event.loss);
        break;
      case 'bellDrop':
        counts.bellDropped = 1;
        if (event.gallop) gallopDropped = true;
        if (event.marked) {
          markedDrop = true;
          markedBells.add(event.body);
          if (!bellChain) bellChain = { first: event.body, carried: new Set() };
        }
        if (bellChain && event.fetching === bellChain.first && !bellChain.second) bellChain.second = event.body;
        break;
      case 'bellExit':
        if (markedBells.has(event)) counts.bellRecovery = 1;
        if (bellChain && event === bellChain.first) {
          if (!bellChain.second) bellChain = undefined;
          else bellChain.carried.add(event);
        } else if (bellChain && event === bellChain.second) bellChain.carried.add(event);
        if (bellChain?.second) counts.doubleBells = bellChain.carried.size;
        break;
    }
  }

  function sample(score, { bellsSettled, toyParked }) {
    const parking = level.setup?.parking;
    if (parking) {
      parkingReady = parking.gifts.filter((slot) => {
        const toy = parkedToys.get(slot);
        return knockedToys.has(toy) && toyParked(toy, parking);
      }).length;
      parkingTicks = parkingReady === parking.gifts.length ? parkingTicks + 1 : 0;
      counts.parking = parkingTicks >= 30 ? parkingReady : Math.min(parkingReady, parking.gifts.length - 1);
    }
    if (bellsSettled) counts.settledBells = 1;
    counts.sleighTraffic = Number(markedDrop && counts.santaGift >= 2);
    counts.afterThaw = Number(thawedFrosty && frozen.size === 0 && score >= 65_000 && counts.combo > 0);
    return { ...counts, score: Math.max(0, score), coldSnap: Number([...coldSnapCycles].some((loss) => thawed.has(loss))) };
  }

  function status() {
    const details = [];
    const parking = level.setup?.parking;
    if (parking) {
      if (parkingTicks > 0 && parkingTicks < 30) {
        details.push(parking.rug ? 'Keep the toy circle touching the rug' : 'Hold the toys in the patch');
      } else if (parkedToys.size < parking.gifts.length) {
        details.push(parking.rug ? 'Open the marked gift and wait for its toy' : 'Open the marked gifts and wait for their toys');
      } else if (parkingReady < parking.gifts.length) {
        details.push(parking.rug ? 'Push the marked toy toward the rug' : 'Push the marked toys into the patch');
      }
    }
    if (frozen.size) details.push(`${frozen.size} frozen · waiting for hat return`);
    else if (ordinaryRescue && !ordinaryRescue.returned) details.push('Waiting for the hat return');
    if (bellChain?.second && bellChain.carried.size < 2) details.push('Waiting for both bell sets to be carried off');
    else if (bellChain && !counts.bellRecovery) details.push('Waiting for a reindeer to fetch the marked bells');
    return details.join(' · ');
  }

  return {
    observe, sample, status,
    canOpenGift(index, directShot) {
      return !markedGifts.has(index) || Boolean(directShot && eligibleShots.get(directShot) === aimStep);
    },
    checklistMilestones(score) {
      const replacements = distinct.get('sideReplacement');
      const attachedTo = (index) => replacements?.has(index) ||
        [...directAttachments].some(({ impact }) => impact.targetIndex === index);
      const gallopTrees = distinct.get('groveAfterGallop');
      const banks = distinct.get('bank');
      const [tealSlot, blueSlot] = level.setup?.parking?.gifts ?? [];
      const tealToy = parkedToys.get(tealSlot);
      const blueToy = parkedToys.get(blueSlot);
      return {
        santaCalled: counts.santaCalled,
        santaGift: counts.santaGift,
        bellDropped: counts.bellDropped,
        markedDrop: Number(markedDrop),
        bellChainStarted: Number(Boolean(bellChain)),
        bellChainInterrupted: Number(Boolean(bellChain?.second)),
        gallopDropped: Number(gallopDropped),
        gallopLeft: Number(Boolean(gallopTrees?.has(0))),
        gallopRight: Number(Boolean(gallopTrees?.has(1))),
        ordinaryHatLost: Number(Boolean(ordinaryRescue)),
        currentHatReturned: Number(Boolean(ordinaryRescue?.returned)),
        rescueChainStarted: Number(Boolean(hatChain || (ordinaryRescue && !ordinaryRescue.returned))),
        rescueInterrupted: Number(Boolean(hatChain)),
        frostyFrozen: Number(frozen.has(frostCycle) || Boolean(freezeChain)),
        frostyFreezeSeen: Number(frozen.has(frostCycle) || thawedFrosty),
        coldSnapFreezeStarted: Number(frozen.has(frostCycle) || coldSnapCycles.size > 0),
        doubleFreezeStarted: Number(Boolean(freezeChain)),
        superWhileFrozen: Number(coldSnapCycles.size > 0),
        escapeFrozen: Number(Boolean(ordinaryRescue?.freeze)),
        thaw: counts.thaw,
        allThawed: Number(thawedFrosty && frozen.size === 0),
        combo: counts.combo,
        score: Math.max(0, score),
        leftAttached: Number(Boolean(attachedTo(0))),
        rightAttached: Number(Boolean(attachedTo(1))),
        leftReplacement: Number(Boolean(replacements?.has(0))),
        rightReplacement: Number(Boolean(replacements?.has(1))),
        nearBank: Number(Boolean(banks?.has(0))),
        farBank: Number(Boolean(banks?.has(3))),
        markedToysLanded: parkedToys.size,
        markedToysKnocked: [...parkedToys.values()].filter((toy) => knockedToys.has(toy)).length,
        tealToyLanded: Number(parkedToys.has(tealSlot)),
        blueToyLanded: Number(parkedToys.has(blueSlot)),
        tealToyKnocked: Number(knockedToys.has(tealToy)),
        blueToyKnocked: Number(knockedToys.has(blueToy)),
        bothToysKnocked: Number(knockedToys.has(tealToy) && knockedToys.has(blueToy)),
      };
    },
    syncAimRoute(goals) {
      aimRouteOpen = level.objectives.every(({ event }, index) =>
        event === 'aimRoute' || goals[index].count === goals[index].target);
    },
    trackLaunch(shot) {
      if (aimRouteOpen && aimStep < aimRoute.length) eligibleShots.set(shot, aimStep);
    },
    needsAnotherAimShot(activeShots) {
      const remaining = aimRoute.length - aimStep;
      if (remaining !== 1) return remaining > 1;
      for (const shot of activeShots) {
        if (eligibleShots.get(shot) === aimStep && !shot.grounded && !shot.ricocheted) return false;
      }
      return true;
    },
    get openingGoalPending() {
      return (parkingTicks > 0 && parkingTicks < 30) ||
        (frozen.size > 0 && level.objectives.some(({ event }) => event === 'afterThaw'));
    },
    get aimTarget() { return aimRouteOpen ? aimRoute[aimStep] : undefined; },
    get firstDeliveryOpened() { return counts.santaGift > 0; },
    get failure() { return failure; },
  };
}
