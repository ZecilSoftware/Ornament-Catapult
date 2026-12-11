# Ornament Catapult design

## Repository baseline

Before ZEC-336, the default branch tracked only `LICENSE`. There was no browser entry point, gameplay code, or build tooling.

## ZEC-336 scaffold

The page opens with a small winter scene and a loaded ornament. **Test launch** fires a preset shot so the squad can verify flight and a tree collision. The round status reads Ready, In flight, Tree hit, or Missed. **Reset** restores the loaded shot immediately, including mid-flight.

Both actions use native buttons and work with mouse, touch, or keyboard. A polite status region announces round changes. The viewport resizes with the page, and a visible message explains if WebGL 2 is unavailable.

Acceptance for this scaffold is a clean local startup, a visible Three.js scene, a test shot that moves under cannon-es gravity and registers a tree hit, a repeatable reset, and a successful production build.

## Playfield layout

The playfield fills the page inside its border. The upper-right arcade readout stacks a cream **SCORE** label over softly glowing gold digits directly on the scene. Both use pixel type edged with dark shadows for contrast against the sky and snow. The current round starts at `000000` and uses at least six digits throughout play, so a score of 35,000 reads `035000`. **Test launch** and **Reset** sit over the lower-right corner of the scene. In short, narrow windows such as 320 × 200, the buttons stack at the lower left and the score uses a compact layout to keep the slingshot and tree visible. Both actions are available without scrolling.

During a pull, the Draw percentage appears on the left. On narrow portrait screens such as 320 × 640, it sits below the score so both remain readable. Round status is announced to screen readers, and a WebGL startup failure displays a visible message. The game title appears in the browser tab.

## Playable slice

1. Grab the loaded ornament with a mouse or touch gesture. Pull away from the spot you want to aim toward. The shot starts in the opposite direction on screen. Pull farther for more power. The ornament and bands follow the pull. Release to fire. Cancellation returns to Ready, and releasing outside the canvas completes an active pull.
2. Hit the tree anywhere. Upper, lower, and side hits should move branches or decorations. A reproducible shot should knock a decoration loose and cause a secondary collision.
3. Show impact particles, brief camera feedback, and a chaos score. Reset restores the scene and score for another try.

Keep a preset launch available to keyboard players through the same launch path as drag input. Keep reset keyboard accessible, communicate state in text, and respect reduced-motion preferences when adding camera effects.

ZEC-337 owns the festive scene, ZEC-338 tree and decoration reactions, ZEC-339 drag input, ZEC-340 scoring and round UI, and ZEC-341 impact effects. The playable slice is ready for demo verification when a player can fire on mouse or touch, cause a visible chain reaction, read the result, and start fresh without reloading.

## ZEC-339 drag controls

Mouse and touch use the same grab region around the loaded ornament. The loaded ornament moves toward the foreground and follows the angle of the pull on screen, with both bands attached. The ornament can move up to 5.1 world units from its ready position. The Draw readout shows how much of that range you are using. The gesture has more travel on larger playfields. If the edge is closer in the direction you pull, the shorter gesture still reaches 100% Draw.

To retest on desktop and phone, follow the line from the tree’s star through the loaded ornament. Grab the ornament and pull away from the star along that line to about 16% Draw, then release. Reset and try about 21% Draw to hit higher along the same aim. Full draw can hit the upper tree along that line. On a 320 × 200 touch screen, about 20% Draw also hits along this line. Change the pull angle to steer left or right. Gravity curves the shot as it travels. Test launch fires its preset shot.

Release anywhere on or off the playfield to fire the loaded ornament from its pulled position. The bands snap back immediately. A tap or short pull leaves the ornament loaded. Losing focus or resizing the playfield during a pull cancels it and restores the ready pose, as does a browser-cancelled gesture.

## ZEC-346 launcher ornaments

