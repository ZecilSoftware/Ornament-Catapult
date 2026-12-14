import { campaignLevels } from './campaign-levels.js';
import { discoveredLevels, medals, ticksPerSecond } from './campaign-progress.js';

const numbers = new Intl.NumberFormat();
const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

export function bindWorldMap({ onPlay, onFreePlay, onFiles, signal }) {
  const screen = document.querySelector('#world-map');
  const locations = document.querySelector('#atlas-locations');
  const trail = document.querySelector('#atlas-trail');
  const play = document.querySelector('#play-level');
  const options = { signal };
  let progress;
  let selected;

  function select(level) {
    selected = level;
    const record = progress?.[level.id];
    for (const pin of locations.children) {
      const current = Number(pin.dataset.level) === level.id;
      pin.setAttribute('aria-pressed', String(current));
      pin.tabIndex = current ? 0 : -1;
    }
    document.querySelector('#briefing-number').textContent = `Level ${level.id}`;
    document.querySelector('#briefing-title').textContent = level.name;
    document.querySelector('#briefing-art').style.backgroundPosition = `${level.x}% ${level.y}%`;
    document.querySelector('#briefing-goals').replaceChildren(...level.goals.map((goal) => {
      const item = document.createElement('li');
      item.textContent = goal;
      return item;
    }));
    const setup = document.querySelector('#briefing-setup');
    const pattern = level.setup?.ammo;
    const hint = level.setup?.hint;
    const allowance = level.setup?.launchLimit;
    const reloads = pattern ? `Start with Standard. Reloads repeat ${pattern.map(capitalize).join(' → ')}.` : '';
    setup.textContent = [allowance && `You have ${allowance} launches.`, reloads, hint].filter(Boolean).join(' ');
    setup.hidden = !setup.textContent;
    document.querySelector('#briefing-record').textContent = record
      ? `Best score ${numbers.format(record.score)} · ${(record.ticks / ticksPerSecond).toFixed(2)} s fastest`
      : 'Best score —';
    const bestMedalIndex = medals.indexOf(record?.medal);
    document.querySelector('#briefing-medals').replaceChildren(...medals.map((medal, index) => {
      const item = document.createElement('li');
      const earned = index <= bestMedalIndex;
      item.dataset.medal = medal;
      item.dataset.earned = earned;
      const icon = document.createElement('span');
      icon.className = 'medal-icon briefing-medal-icon';
      icon.setAttribute('aria-hidden', 'true');
      item.append(icon);
      if (earned) {
        const check = document.createElement('span');
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓ ';
        item.append(check);
      }
      item.append(`${capitalize(medal)} `);
      const time = document.createElement('strong');
      time.textContent = `≤ ${level.limits[medal]} s`;
      item.append(time);
      const label = document.createElement('span');
      label.className = 'visually-hidden';
      label.textContent = earned ? ' Earned' : ' Unearned';
      item.append(label);
      return item;
    }));
    play.disabled = !level.objectives;
    play.textContent = level.objectives ? 'Play level' : 'Coming soon';
  }

  function show(file, selectedId) {
    progress = file.campaign;
    const levels = discoveredLevels(progress);
    screen.classList.toggle('atlas-expanded', levels.length > 5);
    const cleared = levels.filter(({ id }) => medals.includes(progress?.[id]?.medal)).length;
    document.querySelector('#atlas-player').textContent = file.name;
    document.querySelector('#atlas-progress').textContent = ` · ${cleared} of ${campaignLevels.length} cleared`;
    const pins = levels.map((level) => {
      const pin = document.createElement('button');
      const record = progress?.[level.id];
      pin.type = 'button';
      pin.className = 'atlas-pin';
      pin.dataset.level = level.id;
      if (medals.includes(record?.medal)) pin.dataset.medal = record.medal;
      pin.style.left = `${level.x}%`;
      pin.style.top = `${level.y}%`;
      pin.textContent = level.id;
      pin.setAttribute('aria-label', `Level ${level.id}, ${level.name}${record?.medal ? `, ${record.medal}` : ''}`);
      pin.addEventListener('click', () => select(level));
      return pin;
    });
    locations.replaceChildren(...pins);
    // A 3:2 coordinate space keeps the trail rotation aligned at every map size.
    trail.replaceChildren(...levels.slice(1).map((level, index) => {
      const previous = levels[index];
      const dx = level.x - previous.x;
      const dy = (level.y - previous.y) * 2 / 3;
      const segment = document.createElement('span');
      segment.style.left = `${previous.x}%`;
      segment.style.top = `${previous.y}%`;
      segment.style.width = `${Math.hypot(dx, dy)}%`;
      segment.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      return segment;
    }));
    const level = levels.find(({ id }) => id === selectedId) ??
      levels.find(({ id }) => !medals.includes(progress?.[id]?.medal)) ?? levels.at(-1);
    screen.hidden = false;
    select(level);
    pins[levels.indexOf(level)].focus({ preventScroll: levels.length <= 5 });
  }

  locations.addEventListener('keydown', (event) => {
    const direction = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const pins = [...locations.children];
    const index = pins.indexOf(event.target);
    if (!direction || index < 0) return;
    event.preventDefault();
    const next = pins[Math.max(0, Math.min(pins.length - 1, index + direction))];
    next.focus();
    next.click();
  }, options);
  play.addEventListener('click', (event) => {
    if (selected?.objectives) onPlay(selected, event);
  }, options);
  document.querySelector('#free-play').addEventListener('click', onFreePlay, options);
  document.querySelector('#map-files').addEventListener('click', onFiles, options);
  screen.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onFiles();
  }, options);

  return { show, hide() { screen.hidden = true; } };
}
