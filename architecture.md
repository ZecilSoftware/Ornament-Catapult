# Ornament Catapult architecture

## Repository baseline

The starting checkout contained only `LICENSE`. ZEC-336 establishes the browser entry point and the integration contracts below.

## Tooling and deployment

Vite serves native JavaScript modules. Three.js owns rendering and cannon-es owns simulation. Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev` and open the URL Vite prints. `npm run build` writes `dist/`, and `npm run preview` serves that build locally. Deploy `dist/` to a static host over HTTP(S), including a project subpath. The app assumes WebGL 2 and has no backend, asset downloads, or client-side routes.

## Runtime and coordinates

`src/main.js` binds the page controls to `createRuntime({ viewport, onRoundState })`. The runtime owns the sole animation frame, resize observer, round transitions, and cleanup. Each frame it advances cannon-es at 1/60 s with bounded catch-up, synchronizes physics transforms into the scene, and renders once. Input and effects use this frame owner.

Both libraries use Y up and negative Z toward the back of the clearing. The launch lane runs diagonally across X and Z. Distances use the same units in both libraries, and velocity is in units per second. `src/layout.js` contains shared launch and target dimensions so the scene and physics use the same positions. `src/scene.js` builds the visual objects. `src/physics.js` builds a round world with ground, a static tree proxy, and one dynamic projectile.

The page uses a flex column sized to at least the dynamic viewport height. The playfield grows above the controls and title and has a 12rem minimum. CSS makes the canvas fill the playfield without contributing intrinsic size to the layout. The resize observer reads the playfield's content dimensions and updates the renderer size and scene framing. Below a 0.68 playfield aspect ratio, the camera retains the narrow portrait pose and reduces zoom to fit the taller canvas without pushing the tree deeper into the fog.

## Integration contracts

- `runtime.launch({ velocity: { x, y, z } })` accepts a finite, nonzero world-space velocity once per round and returns whether the shot was accepted. Input maps pull direction and strength to that vector. The test button uses the shared preset from `layout.js`.
- `runtime.onImpact(handler)` returns an unsubscribe function. Each impact has `{ source, target, point: { x, y, z }, speed }`, with role strings, a world-space contact point, and the absolute closing speed at the contact in units per second. The scaffold emits the first projectile-to-tree contact per round. The physics factory queues data during stepping, and the runtime dispatches it after stepping so consumers can safely update game state.
- `onRoundState(state)` receives `ready`, `in-flight`, `hit`, or `missed`. A shot that leaves the arena or times out before hitting the tree becomes a miss. The simulation can continue after the first hit.
- `runtime.reset()` cancels active aim, replaces the round world, chooses the loaded ornament, and restores the ready projectile and UI. The scene, renderer, and impact subscribers persist. Downstream reset work should clear score and transient effects here, and rebuild bodies and constraints through the physics factory.
- `runtime.dispose()` stops frame and resize work, drops round and subscriber references, and disposes scene and renderer resources. It can run inside an impact subscriber. The active frame exits before rendering or requesting another frame. The page entry point owns and removes the button bindings on module disposal.

## Launcher ornament lifecycle

`src/ornaments.js` builds the 20 named models and a shared cap under one persistent projectile group. Models are built from Three.js geometry, with dimensions expressed relative to the projectile radius. The runtime calls `loadOrnament()` once per reset, including initialization, to show one model and place the cap. Both aiming and flight move that same group. The models stay attached so the runtime can dispose each geometry and material with the scene, including resources shared by multiple pieces and meshes that use several materials. `src/physics.js` uses the shared radius and mass for all variants.

`src/aim.js` captures one pointer on the ready ornament. A downward screen-space drag pulls backward along the horizontal launch axis. Sideways movement adds a smaller pull perpendicular to that axis. The full-power drag scales with playfield height within CSS-pixel limits. The binding requires a minimum backward pull, caps the world-space displacement, and reverses it to launch with lift proportional to power. Mouse and touch use the same mapping at every camera angle. During aim, the projectile group and bands follow the pull. Release adds the round body at the pulled position and the runtime follows its transforms with the same group. The keyboard preset uses the same forward axis from the loaded origin. Cancellation, reset, and disposal release pointer capture.

The aim binding positions a circular DOM touch target over the ready ornament using the live camera projection on resize. The target has a minimum 32 CSS pixel diameter, and CSS applies `touch-action: none` only there. The runtime updates the camera matrices before positioning the grab target. The scene converts the ornament’s world position into the rotated slingshot’s local coordinates so its bands stay connected to the local fork anchors during the pull. The canvas captures an accepted pointer so the drag can continue outside the target. Touches elsewhere on the playfield retain native page scrolling.

## Browser regression checks

After `npm ci`, install headless Chromium with `npx playwright-core install chromium --only-shell` and run `npm test`. The browser checks use the live camera projection to aim at the launcher. They exercise all 20 random selection intervals in a portrait playfield and follow each rendered model through drag and launch. Landscape checks cover straight mouse and touch shots, cancellation, reset, and preset launch. A 320 × 640 touch test verifies that a grab 10 CSS pixels off center still launches a tree hit. Framing checks cover the relative offset from the earlier PR #8 layout, room to keep both subjects in view, and the launcher’s alignment with the preset. A 320 × 200 touch test launches by dragging the ornament and scrolls to Reset with a swipe elsewhere on the playfield. The lifecycle check disposes the runtime from an impact subscriber and confirms the canvas was removed and zero animation frames remain pending.

## ZEC-337 scene integration

`layout.js` defines the ground, tree and decoration dimensions, and the slingshot pose and local band anchors. Decoration coordinates are local to the tree root at `(0, 0, treeZ)`, with a branch index matching `treeLayers`. The tree root sits at Z = −11. The loaded ornament sits at X = −3.6 and Z = 4.6, about 16 world units from the tree horizontally. The normalized horizontal vector between them sets the slingshot yaw and the forward axis for the preset and pull controls. The visible ground and cannon-es ground plane share `groundY`. The 1.5× tree scale expands the trunk, branch tiers, topper, and decoration coordinates. The cannon-es proxy reads the scaled trunk and tier dimensions directly. Presents follow scaled offsets around the tree while keeping their individual sizes.

`createScene()` exposes the ground mesh, tree and slingshot groups, branch groups in `treeLayers` order, ornament groups in `decorations` order, and the projectile group. Each branch group is offset to its tier's base and parents its ornaments. Branch and decoration transforms are available for the physics integration to animate or reparent. Meshes, light sprites, presents, and snow use procedural geometry and a generated radial texture. The right-side evergreen rows and drifts reuse the clearing’s geometry and materials on the far side of the launch lane. They sit outside the approved portrait view and have no physics bodies.

`framing.js` fits padded bounds for the tree, presents, slingshot, and all 20 launcher ornament models. A 31° vertical field of view reduces the apparent size difference between near and far objects. Above a playfield aspect ratio of 1.35, the camera blends toward an offset view that keeps the tree and launcher apart on screen. In landscape, the vertical fit blends toward ready-pose mesh bounds, and the horizontal projection shift moves the launcher left while respecting the padded subject bounds. In tall portrait playfields, a small vertical projection shift moves the subjects lower. That shift fades as the playfield gets shorter to preserve space below the loaded ornament. The world-space offset and camera fit put the ready ornament about 15 percentage points of playfield width farther left across the tested sizes. The camera reuses ready-pose bounds on resize even after launch. The runtime owns snowfall updates, and the scene frees shared geometry, materials, and textures at disposal.

## ZEC-349 tree attachments

The first projectile-to-tree impact adds a `branchIndex` to the impact event. It identifies the contacted collider's tier in `treeLayers`, with `null` for the trunk. The physics world captures the projectile pose at contact and removes its body after the current physics step. The runtime synchronizes that pose, then reparents the render group to the matching tier or tree root while preserving its world transform. The existing impact notification still goes out once per shot with the point and speed from the collision.

The runtime applies a damped visual rotation to the struck group using the contact point and speed. The ornament follows that group through its local transform. The physics proxy stays static since the round allows one projectile and its simulation ends on attachment. Reset reparents the projectile to the scene, clears the rotation and reaction state, then restores the ready pose from a fresh physics world.
