import { campaignLevels } from './campaign-levels.js';
import { medals } from './campaign-progress.js';
import { createSaveFiles, maxNameLength, slotCount } from './save-files.js';

const numberFormat = new Intl.NumberFormat();
const displayMedals = medals.slice().reverse();

function createSlotProgress(file, index) {
  let best = file.best;
  const counts = { gold: 0, silver: 0, bronze: 0 };
  for (const { id } of campaignLevels) {
    const record = file.campaign?.[id];
    if (Number.isSafeInteger(record?.score)) best = Math.max(best, record.score);
    if (medals.includes(record?.medal)) counts[record.medal]++;
  }

  const progress = document.createElement('span');
  progress.className = 'slot-progress';
  progress.id = `slot-progress-${index + 1}`;
  const score = document.createElement('span');
  score.className = 'slot-score';
  score.textContent = `Best ${numberFormat.format(best)}`;
  const medalSummary = document.createElement('span');
  medalSummary.className = 'slot-medals';
  medalSummary.setAttribute('aria-hidden', 'true');
  for (const medal of displayMedals) {
    const tally = document.createElement('span');
    tally.dataset.medal = medal;
    const icon = document.createElement('span');
    icon.className = 'medal-icon';
    tally.append(icon, numberFormat.format(counts[medal]));
    medalSummary.append(tally);
  }
  const description = document.createElement('span');
  description.className = 'visually-hidden';
  description.textContent = displayMedals.map((medal) => {
    const count = counts[medal];
    return `${numberFormat.format(count)} ${medal} ${count === 1 ? 'medal' : 'medals'}`;
  }).join(', ');
  progress.append(score, medalSummary, description);
  return progress;
}

export function bindFileSelect({ onPlay, onBack, signal }) {
  const screen = document.querySelector('#file-select');
  const slots = document.querySelector('#save-slots');
  const storageStatus = document.querySelector('#file-storage-status');
  const nameDialog = document.querySelector('#name-dialog');
  const eraseDialog = document.querySelector('#erase-dialog');
  const nameForm = document.querySelector('#name-form');
  const eraseForm = document.querySelector('#erase-form');
  const playerName = document.querySelector('#player-name');
  const eraseDetail = document.querySelector('#erase-detail');
  const storage = createSaveFiles(document);
  const options = { signal };
  let selectedIndex;
  let eraseId;
  playerName.maxLength = maxNameLength;

  function render(focusIndex = 0) {
    const rows = Array.from({ length: slotCount }, (_, index) => {
      const file = storage.read(index);
      const row = document.createElement('li');
      row.className = 'file-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'file-slot';
      const number = document.createElement('span');
      number.className = 'slot-number';
      number.textContent = index + 1;
      const label = document.createElement('bdi');
      label.className = 'slot-name';
      label.textContent = file?.name ?? 'New game';
      button.append(number, label);
      button.setAttribute('aria-label', `Slot ${index + 1}, ${label.textContent}`);
      if (file) {
        const progress = createSlotProgress(file, index);
        button.append(progress);
        button.setAttribute('aria-describedby', progress.id);
      }
      button.addEventListener('click', (event) => {
        const current = storage.read(index);
        if (current) {
          onPlay(index, current, event);
        } else {
          selectedIndex = index;
          nameForm.reset();
          playerName.setCustomValidity('');
          nameDialog.showModal();
        }
      });

      row.append(button);
      if (file) {
        const erase = document.createElement('button');
        erase.type = 'button';
        erase.className = 'slot-erase';
        erase.textContent = 'Erase';
        erase.setAttribute('aria-label', `Erase slot ${index + 1}, ${file.name}`);
        erase.addEventListener('click', () => {
          const current = storage.read(index);
          if (current?.id !== file.id) {
            render(index);
            return;
          }
          selectedIndex = index;
          eraseId = file.id;
          eraseDetail.textContent = `Erase “${file.name}” and its scores from slot ${index + 1}?`;
          eraseDialog.showModal();
        });
        row.append(erase);
      }
      return row;
    });
    slots.replaceChildren(...rows);
    storageStatus.textContent = storage.hasSessionFiles ? 'Some changes could not be saved to cookies and will only last until you leave or reload.' : '';
    rows[focusIndex].firstElementChild.focus();
  }

  slots.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const buttons = Array.from(slots.querySelectorAll('.file-slot'));
    const index = buttons.indexOf(event.target);
    if (index === -1) return;
    event.preventDefault();
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    buttons[(index + direction + slotCount) % slotCount].focus();
  }, options);

  for (const dialog of [nameDialog, eraseDialog]) {
    dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close(), options);
  }
  playerName.addEventListener('input', () => playerName.setCustomValidity(''), options);
  nameForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!playerName.value.trim()) {
      playerName.setCustomValidity('Enter a player name.');
      playerName.reportValidity();
      return;
    }
    const file = storage.create(selectedIndex, playerName.value);
    nameDialog.close();
    render(selectedIndex);
    // Keep the storage warning visible on the selector if creating the file failed to save.
    if (file && !storage.isSessionFile(selectedIndex)) onPlay(selectedIndex, file, event);
  }, options);

  eraseForm.addEventListener('submit', (event) => {
    event.preventDefault();
    storage.erase(selectedIndex, eraseId);
    eraseDialog.close();
    render(selectedIndex);
  }, options);
  document.querySelector('#file-back').addEventListener('click', onBack, options);
  screen.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !nameDialog.open && !eraseDialog.open) onBack();
  }, options);

  return {
    show(index) {
      screen.hidden = false;
      render(index);
    },
    hide() {
      nameDialog.close();
      eraseDialog.close();
      screen.hidden = true;
    },
    read: storage.read,
    saveCheckpoint: storage.saveCheckpoint,
    saveResult: storage.saveResult,
    isSessionFile: storage.isSessionFile,
  };
}
