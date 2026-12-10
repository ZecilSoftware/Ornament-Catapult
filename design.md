# Ornament Catapult design

## Repository baseline

Before ZEC-336, the default branch tracked only `LICENSE`. There was no browser entry point, gameplay code, or build tooling.

## ZEC-336 scaffold

The page opens with a small winter scene and a loaded ornament. **Test launch** fires a preset shot so the squad can verify flight and a tree collision. The round status reads Ready, In flight, Tree hit, or Missed. **Reset** restores the loaded shot immediately, including mid-flight.

Both actions use native buttons and work with mouse, touch, or keyboard. A polite status region announces round changes. The viewport resizes with the page, and a visible message explains if WebGL 2 is unavailable.

Acceptance for this scaffold is a clean local startup, a visible Three.js scene, a test shot that moves under cannon-es gravity and registers a tree hit, a repeatable reset, and a successful production build.

## Playfield layout

The playfield fills the space above the controls, and the game title sits centered below them at the same text size as the round status. The status and buttons stay in normal page flow so they can wrap on narrow screens. In short touch windows, swipe anywhere outside the loaded ornament’s grab region to scroll the page and reach Reset. A touch that starts on the ornament aims the shot.

## Playable slice

1. Grab the loaded ornament with a mouse or touch gesture. Pull down to aim high or up to aim low. Pull diagonally to steer toward the opposite side. Pull farther for more power. The ornament and bands follow the pull. Release to fire. Cancellation returns to Ready, and releasing outside the canvas completes an active pull.
2. Hit the tree anywhere. Upper, lower, and side hits should move branches or decorations. A reproducible shot should knock a decoration loose and cause a secondary collision.
3. Show impact particles, brief camera feedback, and a chaos score. Reset restores the scene and score for another try.

Keep a preset launch available to keyboard players through the same launch path as drag input. Keep reset keyboard accessible, communicate state in text, and respect reduced-motion preferences when adding camera effects.

ZEC-337 owns the festive scene, ZEC-338 tree and decoration reactions, ZEC-339 drag input, ZEC-340 scoring and round UI, and ZEC-341 impact effects. The playable slice is ready for demo verification when a player can fire on mouse or touch, cause a visible chain reaction, read the result, and start fresh without reloading.

## ZEC-339 drag controls

Mouse and touch use the same grab region around the loaded ornament. The loaded ornament moves toward the foreground and follows the angle of the pull on screen, with both bands attached. The ornament can move up to 1.7 world units from its ready position. The Draw readout shows how much of that range you are using. Short playfields require less finger travel to reach 100%.

To compare shot heights on desktop and phone, grab the center of the loaded ornament, pull straight down to about 93% Draw, then release for an upper-tree hit. Reset and pull straight up to the same Draw percentage for a lower-tree hit. The same draw length gives both shots the same launch speed. Test launch fires its preset shot.

Release anywhere on or off the playfield to fire the loaded ornament from its pulled position. The bands snap back immediately. A tap or short pull leaves the ornament loaded. Losing focus or resizing the playfield during a pull cancels it and restores the ready pose, as does a browser-cancelled gesture.

## ZEC-346 launcher ornaments

The launcher loads one of 20 equally likely ornaments when the playfield starts and whenever the player resets. The original round bauble, faceted globe, diamond, wreath, cube, and drop are joined by a star, snowflake, candy cane, bell, gift, snowman, Christmas tree, gingerbread cookie, peppermint, striped bauble, pinecone, mitten, Santa hat, and heart. Silhouettes and details such as the candy stripes, gift ribbons, and pinecone scales help distinguish them. Consecutive rounds can draw the same ornament. Each design uses the same shot physics so a familiar pull behaves consistently.

Grab the loaded ornament and pull it back. The ornament moves toward the foreground and the bands stretch with it. Release to send that same ornament down the lane from the pulled position. A tap or cancelled drag returns it to the launcher. Reset during aiming or flight cancels the current shot and loads another random ornament. The preset launch button also fires the currently loaded ornament.

## ZEC-337 festive clearing

The playfield is a toy-scale snow clearing framed at a three-quarter angle. The scalloped fir, gold star, glossy baubles, warm string lights, wrapped presents, and loaded slingshot stay in view together. The launch lane leaves 15.6 world units from the loaded ornament to the tree center, giving the shot a clear stretch of snow to cross. The fir is 50% larger than in the first scene pass so it still dominates the clearing from farther downrange. In landscape, the tree sits farther into the left half and the catapult stays near the right edge with a clear margin. A higher camera looks farther along the lane, so the loaded ornament reads as foreground and the tree sits beyond a clear stretch of snow. Layered snowy evergreens and snowbanks fill the backdrop behind the catapult in the same cool winter palette, leaving an open stretch of snow along the launch lane. Portrait framing stays centered across both subjects. Taller screens open up the view vertically so the tree and launcher stay visible. The entire tree is presented as the target, with no marked zones.

Snow drifts through the scene during play and stays still when reduced motion is enabled. The Test launch and Reset buttons remain available for checking the scene with mouse, touch, or keyboard alongside drag aiming.

## ZEC-349 tree attachments

On the first tree contact, the launched ornament sticks where it hits. A branch hit makes that tier wobble with its lights, decorations, and the new ornament. A trunk hit makes the tree sway from its base. The ornament stays on the tree when the motion settles. Ground contact before a tree hit still allows the ornament to bounce.

Reset clears the attached shot and tree motion and loads an ornament at the slingshot for the next round.
