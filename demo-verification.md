# Playable demo verification

ZEC-342 verified the single-scene demo on `main` at `788b340` with Node 26.13.0, npm 11.20.0, and Playwright 1.65.2 on Linux x86-64.

The results below describe that revision. The current Game menu offers **Exit to main menu** to save the round and return to the file selector. For the preset replay on current builds, run `node --test --test-name-pattern="the preset scores its chain reaction" test/runtime.test.js`.

## Run locally

```sh
npm ci
npx playwright-core install chromium --only-shell
npm run build
npm test
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/` for the production preview and choose **Play** on the title screen.

## Browser smoke

Chromium Headless Shell 159.0.8154.6 used software WebGL. The production preview was exercised with mouse input at 1280 × 720 and with emulated Pixel 7 touch at 390 × 844 CSS pixels. Both sessions loaded the scene without browser errors or failed requests. The ready scene and controls were also inspected at tablet size (768 × 1024) and compact landscape size (320 × 200).

- Grab the ornament and pull away from the star. **Draw** and the laser sight follow the gesture. A pull of about 16% hits lower on the tree and about 21% hits higher. At about 20% Draw, steer the laser sight toward the right edge of the tree for a side hit.
- Start a preset shot and press **Reset** while it is in flight. The launcher returns to Ready at zero and stays there after the cancelled shot would have reached the tree.
- Reset after the reaction settles, then launch again. The preset repeats the same chain reaction and score on both input types.

## Demo shot

From zero, open the **Game menu** and select **Test launch**. The shot sticks to the upper tier after about 0.27 simulated seconds. The first burst and five released baubles take the score to **35,000**. Watch the baubles fall and spark on the snow. The secondary contacts and sideways bauble travel earn **Combo +5,000** and bring the total to **45,000**. Open the **Game menu**, select **Reset**, then repeat the shot. Automatic reloads occasionally draw a **Super Bauble!** for a heavier hit or an **Ice Bauble!** that can freeze Frosty. Reset starts another standard shot. To exercise the controlled reload sequence and launch-time effects, run `node --test --test-name-pattern="Bauble|rare ammo|Frosty reacts" test/runtime.test.js`.

Reviewed the root `design.md` and `architecture.md` against the implemented one-scene loop, controls, impacts, scoring, and reset. The observed behavior matched both documents.

The production build passed. Vite reported a bundle size warning for the 721.83 kB JavaScript chunk (190.23 kB gzip). Touch coverage used browser emulation. Physical devices and other browser engines remain outside this run's coverage.
