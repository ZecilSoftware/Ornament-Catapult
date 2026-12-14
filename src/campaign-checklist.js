// These rows expose milestones of combined opening goals. The attempt's objective
// counters still decide which goals, including linked reactions, actually clear.
const openingSteps = {
  settledBells: [
    ["Knock the bells off a walking reindeer.", 'bellDropped'],
    ['Let the bells settle.'],
  ],
  hatReturn: [
    ["Knock off Frosty's hat with a Standard head or hat hit.", 'ordinaryHatLost'],
    ['Let a helper return that same hat.'],
  ],
  sideReplacement: [
    ['Knock a stuck shot off the left marked fir.', 'leftReplacement'],
    ['Knock a stuck shot off the right marked fir.', 'rightReplacement'],
  ],
  thaw: [
    ['Freeze Frosty with an Ice Bauble.', 'frostyFrozen'],
    ['Let the hat return thaw Frosty.'],
  ],
  santaToy: [
    ["Open 2 gifts from Santa's visit.", 'santaGift', 2],
    ['Directly knock a landed toy from either gift.'],
  ],
  bellRecovery: [
    ['Drop a bell set in the marked lane.', 'markedDrop'],
    ['Let a later reindeer carry that set off screen.'],
  ],
  hatRescueChain: [
    ["Knock off Frosty's hat.", 'rescueChainStarted'],
    ["Knock off the first helper's hat before Frosty's returns.", 'rescueInterrupted'],
    ['Let a replacement return both hats.'],
  ],
  doubleThaw: [
    ['Freeze Frosty.', 'frostyFrozen'],
    ['Freeze his first helper while Frosty is frozen.', 'doubleFreezeStarted'],
    ['Let a replacement thaw both.'],
  ],
  groveAfterGallop: [
    ['Knock the bells off a galloping reindeer.', 'gallopDropped'],
    ['Stick a shot to the left marked fir.', 'gallopLeft', 1, 'gallopDropped'],
    ['Stick a shot to the right marked fir.', 'gallopRight', 1, 'gallopDropped'],
  ],
  sleighTraffic: [
    ["Open 2 gifts from Santa's visit.", 'santaGift', 2],
    ["Drop a reindeer's bells in the marked lane.", 'markedDrop'],
  ],
  santaRefill: [
    ["Open one of Santa's new gifts.", 'santaGift'],
    ['After the cooldown, open a starting gift to call Santa back.', 'santaCalled'],
    ['Open a fresh gift in the same delivery slot.'],
  ],
  coldSnap: [
    ['Freeze Frosty with Ice.', 'coldSnapFreezeStarted'],
    ['While Frosty is frozen, detach 5 starting baubles in one Super reaction.', 'superWhileFrozen'],
    ['Let Frosty thaw.'],
  ],
  santaCombo: [
    ["Open one of Santa's delivered gifts.", 'santaGift'],
    ['Earn a main-tree combo that detaches a bauble hung on that visit.'],
  ],
  afterThaw: [
    ['Freeze and thaw Frosty.', 'thaw'],
    ['Earn a chain-reaction combo.', 'combo'],
    ['Reach 65,000 net chaos.', 'score', 65000],
    ['Keep every snowman unfrozen after Frosty thaws.', 'allThawed'],
  ],
  doubleBells: [
    ['Drop a bell set in the marked lane.', 'bellChainStarted'],
    ['Hit its first retriever during the approach.', 'bellChainInterrupted'],
    ['Let later reindeer carry both sets off screen.'],
  ],
  secondChance: [
    ["Knock off Frosty's hat with a Standard shot.", 'ordinaryHatLost'],
    ['Let a helper return that hat.', 'currentHatReturned'],
    ['Freeze that Frosty during his escape.', 'escapeFrozen'],
    ['Let Frosty thaw again.'],
  ],
};
const levelOpeningSteps = {
  4: {
    santaGift: [
      ['Open a starting gift to call Santa.', 'santaCalled'],
      ["Open 2 gifts from that visit."],
    ],
  },
  13: {
    parking: [
      ["Let the marked gift's toy land.", 'markedToysLanded'],
      ['Directly knock the landed toy.', 'markedToysKnocked'],
      ['Keep the toy in the patch for half a second.'],
    ],
  },
  26: {
    parking: [
      ['Let both marked gifts release their toys onto the snow.', 'markedToysLanded', 2],
      ['Directly knock each landed toy.', 'markedToysKnocked', 2],
      ['Keep both toys in the patch together for half a second.'],
    ],
  },
  29: {
    bank: [
      ['Bank into the nearest left grove fir.', 'nearBank'],
      ['Bank into the farther left grove fir.', 'farBank'],
    ],
  },
};
const independentOpeningGoals = new Set(['sideReplacement', 'groveAfterGallop', 'sleighTraffic', 'afterThaw', 'bank']);

export function campaignChecklist(level, { goals, milestones = {}, aimTarget }) {
  const rows = [];
  for (const [index, objective] of level.objectives.entries()) {
    const { count, target } = goals[index];
    const complete = count === target;
    if (objective.event === 'aimRoute') {
      for (const [step, aim] of level.aimRoute.entries()) {
        rows.push({
          label: aim.kind === 'gift' ? `Open ${aim.label} with a fresh shot.` : `Hit ${aim.label} with a fresh shot.`,
          complete: step < count,
          step: `Aim ${step + 1} of ${target}`,
          current: aimTarget === aim,
        });
      }
      continue;
    }

    const steps = levelOpeningSteps[level.id]?.[objective.event] ?? openingSteps[objective.event];
    if (!steps) {
      rows.push({ label: level.goals[index], complete, count, target });
      continue;
    }

    let ready = true;
    const ordered = !independentOpeningGoals.has(objective.event);
    for (const [step, [label, milestone, required = 1, prerequisite]] of steps.entries()) {
      const progress = milestone ? (complete ? required : Math.min(required, milestones[milestone] ?? 0)) : count;
      const goal = milestone ? required : target;
      const done = progress === goal;
      rows.push({
        label,
        complete: done,
        count: progress,
        target: goal,
        step: ordered ? `Step ${step + 1} of ${steps.length}` : undefined,
        current: ready && !done,
        waiting: Boolean(prerequisite && !milestones[prerequisite] && !complete),
      });
      if (ordered && !done) ready = false;
    }
  }
  return rows;
}
