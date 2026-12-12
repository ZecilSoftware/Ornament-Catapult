import { decorations, presents, santaDecorations, santaPresents, sideTrees, treeLayers } from './layout.js';

const giftCount = presents.length + santaPresents.length;
const ornamentCount = decorations.length + santaDecorations.length;

const tuple = (value, length) => Array.isArray(value) && value.length === length;
const finite = (value) => Number.isFinite(value) && Math.abs(value) < 1_000_000;
const vector = (value, length) => tuple(value, length) && value.every(finite);
const pose = (value) => vector(value, 7) && Math.hypot(...value.slice(3)) > 0.5;
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
const optional = (value, check) => value === null || check(value);
const every = (value, check) => Array.isArray(value) && value.every(check);
const source = (value) => optional(value, (id) => integer(id, -1));
const ammo = (value) => ['standard', 'super', 'ice'].includes(value);
const projectileVariant = (value) => integer(value, 0, 21);
const giftIndex = (value) => integer(value, 0, giftCount - 1);

function prop(value) {
  return tuple(value, 5) && pose(value[0]) && optional(value[1], (item) => vector(item, 6)) &&
    source(value[2]) && integer(value[3], 0, 1) && optional(value[4], (item) => vector(item, 3));
}

function ornament(value) {
  return tuple(value, 3) && integer(value[0]) &&
    optional(value[1], (hanger) => tuple(hanger, 1) && source(hanger[0])) && prop(value[2]);
}

function shot(value) {
  if (!tuple(value, 3) || !ammo(value[0]) || !projectileVariant(value[1])) return false;
  const record = value[2];
  return tuple(record, 4) && integer(record[0]) && integer(record[1], -1 - treeLayers.length, sideTrees.length - 1) &&
    optional(record[2], pose) && prop(record[3]);
}

function toy(value, pending) {
  return tuple(value, 3) && giftIndex(value[0]) && integer(value[1], 0, 19) &&
    (pending ? pose(value[2]) : tuple(value[2], 2) && integer(value[2][0]) && prop(value[2][1]));
}

function physics(value) {
  return value && integer(value.tick) && typeof value.firstHit === 'boolean' &&
    integer(value.nextReactionId, 1) && integer(value.nextDecorationIndex, decorations.length) &&
    tuple(value.branches, treeLayers.length) && value.branches.every(prop) &&
    tuple(value.ornaments, ornamentCount) && value.ornaments.every((item, index) =>
      index < decorations.length ? ornament(item) : optional(item, ornament)) &&
    tuple(value.gifts, giftCount) && value.gifts.every((item) => optional(item, prop));
}

function frosty(value) {
  return value && [-1, 1].includes(value.direction) &&
    Number.isFinite(value.arrival) && value.arrival >= 0 && value.arrival <= 5 &&
    every(value.stranded, (entry) => tuple(entry, 5) && integer(entry[0], 0, 1) &&
      integer(entry[1], 0, 1) && vector(entry[2], 3) && finite(entry[3]) && pose(entry[4])) &&
    value.stranded.filter(([helper]) => !helper).length <= 1;
}

export function validateRoundCheckpoint(value) {
  if (value?.version !== 1 || !physics(value.physics) ||
      !every(value.shots, shot) || !every(value.toys, (item) => toy(item, false)) ||
      !every(value.pendingToys, (item) => toy(item, true)) || !every(value.bells, pose) ||
      !optional(value.frosty, frosty) ||
      !every(value.santa?.disturbed, giftIndex) || !integer(value.santa.cooldown, 0, 10) || !integer(value.santa.visits) ||
      !optional(value.loaded, (item) => tuple(item, 2) && ammo(item[0]) && projectileVariant(item[1])) ||
      !every(value.pairs, (pair) => typeof pair === 'string' && pair.length <= 100) ||
      !every(value.combos, (combo) => tuple(combo, 4) && integer(combo[0], 1) &&
        combo.slice(1).every((tick) => optional(tick, (item) => integer(item, 0, value.physics.tick)))) ||
      !integer(value.reaction, 0, 300)) return undefined;
  return value;
}
