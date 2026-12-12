import { medals, ticksPerSecond } from './campaign-progress.js';

const number = new Intl.NumberFormat();
const signed = new Intl.NumberFormat(undefined, { signDisplay: 'exceptZero' });
const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
const seconds = (ticks) => (ticks / ticksPerSecond).toFixed(2);

const scoreCategories = [
  ['mainTree', 'Main fir hit'],
  ['sideTrees', 'Side tree hits'],
  ['ricochets', 'Ricochets'],
  ['baubles', 'Baubles knocked loose'],
  ['collisions', 'Chain collisions'],
  ['combos', 'Combo bonuses'],
  ['other', 'Other scoring'],
  ['misses', 'Miss penalties'],
];

function item(text) {
  const element = document.createElement('li');
  element.textContent = text;
  return element;
}

function scoreRow(label, value) {
  const row = document.createElement('div');
  const name = document.createElement('dt');
  const amount = document.createElement('dd');
  name.textContent = label;
  amount.textContent = value;
  row.append(name, amount);
  return row;
}

function updateGoals(list, level, goals, summary = false) {
  if (list.children.length !== goals.length) {
    list.replaceChildren(...goals.map(() => item('')));
  }
  goals.forEach(({ count, target }, index) => {
    const row = list.children[index];
    const done = count === target;
    if (row.dataset.complete !== String(done)) row.dataset.complete = String(done);
    const progress = target > 1 ? ` · ${count}/${target}` : '';
    const status = done ? ' · Complete' : summary ? ' · Incomplete' : '';
    const text = level.goals[index] + progress + status;
    if (row.textContent !== text) row.textContent = text;
  });
}

export function createCampaignUI() {
  const hud = document.querySelector('#campaign-hud');
  const goalsList = document.querySelector('#attempt-goals');
  const goalsScroll = document.querySelector('#attempt-goals-scroll');
  const clock = document.querySelector('#attempt-clock');
  const details = document.querySelector('#attempt-details');
  const overtime = document.querySelector('#attempt-overtime');
  const dialog = document.querySelector('#attempt-result');
  const mapButton = document.querySelector('#attempt-map');
  const records = document.querySelector('#result-records');
  const warning = document.querySelector('#result-storage-warning');

  return {
    dialog,
    showHUD(visible) {
      hud.hidden = !visible;
      if (visible) goalsList.replaceChildren();
    },
    update(level, { ticks, goals, result, status: attemptStatus = '' }) {
      const remaining = Math.max(0, Math.ceil(level.limits.bronze - ticks / ticksPerSecond));
      const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
      if (clock.textContent !== time) clock.textContent = time;
      const status = remaining === 0 && !result?.medal ? 'Medal window closed' : '';
      if (overtime.textContent !== status) overtime.textContent = status;
      if (details.textContent !== attemptStatus) details.textContent = attemptStatus;
      updateGoals(goalsList, level, goals);
      if (ticks === 0) goalsScroll.scrollTop = 0;
    },
    showResult(level, { ticks, goals, result }, saved, sessionOnly) {
      const { medal, abandoned, failure, score, breakdown } = result;
      const title = medal ? `${capitalize(medal)} medal` : abandoned ? 'Level abandoned' : failure ? 'Level failed' : 'Level complete';
      dialog.dataset.medal = medal ?? 'none';
      dialog.style.setProperty('--result-art-position', `${level.x}% ${level.y}%`);
      document.querySelector('#attempt-level').textContent = `Level ${level.id} · ${level.name}`;
      document.querySelector('#attempt-heading').textContent = title;
      document.querySelector('#attempt-summary').textContent = medal
        ? 'All goals complete.'
        : failure ?? (abandoned ? 'This attempt ended before all goals were complete.' : 'All goals complete after the medal window. No medal earned.');
      mapButton.textContent = medal ? 'Continue' : 'Back to Map';
      updateGoals(document.querySelector('#result-goals'), level, goals, true);

      const scoreRows = scoreCategories
        .filter(([key]) => breakdown[key])
        .map(([key, label]) => scoreRow(label, signed.format(breakdown[key])));
      const total = scoreRow('Total score', number.format(score));
      total.className = 'result-total';
      document.querySelector('#result-score').replaceChildren(...scoreRows, total);

      document.querySelector('#result-finish-time').textContent = `${abandoned || failure ? 'Time played' : 'Finish time'} · ${seconds(ticks)} s`;
      document.querySelector('#result-medals').replaceChildren(...medals.slice().reverse().map((tier) => {
        const cutoff = level.limits[tier];
        const difference = ticks - cutoff * ticksPerSecond;
        const comparison = abandoned || failure ? '' : difference === 0 ? ' · On the cutoff' :
          ` · ${seconds(Math.abs(difference))} s ${difference < 0 ? 'under' : 'over'}`;
        const row = item(`${capitalize(tier)} ≤ ${cutoff} s${comparison}${medal === tier ? ' · Earned' : ''}`);
        row.dataset.medal = tier;
        return row;
      }));

      const improvements = [];
      if (saved) {
        const { previous, record } = saved;
        if (previous?.medal !== record.medal) improvements.push(item(previous ? `Best medal · ${capitalize(record.medal)}` : 'First medal'));
        if (!previous || previous.ticks > record.ticks) improvements.push(item(`Fastest clear · ${seconds(record.ticks)} s`));
        if (!previous || previous.score < record.score) improvements.push(item(`High score · ${number.format(record.score)}`));
      }
      records.hidden = improvements.length === 0;
      document.querySelector('#result-record-list').replaceChildren(...improvements);
      warning.hidden = !saved || !sessionOnly;
      dialog.scrollTop = 0;
      dialog.showModal();
    },
  };
}
