import { medals, ticksPerSecond } from './campaign-progress.js';
import { campaignChecklist } from './campaign-checklist.js';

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

function checklistRow(list, index) {
  const row = document.createElement('li');
  const checkbox = document.createElement('span');
  const copy = document.createElement('div');
  const label = document.createElement('span');
  const progress = document.createElement('small');
  label.id = `${list.id}-label-${index}`;
  progress.id = `${list.id}-progress-${index}`;
  progress.className = 'goal-progress';
  checkbox.className = 'goal-checkbox';
  checkbox.setAttribute('role', 'checkbox');
  checkbox.setAttribute('aria-readonly', 'true');
  checkbox.setAttribute('aria-labelledby', label.id);
  checkbox.setAttribute('aria-describedby', progress.id);
  copy.append(label, progress);
  row.append(checkbox, copy);
  return row;
}

function updateGoals(list, level, attempt, summary = false) {
  const checklist = campaignChecklist(level, attempt);
  if (list.children.length !== checklist.length) {
    list.replaceChildren(...checklist.map((_, index) => checklistRow(list, index)));
  }
  checklist.forEach(({ label, count, target, complete, ordered, current, waiting }, index) => {
    const row = list.children[index];
    const [checkbox, copy] = row.children;
    const [labelNode, progressNode] = copy.children;
    const checked = String(complete);
    if (checkbox.getAttribute('aria-checked') !== checked) checkbox.setAttribute('aria-checked', checked);
    const isCurrent = !summary && ordered && current;
    if (isCurrent && !row.hasAttribute('aria-current')) row.setAttribute('aria-current', 'step');
    else if (!isCurrent && row.hasAttribute('aria-current')) row.removeAttribute('aria-current');
    const progress = target > 1 ? `${number.format(count)}/${number.format(target)}` : '';
    const status = summary ? (complete ? 'Complete' : 'Incomplete')
      : ordered ? (complete ? 'Complete' : current ? 'Current' : 'Locked')
      : waiting ? 'Locked' : '';
    const text = [status, progress].filter(Boolean).join(' · ');
    if (labelNode.textContent !== label) labelNode.textContent = label;
    if (progressNode.textContent !== text) progressNode.textContent = text;
  });
}

export function createCampaignUI() {
  const hud = document.querySelector('#campaign-hud');
  const goalsList = document.querySelector('#attempt-goals');
  const goalsPanel = goalsList.closest('.attempt-goals');
  const clock = document.querySelector('#attempt-clock');
  const clockLabel = document.querySelector('#attempt-clock-label');
  const readyHint = document.querySelector('#attempt-ready');
  const details = document.querySelector('#attempt-details');
  const overtime = document.querySelector('#attempt-overtime');
  const restartButton = document.querySelector('#attempt-restart');
  const dialog = document.querySelector('#attempt-result');
  const mapButton = document.querySelector('#attempt-map');
  const records = document.querySelector('#result-records');
  const warning = document.querySelector('#result-storage-warning');

  return {
    dialog,
    showHUD(visible) {
      hud.hidden = !visible;
      restartButton.hidden = true;
      if (visible) goalsList.replaceChildren();
    },
    update(level, attempt) {
      const { ticks, started, result, status: attemptStatus = '' } = attempt;
      const ready = !started && !result;
      const label = ready ? 'Ready' : 'Medal time left';
      if (clockLabel.textContent !== label) clockLabel.textContent = label;
      readyHint.hidden = !ready;
      const remaining = Math.max(0, Math.ceil(level.limits.bronze - ticks / ticksPerSecond));
      const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
      if (clock.textContent !== time) clock.textContent = time;
      const status = remaining === 0 && !result?.medal ? 'Medal window closed' : '';
      if (overtime.textContent !== status) overtime.textContent = status;
      const hideRestart = !started || remaining > 0 || Boolean(result);
      if (restartButton.hidden !== hideRestart) restartButton.hidden = hideRestart;
      if (details.textContent !== attemptStatus) details.textContent = attemptStatus;
      updateGoals(goalsList, level, attempt);
      if (ready) goalsPanel.scrollTop = 0;
    },
    showResult(level, attempt, saved, sessionOnly) {
      const { ticks, result } = attempt;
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
      updateGoals(document.querySelector('#result-goals'), level, attempt, true);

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
