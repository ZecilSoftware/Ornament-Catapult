import { shotElevation, testVelocity } from './layout.js';
import { createRuntime } from './runtime.js';
import './style.css';

const viewport = document.querySelector('#viewport');
const status = document.querySelector('#round-status');
const elevation = document.querySelector('#elevation');
const launchButton = document.querySelector('#launch');
const resetButton = document.querySelector('#reset');
const roundLabels = {
  ready: 'Ready. Pull the ornament down, then release.',
  'in-flight': 'In flight',
  hit: 'Tree hit',
  missed: 'Missed',
};
elevation.min = shotElevation.min;
elevation.max = shotElevation.max;
elevation.value = shotElevation.default;

const runtime = createRuntime({
  viewport,
  getElevation: () => elevation.valueAsNumber,
  onRoundState(state) {
    status.textContent = roundLabels[state];
    elevation.disabled = state !== 'ready';
    launchButton.disabled = state !== 'ready';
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
  status.textContent = 'This browser could not start the playfield. WebGL 2 is required.';
}
