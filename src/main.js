import { testVelocity } from './layout.js';
import { createRuntime } from './runtime.js';
import './style.css';

const viewport = document.querySelector('#viewport');
const status = document.querySelector('#round-status');
const score = document.querySelector('#chaos-score-value');
const launchButton = document.querySelector('#launch');
const resetButton = document.querySelector('#reset');
const roundLabels = {
  ready: 'Ready. Pull the ornament away from the tree, then release.',
  'in-flight': 'In flight',
  hit: 'Tree hit',
  missed: 'Missed',
};

const runtime = createRuntime({
  viewport,
  onRoundState(state) {
    status.textContent = roundLabels[state];
    launchButton.disabled = state === 'in-flight';
  },
  onScoreChange(value) {
    score.textContent = value;
  },
});

if (runtime) {
  const bindings = new AbortController();
  const launch = () => {
    const launchHadFocus = document.activeElement === launchButton;
    if (runtime.launch({ velocity: testVelocity }) && launchHadFocus) resetButton.focus();
  };

  resetButton.disabled = false;
  launchButton.addEventListener('click', launch, { signal: bindings.signal });
  resetButton.addEventListener('click', runtime.reset, { signal: bindings.signal });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      bindings.abort();
      runtime.dispose();
    });
  }
} else {
  status.textContent = '';
  const error = document.querySelector('#playfield-error');
  error.hidden = false;
  error.textContent = 'This browser could not start the playfield. WebGL 2 is required.';
}
