# Ornament Catapult architecture

## Repository baseline

The starting checkout contained only `LICENSE`. ZEC-336 establishes the browser entry point and the integration contracts below.

## Tooling and deployment

Vite serves native JavaScript modules. Three.js owns rendering and cannon-es owns simulation. Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev` and open the URL Vite prints. `npm run build` writes `dist/`, and `npm run preview` serves that build locally. Deploy `dist/` to a static host over HTTP(S), including a project subpath. The app assumes WebGL 2 and has no backend, asset downloads, or client-side routes.

## Runtime and coordinates

`src/main.js` binds the page controls to `createRuntime({ viewport, onRoundState })`. The runtime owns the sole animation frame, resize observer, round transitions, and cleanup. Each frame it advances cannon-es at 1/60 s with bounded catch-up, synchronizes physics transforms into the scene, and renders once. Input and effects use this frame owner.

Both libraries use Y up, X across the launch lane, and negative Z downrange. Distances use the same units in both libraries, and velocity is in units per second. `src/layout.js` contains shared launch and target dimensions so the scene and physics use the same positions. `src/scene.js` builds the visual objects. `src/physics.js` builds a round world with ground, a static tree proxy, and one dynamic projectile.

The page uses a flex column sized to at least the dynamic viewport height. The playfield grows above the controls and title and has a 12rem minimum. CSS makes the canvas fill the playfield without contributing intrinsic size to the layout. The resize observer reads the playfield's content dimensions and updates the renderer size and camera aspect ratio. Below a 1.1 aspect ratio, it reduces camera zoom to keep the launch lane in frame. The camera stays at a fixed position so the taller mobile layout does not increase the fog over the tree.

## Integration contracts

- `runtime.launch({ velocity: { x, y, z } })` accepts a finite, nonzero world-space velocity once per round and returns whether the shot was accepted. The test button uses the shared preset from `layout.js` at the launcher origin. Drag input calls the same internal launch function with its computed velocity and pulled starting position.
- `runtime.onImpact(handler)` returns an unsubscribe function. Each impact has `{ source, target, point: { x, y, z }, speed }`, with role strings, a world-space contact point, and the absolute closing speed at the contact in units per second. The scaffold emits the first projectile-to-tree contact per round. The physics factory queues data during stepping, and the runtime dispatches it after stepping so consumers can safely update game state.
- `onRoundState(state)` receives `ready`, `in-flight`, `hit`, or `missed`. A shot that leaves the arena or times out before hitting the tree becomes a miss. The simulation can continue after the first hit.
- `runtime.reset()` cancels active aim, replaces the round world, chooses the loaded ornament, and restores the ready projectile and UI. The scene, renderer, and impact subscribers persist. Downstream reset work should clear score and transient effects here, and rebuild bodies and constraints through the physics factory.
- `runtime.dispose()` stops frame and resize work, drops round and subscriber references, and disposes scene and renderer resources. It can run inside an impact subscriber. The active frame exits before rendering or requesting another frame. The page entry point owns and removes the button bindings on module disposal.

## Launcher ornament lifecycle

`src/ornaments.js` builds the 20 named models and a shared cap under one persistent projectile group. Models are built from Three.js geometry, with dimensions expressed relative to the projectile radius. The runtime calls `loadOrnament()` once per reset, including initialization, to show one model and place the cap. Both aiming and flight move that same group. The models stay attached so the runtime can dispose each geometry and material with the scene, including resources shared by multiple pieces and meshes that use several materials. `src/physics.js` uses the shared radius and mass for all variants.

`src/aim.js` uses the same projected grab target for mouse and touch and projects pointer motion onto the horizontal plane through the launcher. It prevents forward pull, ignores releases below 0.09 world units, and caps the pull at 0.85 world units. At full pull, the launch speed matches the preset, with horizontal direction opposite the pull. While aiming, the runtime moves the projectile group and bands together. The launch function releases capture and retracts the bands before syncing the same rendered group to the new body position.
Release uses the final pointer coordinates even beyond the canvas. An invalid release projection, pointer cancellation, capture loss, window blur, playfield resize, reset, or disposal clears the active pull.

The aim binding positions a circular DOM touch target over the ready ornament using the live camera projection on resize. The target has a minimum 32 CSS pixel diameter, and CSS applies `touch-action: none` only there. The canvas captures an accepted pointer so the drag can continue outside the target. Touches elsewhere on the playfield retain native page scrolling.

## Browser regression checks

After `npm ci`, install headless Chromium with `npx playwright-core install chromium --only-shell` and run `npm test`. The browser checks use the live camera projection to aim at the launcher. They exercise all 20 random selection intervals in a portrait playfield and follow each rendered model through drag and launch. Landscape checks cover mouse and touch aiming, cancellation, reset, and preset launch. A 320 × 200 touch test launches by dragging the ornament and scrolls to Reset with a swipe elsewhere on the playfield. The lifecycle check disposes the runtime from an impact subscriber and confirms the canvas was removed and zero animation frames remain pending.
