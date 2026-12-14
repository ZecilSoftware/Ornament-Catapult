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
  santaGift: [
    ['Open a starting gift to call Santa.', 'santaCalled'],
    ['Open 2 gifts from that visit.'],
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
  santaRefill: [
    ["Open one of Santa's new gifts.", 'santaGift'],
    ['After the cooldown, open a starting gift to call Santa back.', 'santaCalled'],
    ['Open a fresh gift in the same delivery slot.'],
  ],
  coldSnap: [
    ['Freeze Frosty with Ice.', 'coldSnapFreezeStarted'],
    ['While Frosty is frozen, start a Super reaction that detaches 5 starting baubles.', 'superWhileFrozen'],
    ['Let Frosty thaw.'],
  ],
  santaCombo: [
    ["Open one of Santa's delivered gifts.", 'santaGift'],
    ['Earn a main-tree combo that detaches a bauble hung on that visit.'],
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
  13: {
    parking: [
      ['Open the marked gift and let its toy land.', 'markedToysLanded'],
      ['Directly knock the landed toy.', 'markedToysKnocked'],
      ['Keep the toy still with its circle touching the Christmas rug for half a second.'],
    ],
  },
};

const parallelOpeningSteps = {
  8: [
    { ordered: true, steps: [
      ['Stick a shot to the left marked fir.', 'leftAttached'],
      ['Knock a stuck shot off the left marked fir.', 'leftReplacement'],
    ] },
    { ordered: true, steps: [
      ['Stick a shot to the right marked fir.', 'rightAttached'],
      ['Knock a stuck shot off the right marked fir.', 'rightReplacement'],
    ] },
  ],
  18: [
    { ordered: true, steps: [
      ['Knock the bells off a galloping reindeer before aiming at either marked fir.', 'gallopDropped'],
    ] },
    { steps: [
      ['Stick a shot to the left marked fir.', 'gallopLeft', 1, 'gallopDropped'],
      ['Stick a shot to the right marked fir.', 'gallopRight', 1, 'gallopDropped'],
    ] },
  ],
  19: [
    { steps: [
      ["Open 2 gifts from Santa's visit.", 'santaGift', 2],
      ["Drop a reindeer's bells in the marked lane.", 'markedDrop'],
    ] },
  ],
  24: [
    { ordered: true, steps: [
      ['Freeze Frosty.', 'frostyFreezeSeen'],
      ['Let Frosty thaw.', 'thaw'],
    ] },
    { steps: [
      ['Earn a chain-reaction combo.', 'combo'],
      ['Reach 65,000 net chaos.', 'score', 65000],
      ['Keep every snowman unfrozen after Frosty thaws.', 'allThawed', 1, 'thaw'],
    ] },
  ],
  26: [
    { ordered: true, steps: [
      ['Open the marked teal gift and let its toy land.', 'tealToyLanded'],
      ["Directly knock the teal gift's landed toy.", 'tealToyKnocked'],
    ] },
    { ordered: true, steps: [
      ['Open the marked blue gift and let its toy land.', 'blueToyLanded'],
      ["Directly knock the blue gift's landed toy.", 'blueToyKnocked'],
    ] },
    { steps: [
      ['Third, after knocking both toys, keep them in the patch together for half a second.', undefined, 1, 'bothToysKnocked'],
    ] },
  ],
  29: [
    { steps: [
      ['Bank into the nearest left grove fir.', 'nearBank'],
      ['Bank into the farther left grove fir.', 'farBank'],
    ] },
  ],
};

const ordinals = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];

function numbered(step, label) {
  return `${ordinals[step]}, ${label[0].toLowerCase()}${label.slice(1)}`;
}

export function campaignChecklist(level, { goals, milestones = {}, aimTarget } = {}) {
  const openings = level.objectives.filter(({ event }) => event !== 'aimRoute');
  const parallel = Boolean(parallelOpeningSteps[level.id]) || openings.length > 1;
  const rows = openings.flatMap((objective, index) => {
    const target = objective.target;
    const count = goals?.[index].count ?? 0;
    const complete = count === target;
    const steps = levelOpeningSteps[level.id]?.[objective.event] ?? openingSteps[objective.event];
    if (!steps && !parallelOpeningSteps[level.id]) {
      const label = objective.label;
      return [{ label: parallel ? label : numbered(0, label), complete, count, target }];
    }
    const groups = parallelOpeningSteps[level.id] ?? [{ ordered: true, steps }];
    return groups.flatMap(({ ordered, steps: groupSteps }) => {
      let ready = true;
      return groupSteps.map(([label, milestone, required = 1, prerequisite], step) => {
        const progress = milestone ? (complete ? required : Math.min(required, milestones[milestone] ?? 0)) : count;
        const goal = milestone ? required : target;
        const done = progress === goal;
        const current = ready && !done;
        if (ordered && !done) ready = false;
        return {
          label: ordered ? numbered(step, label) : label,
          complete: done,
          count: progress,
          target: goal,
          step: ordered && groupSteps.length > 1 ? `Step ${step + 1} of ${groupSteps.length}` : undefined,
          current,
          waiting: Boolean(prerequisite && !milestones[prerequisite] && !complete),
        };
      });
    });
  });

  const aimCount = goals?.[openings.length].count ?? 0;
  const offset = parallel ? 0 : rows.length;
  return rows.concat(level.aimRoute.map((aim, step) => {
    const action = aim.kind === 'gift' ? 'Open' : 'Hit';
    const afterOpening = parallel && step === 0 ? ' after completing the opening goals' : '';
    return {
      label: numbered(offset + step, `${action} ${aim.label} with a fresh shot${afterOpening}.`),
      complete: step < aimCount,
      step: `Aim ${step + 1} of ${level.aimRoute.length}`,
      current: aimTarget === aim,
    };
  }));
}