The launcher draws from 20 equally likely ornaments. The original round bauble, faceted globe, diamond, wreath, cube, and drop are joined by a star, snowflake, candy cane, bell, gift, snowman, Christmas tree, gingerbread cookie, peppermint, striped bauble, pinecone, mitten, Santa hat, and heart. Silhouettes and details such as the candy stripes, gift ribbons, and pinecone scales help distinguish them. Consecutive loads can draw the same ornament. Each design uses the same shot physics so a familiar pull behaves consistently.

Grab the loaded ornament and pull it back. The ornament moves toward the foreground and the bands stretch with it. Release to send that same ornament down the lane from the pulled position. A tap or cancelled drag returns it to the launcher. Reset during aiming or flight cancels the current shot and loads another random ornament. The preset launch button also fires the currently loaded ornament.

Mouse and touch launch speed increases linearly with draw. Half draw is 45 world units per second and full draw is 90. **Test launch** fires at 60 world units per second, equivalent to two-thirds draw.

## Laser sight

Pull far enough to fire and a thin pink laser sight traces the ornament’s expected arc. Change the pull angle or strength to move where the guide ends. It follows the predicted path through the air to the first contact and clears as soon as you release, cancel, or Reset. The guide stays steady and dims with reduced motion. Its width stays readable on narrow touch screens.

## ZEC-352 automatic reload

The slingshot loads a random ornament on startup, on Reset, and as soon as the current shot first hits the tree or the snow. The launcher accepts another drag or preset shot immediately. The status shows Tree hit or Missed until the next launch. Shots that escape the playfield or time out also count as misses and reload.

The tree and decorations keep their state between shots, so the next ornament can strike during an ongoing reaction. Ornaments that stick to the tree stay there until a later shot knocks them loose or the player resets. A shot that touches the snow can keep bouncing and can still stick if it reaches the tree. A bouncing shot clears after four seconds from launch or when it leaves the playfield. Ornaments still in flight pass through each other. Reset clears the previous shots and restores the tree and decorations.

## ZEC-337 festive clearing

The playfield is a toy-scale snow clearing framed at a three-quarter angle. The scalloped fir, gold star, glossy baubles, warm string lights, wrapped presents, and loaded slingshot stay in view together. The fir is 50% larger than in the first scene pass so it still dominates the clearing from farther downrange. Snowy evergreens and snowbanks leave an open stretch of snow along the launch lane. The entire tree is the target.

The slingshot is twice as tall, with a raised fork and a loaded ornament 2.8 world units above the snow. The camera leaves room for the longer pull so the launcher and tree stay visible on desktop and touch screens.

Snow drifts through the scene during play and stays still when reduced motion is enabled. Flake sizes vary randomly from the original size up to four times that size. The Test launch and Reset buttons remain available for checking the scene with mouse, touch, or keyboard alongside drag aiming.

## ZEC-349 tree attachments

On the first tree contact, the launched ornament sticks where it hits. A branch hit makes that tier, its lights, and the new ornament wobble. The fixed trunk transfers a jolt to the lowest tier when struck. The ornament stays on the tree when the motion settles. A later direct hit knocks it loose and the new shot sticks in its place. The loose ornament carries the impact into the clearing and can bounce off the snow or strike other props. Ground contact before a tree hit still allows the ornament to bounce.

Reset clears all attached shots and tree motion and loads an ornament at the slingshot for the next round.

## ZEC-338 decoration chain reaction

The tree, baubles, and presents hold their ready poses until the shot first hits the tree, including a direct hit on a hanging bauble. Each bauble hangs vertically from a short branch tip beyond the foliage so its full shape is visible at rest. A missed shot leaves the decorations in place. After contact, the tiers can rock independently, and their baubles can swing through the foliage before settling below their hangers. A hard jolt or a direct hit can snap a hanger. A falling bauble can bounce off the snow, strike another decoration, or tip a present. The shot sticks to the struck tier, including when it first hits a bauble on that tier or grazes the star on the upper tier. The rest of the scene keeps moving after the status changes to Tree hit.

To reproduce the preset reaction, click **Test launch**. The shot sticks to the upper tier about 0.27 seconds after launch and knocks five baubles loose. The five baubles hit the snow over the next few seconds. Click **Reset** and **Test launch** again to repeat it. A shot into the middle tier can still knock a bauble into a present.

## ZEC-340 chaos score and reset

The first tree hit earns 10,000 points. Each ornament knocked loose, including one from an earlier shot, adds 5,000, and each distinct pair of objects in a meaningful secondary collision adds 1,000. The preset scores 35,000 when it hits the upper tier and knocks five baubles loose. In a fresh round, it settles at 40,000 after those baubles hit the snow. Resting contacts and repeated collisions between the same pair earn no additional points. Points and contact history carry over as the slingshot reloads. The reaction can keep earning points while the next shot is in flight.

Use **Reset** at any time, including while pulling, in flight, or after the reaction settles. It cancels the draw readout and any active shot, restores the tree, hanging baubles and presents, and sets the score to zero. The launcher picks a fresh random ornament for the next shot. The Reset button can be focused with Tab and activated with Enter or Space.

## ZEC-341 impact feedback

At first contact, a bright shower of green, red, blue, gold, and silver sparkles spreads from the struck spot. Each burst mixes full-size sparkles with smaller ones down to a quarter of that size. The burst spreads 40% farther sideways than before. When a bauble hits the snow, its burst fans out above the landing spot and stays visible in front of nearby decorations, including on portrait touch screens. Impacts at or above 10 world units per second briefly shake the view. The preset hits hard enough to trigger the shake. The shake settles within a quarter second and the sparkles fade in about half a second or less.

With reduced motion enabled, the sparks still mark the collisions and the camera stays steady. **Reset** clears active sparks and camera shake immediately. Try **Test launch** in both desktop and portrait touch views to see sparks on the upper tier and where the baubles land in the snow.

## ZEC-343 enhanced effects

A soft halo follows the warm tree bulbs and bright impact sparkles. A tree hit that knocks at least three ornaments loose within 350 ms sends up a short gold shower from the impact point. **Test launch** demonstrates the effect in a fresh round. With reduced motion enabled, the soft halo remains and the gold shower is skipped.

Use **FX** to turn the enhanced effects on or off during play. The switch starts on when the browser supports the bloom buffer. Aiming, physics, scoring, and basic impact feedback are available in either mode. **Reset** clears any active or pending gold shower and keeps the current FX setting.

## ZEC-359 gift bursts

A moving launcher shot that hits a wrapped gift hard enough makes the lid, wrapping, and ribbon fly apart in a shower of sparks. A loose bauble can tip or move a gift. Each gift can pop once per round and ejects one equally likely toy from a pool of 20, including a rubber duck, race car, teddy bear, robot, and dinosaur. Different gifts can contain the same toy.

The toy tumbles out in a direction based on the shot's approach and the face it hits, with a small random variation. It lands upright in the snow near the tree, about a second later, and stays there until **Reset**. Reset restores the gifts and clears their toys, scraps, and sparks. Hitting a gift preserves the existing tree-hit and reload rules for the launched ornament.

To reproduce a direct gift hit at a 1000 × 800 browser viewport, grab the center of the loaded ornament and pull about 6 CSS pixels right and 30 down to roughly 13% Draw. Release to hit the leftmost gift. Reset and take the same shot again to draw another toy.

A gift burst still shows regular impact feedback. When a tree hit qualifies for the gold shower in the same frame, the shower starts at the tree hit.

## ZEC-360 more gifts under the tree

Nine wrapped gifts make a staggered arrangement across the front and sides of the tree. The four additions fill gaps in the row and extend both ends. The small teal box on the right moves forward so shots can reach it between the larger gifts. Short and tall boxes use gold ribbons over red, teal, blue, plum, and amber paper. The gaps between gifts keep the base of the trunk open for low shots. Every box can burst once per round and release one random toy. Reset restores all nine boxes and clears their toys and scraps.
