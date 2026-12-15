# Ornament Catapult design

The North Pole Atlas has 30 timed challenges with Bronze-or-better unlocks. Santa's deliveries, Frosty's hat rescues, reindeer bell recovery, and the Ice and Super Baubles develop from first encounters into multi-stage goals. [Campaign level plan](levels.md)

## Repository baseline

Before ZEC-336, the default branch tracked only `LICENSE`. There was no browser entry point, gameplay code, or build tooling.

## ZEC-354 title screen

The page opens on **Ornament Catapult** with illustrated cover art featuring the decorated fir, presents, and a loaded slingshot. Two layers of snow drift across the art on arrival and settle into a still composition. Reduced motion displays still art from the start. The title and **Play** button stay readable in desktop, portrait, and compact layouts.

Click, tap, or use the keyboard to activate **Play** and open the save-file screen. Choosing a file opens the North Pole Atlas. Starting a challenge or Free Play focuses the playfield and makes the Ready instructions available to screen readers. If WebGL 2 is unavailable, the startup message offers a return to the files. Reload the page to see the title again.

## ZEC-378 save files

The selector uses three numbered, beveled ivory rows over the winter artwork, with evergreen framing, red ornament medallions, and a gold focus outline. Each occupied row shows its player name and **Best**, the higher of its Free Play high score and its highest saved campaign level score. Gold, silver, and bronze medal icons each show a count. Every cleared level contributes once, to its highest earned tier. A file with no campaign progress shows zero for all three tiers. Screen readers announce the score and the tier names with their counts. Tab reaches file and erase actions. Up and Down move between the three file buttons.

Choose **New game** to enter a player name of up to 18 characters. Start opens that file’s world map with a new Free Play score of `000000`. Choose Free Play from a named file’s map to resume the clearing, current score, and loaded ornament, even if you left before the first shot. Fallen decorations stay loose, stuck shots stay attached, and opened presents stay open with their toys in the clearing. Delivered props, loose bells, and stranded snowmen also carry over. Earned points, penalties, and scoring history save automatically, so reopening cannot earn the first-tree award again. A shot still flying ends when the file closes. Sparkles, flying score labels, and visitors' current animations restart. An airborne gift toy resumes at its landing spot, and a stranded snowman resumes waiting for help. Leaving during an active rescue sends a new helper after 4.5 seconds. A frozen snowman still loses the freeze bonus once thawed. **Reset** restores the clearing and starts the file's current score at zero while keeping its best score. **Exit to main menu** in the Game menu saves the current round and returns to the selector, with focus on the file you just left. Choose another file, resume the same one, or use **Back** to return to the title.

**Erase** asks for confirmation before clearing that file's name, scores, and round. The slot can then be reused. Files belong to the browser and installation path. When a cookie write fails, the selector warns that affected changes last only for the current page session.

## ZEC-336 scaffold

The original scaffold opened with a small winter scene and a loaded ornament. Its **Test launch** button fired a preset shot so the squad could verify flight and a tree collision. The round status reads Ready, In flight, Tree hit, or Missed. **Reset** restores the loaded shot immediately, including mid-flight.

Both scaffold actions used native buttons and worked with mouse, touch, or keyboard. A polite status region announces round changes. The viewport resizes with the page, and a visible message explains if WebGL 2 is unavailable.

Acceptance for this scaffold is a clean local startup, a visible Three.js scene, a test shot that moves under cannon-es gravity and registers a tree hit, a repeatable reset, and a successful production build.

## Playfield layout

The playfield fills the page inside its border. The upper-right arcade readout stacks a cream **SCORE** label over softly glowing gold digits directly on the scene. Both use pixel type edged with dark shadows for contrast against the sky and snow. The current round starts at `000000` and uses at least six digits throughout play, so a score of 35,000 reads `035000`. The upper-left hamburger button opens the **Game menu** with **FX**, **Sound**, **Music**, and the exit for the current mode. **Reset** appears only in Free Play. In short, narrow windows such as 320 × 200, the score uses a compact layout. The menu actions sit in one row at 280 × 200, with room for the exit label to wrap. The open menu leaves the ornament grab area clear.

While charging, a fixed HUD readout below the menu trigger shows the Draw percentage, a fill bar, and the cancel gesture. In narrow portrait views such as 320 × 640 it sits below the score. In short views such as 320 × 200, a narrower panel leaves space around the level shot’s contact marker. The Ready announcement tells screen reader users to hold the ornament to charge, drag to aim, and release to fire. A WebGL startup failure displays a visible message. The game title appears in the browser tab.

## ZEC-371 app installation

A decorated green fir with a gold star identifies Ornament Catapult in the browser tab and on the home screen. After **Play**, the **Game menu** shows **Install app** when the browser offers an install prompt. Selecting it closes the menu, returns keyboard focus to its trigger, and hands off to the browser's confirmation dialog. The action disappears when the prompt is used or installation is detected. On iPhone and iPad, the menu instead points to **Share → Add to Home Screen**. Installed windows hide both entries. On short, narrow playfields the install entry sits beside the hamburger so the gameplay actions fit on one row above the grab area.

The installed app opens at the same title screen in a standalone window. After the game has loaded online and finished preparing its assets, it can open and play offline.

## Playable slice

1. Hold the loaded ornament with a mouse or finger to charge. Drag left or right to steer, and drag up or down to raise or lower the shot. Release to fire at the displayed charge. The shot starts level down the lane when the pointer stays still, and releasing outside the canvas still fires a charged shot. Escape or a second touch cancels the aim.
2. Hit the tree anywhere. Upper, lower, and side hits should move branches or decorations. A reproducible shot should knock a decoration loose and cause a secondary collision.
3. Show impact particles, brief camera feedback, and a chaos score. Reset restores the scene and score for another try.

Keep the menu actions keyboard accessible, communicate state in text, and respect reduced-motion preferences when adding camera effects.

ZEC-337 owns the festive scene, ZEC-338 tree and decoration reactions, ZEC-339 drag input, ZEC-340 scoring and round UI, and ZEC-341 impact effects. The playable slice is ready for demo verification when a player can fire on mouse or touch, cause a visible chain reaction, read the result, and start fresh without reloading.

## ZEC-339 drag controls

Mouse and touch use the same grab region around the loaded ornament. Each grab starts level down the center of the lane. Horizontal drag turns the shot left or right. Vertical drag controls pitch above or below level. The time held sets power. While charging, the ornament and both bands stretch up to 5.1 world units straight back along the lane at launcher height.

The charge rises from 0% to 100% in one second, falls back to 0% in the next second, and repeats while held. The meter and band stretch follow the sweep in both directions. To hit the lower tree at full power, hold the ornament still and release at the top of a sweep. Release on either leg for a gentler shot, or steer during the cycle to aim higher or wide.

Release on or off the playfield to fire from the charged position. A tap shorter than 120 ms or a release at exactly zero charge leaves the ornament loaded. Press Escape or put down a second finger to cancel even at full charge. Losing focus, resizing the playfield during a hold, or a browser-cancelled gesture also restores the loaded pose.

## ZEC-346 launcher ornaments

The launcher draws from 20 equally likely ornaments. The original round bauble, faceted globe, diamond, wreath, cube, and drop are joined by a star, snowflake, candy cane, bell, gift, snowman, Christmas tree, gingerbread cookie, peppermint, striped bauble, pinecone, mitten, Santa hat, and heart. Silhouettes and details such as the candy stripes, gift ribbons, and pinecone scales help distinguish them. Consecutive loads can draw the same ornament. All 20 designs in this default pool use the same shot physics so a familiar pull behaves consistently.

Hold the loaded ornament, steer with a drag and release to fire that same ornament from its drawn position. A short tap or cancelled hold restores the loaded pose. Reset during aiming or flight cancels the shot and loads a standard ornament.

Mouse and touch launch speed increases linearly with draw. Half draw is 45 world units per second and full draw is 90. The automated preset shot fires at 60 world units per second, equivalent to two-thirds draw.

## Special baubles

Each automatic reload has a 10% chance to draw a gold **Super Bauble**, a 10% chance to draw a blue **Ice Bauble**, and an 80% chance to draw a standard ornament. Play and Reset always load a standard ornament. The Super Bauble uses the same aim and launch speed and gives the tree a stronger jolt. The Ice Bauble freezes Frosty on contact.

Both special baubles use the same callout. **Super Bauble!** shows **Heavier hit** under a gold glow. **Ice Bauble!** shows **Frozen Hit** with pale blue frost marks. The border and marks glow once for 250 ms, and the message stays visible until the bauble fires or Reset clears it. The round status announces the result of the shot that just hit, then names the newly loaded special bauble. On narrow screens the callout sits near the bottom, clear of the menu, score, and Draw readout. At 280 × 200, the score remains on one line and flying awards stay clear of both the callout and the charge controls. A brief gold snap marks a Super Bauble launch and a tight gold burst marks its contact. Reduced motion keeps the static callout and ordinary contact feedback.

## Laser sight

A small gold marker shows the selected heading from the moment the player holds the ornament. Once the charge can fire, the pink laser sight traces the expected arc. A light pink dot with a dark rim marks its endpoint over the arc and foliage. The arc and endpoint follow the bands and launch speed as power rises and falls. At zero charge, only the heading marker remains. Dragging steers both guides. The preview uses the same launch position and velocity as release and ends at the first predicted contact or after two seconds. It clears on release, cancellation, or Reset. The pink arc dims with reduced motion and stays readable on narrow touch screens.

## ZEC-352 automatic reload

The slingshot reloads on startup, on Reset, and as soon as the current shot first hits the tree or the snow. Automatic reloads can draw a Super Bauble or an Ice Bauble. Play and Reset draw from the standard pool. The launcher accepts another shot immediately. Shots that escape the playfield or time out also reload. The shot result stays in the status until the next launch.

The tree and decorations keep their state between shots, so the next ornament can strike during an ongoing reaction. Ornaments that stick to the Christmas tree stay there until a later shot knocks them loose or the player resets. A shot that touches the snow can keep bouncing and can still stick if it reaches the tree. A bouncing shot clears after four seconds from launch or when it leaves the playfield. Ornaments still in flight pass through each other. Reset clears the previous shots and restores the tree and decorations.

## ZEC-337 festive clearing

The playfield is a toy-scale snow clearing framed at a three-quarter angle. The scalloped fir, gold star, glossy baubles, warm string lights, wrapped presents, and loaded slingshot stay in view together. The fir is 50% larger than in the first scene pass so it still dominates the clearing from farther downrange. Snowy evergreens and snowbanks leave an open stretch of snow along the launch lane. The entire tree is the target.

The slingshot is twice as tall, with a raised fork and a loaded ornament 2.8 world units above the snow. The camera leaves room for the longer pull so the launcher and tree stay visible on desktop and touch screens.

Snow drifts through the scene during play and stays still when reduced motion is enabled. Flake sizes vary randomly from the original size up to four times that size. Translucent flakes let the foliage and decorations show through as the snow passes in front of them.

The clearing keeps its deep evergreen foliage, red baubles, and saturated gift wrap on phones in portrait and landscape. Mist fades into the distance behind the main tree. The **FX** switch adds a small halo around the bulbs and bright sparks while keeping the same depth of mist.

## ZEC-349 tree attachments

A direct hit on the main tree sticks where it hits. A branch hit makes that tier, its lights, and the new ornament wobble. The fixed trunk transfers a jolt to the lowest tier when struck. The ornament stays on the tree when the motion settles. A later direct hit knocks it loose and the new shot sticks in its place. The loose ornament carries the impact into the clearing and can bounce off the snow or strike other props. Ground contact before a tree hit still allows the ornament to bounce.

Reset clears all attached shots and tree motion and loads an ornament at the slingshot for the next round.

## ZEC-338 decoration chain reaction

The tree, baubles, and presents hold their ready poses until the shot first hits the tree, including a direct hit on a hanging bauble. Each bauble hangs vertically from a short branch tip beyond the foliage so its full shape is visible at rest. A missed shot leaves the decorations in place. After contact, the tiers can rock independently, and their baubles can swing through the foliage before settling below their hangers. A hard jolt or a direct hit can snap a hanger. A falling bauble can bounce off the snow, strike another decoration, or tip a present. The shot sticks to the struck tier, including when it first hits a bauble on that tier or grazes the star on the upper tier. The rest of the scene keeps moving after the status changes to Tree hit.

In the automated preset replay, the shot sticks to the upper tier about 0.27 seconds after launch and knocks five baubles loose. The five baubles hit the snow over the next few seconds. A shot into the middle tier can still knock a bauble into a present.

## ZEC-340 chaos score and reset

The first tree hit earns 10,000 points. Each ornament knocked loose, including one from an earlier shot, earns 5,000, and each distinct pair of objects in a meaningful secondary collision earns 1,000. The default preset earns 35,000 when it hits the upper tier and knocks five baubles loose. In a fresh round it settles at 45,000 after the baubles hit the snow and qualify for a combo. Resting contacts and repeated collisions between the same pair earn no additional points. Points and contact history carry over as the slingshot reloads. The reaction can keep earning points while the next shot is in flight.

A combo earns another 5,000 when three events from the same tree reaction happen within three seconds of game time. A shot starts its reaction when it first hits the main tree. Its moving props can keep contributing after another shot launches. An ornament breaks loose, a distinct pair makes a scoring secondary contact, and a loose ornament, gift, or landed toy travels at least 0.65 world units sideways from a player-caused impulse. Each prop can satisfy the travel requirement once per round. Travel before a tree reaction leaves that credit available. The events that earn a combo are spent, so all three must happen again for another bonus. Santa’s scripted activity earns zero credit toward it.

**Combo +5,000** appears near the event that completed the combo and is announced to screen readers. Each award puts a gold number near the contact, release, or travel point. The overlay separates crowded numbers vertically as they appear and fly toward the area below the score digits. Numbers disappear as they add their value to the total. Award flights use game time, and awards from the same simulation tick have slightly staggered arrivals. With reduced motion enabled, the spaced numbers stay near their contacts until the same delay has elapsed. Reset removes any numbers still in transit and clears the score.

In Free Play, use **Reset** at any time, including while charging, in flight, or after the reaction settles. It cancels the draw readout and any active shot, restores the tree, hanging baubles and presents, and sets the score to zero. The launcher loads a standard ornament. Open the Game menu with a click, tap, Enter, or Space. Tab reaches Reset in Free Play, then the available FX, Sound, and Music controls and the exit for the current mode. Escape closes the menu and returns focus to its trigger when focus was inside. Reset also closes the menu and returns focus to its trigger when activated from a focused button. FX stays available for repeated toggling while the menu is open. Clicking or beginning a drag outside dismisses the menu while play continues.

## ZEC-341 impact feedback

At first contact, a bright shower of green, red, blue, gold, and silver sparkles spreads from the struck spot. Each burst mixes full-size sparkles with smaller ones down to a quarter of that size. The burst spreads 40% farther sideways than before. When a bauble hits the snow, its burst fans out above the landing spot and stays visible in front of nearby decorations, including on portrait touch screens. Impacts at or above 10 world units per second briefly shake the view. The preset hits hard enough to trigger the shake. The shake settles within a quarter second and the sparkles fade in about half a second or less.

With reduced motion enabled, the sparks still mark the collisions and the camera stays steady. **Reset** clears active sparks and camera shake immediately.

## Enhanced effects

A small, warm halo follows the tree bulbs and brightest impact sparkles. The snow, slingshot edges, and pink aim guide stay clear. A tree hit that knocks at least three ornaments loose within 350 ms sends up a short gold shower from the impact point. Its sparkles briefly grow as the shower spreads and fades. The automated preset shot demonstrates the effect in a fresh round. With reduced motion enabled, the soft halo remains and the gold shower is skipped.

During a chain reaction, fresh detachments and scoring collisions build a slightly brighter halo around the affected impact sparks. The boost fades between reactions, and the tree bulbs keep their steady glow. Gifts that burst open get a small warm pulse at the contact so the wrapping and toy reveal have their own cue. Both accents stay local, leaving the sight and flying score readable when the player aims again immediately.

With FX on, flakes close to the camera are less opaque and a little smaller. Nearby sparks soften more gently, while snow-contact bursts stay readable in front of the props. Wide desktop playfields with a mouse or trackpad also get faint contact shading where gifts, toys, and tree tiers meet nearby surfaces. Phones and other touch layouts start without this extra shading. Painted shadows and ambient snow stay visible at every graphics setting.

On first play the game measures visible frame rate. If it stays below 45 FPS, the game drops the extra contact shading where present, caps rendering resolution at one pixel per CSS pixel, then drops bloom and other enhanced effects. It can lower render resolution one more step on slower devices. Aiming, physics, scoring, and basic impact feedback stay available throughout.

The graphics setting carries across save files and browser reloads. **FX** manually turns enhanced effects on or off for the current page session. **Tune performance** in the Game menu restores automatic tuning and tries the highest available quality again during the current round. **Reset** keeps the current graphics settings. Reduced motion suppresses the combo glow and gift pulse. Turning FX off or using **Reset** clears active accents and any pending gold shower.

Reduced motion and FX off also remove the extra softening and contact shading. On Reset, the ambient effects render the restored scene and the previous round's sparks disappear.

## ZEC-344 gameplay sound

A charged release plays a short slingshot snap. A tree hit produces a deeper thump, and a gift burst pops. The snap and direct-hit cues have a stronger attack so they carry over the music. Snow landings and loose decoration contacts add a quieter bounce or chime. Brief cooldowns keep rapid contacts from crowding the mix. Cancelled holds and short taps stay silent.

The game starts quietly and enables audio on the first mouse, touch, or keyboard interaction. The **Sound** toggle in the **Game menu** mutes the cues immediately. **Reset** cuts off any cues from the old round and keeps the current Sound setting. Sound is independent of FX. Aiming, launch, scoring, and replay work with sound muted or unavailable.

## Background music

Mickeyscat’s Jazz Christmas Theme starts on the title screen after a browser-recognized gesture and continues through the menus and Free Play. Each time a campaign level opens from the Atlas, the game draws uniformly from the other recordings, excluding the previous level’s pick when more than one track is available. Retry Level keeps playing the same recording. Returning to the menus brings back the title theme. Tracks loop during play, and switching recordings uses a short crossfade. If a recording fails to load, the original synthesized bell melody plays in its place.

**Music** beside **Play** and in the **Game menu** controls the soundtrack. It starts enabled and carries its setting through Play and Reset. Music plays at 40% on the title screen, save-file selector, and Atlas. It plays at 25% during Free Play and campaign levels. Louder campaign recordings are level-matched before mixing so they leave room for the gameplay cues. Turning Music back on starts the loop from the beginning. Gameplay effects play at 100% of their individual cue levels when **Sound** is enabled. The **Sound** toggle in the Game menu controls them independently.

Music pauses when the window loses focus or the tab is hidden. It resumes from the same point once the tab is visible and focused again, provided Music is still on.

Source recordings go in `public/audio/music/` as lowercase, hyphen-separated MP3 filenames. Export music with a clean loop boundary and record the source and license for each addition. Each recording and arrangement must be public domain or licensed for use and redistribution with the game.

## ZEC-359 gift bursts

A moving launcher shot that hits a wrapped gift hard enough makes the lid, wrapping, and ribbon fly apart in a shower of sparks. A loose bauble can tip or move a gift. Each gift can pop once per round and ejects one equally likely toy from a pool of 20, including a rubber duck, race car, teddy bear, robot, and dinosaur. Different gifts can contain the same toy.

The toy tumbles out in a direction based on the shot's approach and the face it hits, with a small random variation. It lands upright in the snow near the tree about a second later. If a landed toy is the first contact in the shot's path, the aim preview ends on it, and the shot can knock it around. Toys can also collide with loose decorations and other props, and stay in the clearing until **Reset**. Reset restores the gifts and clears their toys, scraps, and sparks. Hitting a gift preserves the existing tree-hit and reload rules for the launched ornament.

To reproduce a direct gift hit at a 1000 × 800 browser viewport, grab the center of the loaded ornament and steer about 30 CSS pixels left, and hold to roughly 25% Draw. Release to hit the original red gift. Reset and take the same shot again to draw another toy.

A gift burst still shows regular impact feedback. When a tree hit qualifies for the gold shower in the same frame, the shower starts at the tree hit.

## ZEC-360 more gifts under the tree

Eighteen wrapped gifts fill two staggered rows and spill around both sides of the tree. Short and tall boxes use gold ribbons over red, teal, blue, plum, and amber paper. Shots can reach the inner boxes through gaps or over the front row, and a low shot can still reach the trunk. Every box can burst once per round and release one random toy. Reset restores all 18 boxes and clears their toys and scraps.

## ZEC-365 miss penalty

When the launcher reloads after a snow landing, arena exit, or timeout, a shot costs 1,000 points if it reached no tree or present and earned no Santa hit. A gentle present contact counts even when the wrapping stays intact. Once the penalty is applied, bouncing or leaving the arena cannot charge it again. An ornament that reaches the tree on a later rebound can still stick and trigger the usual reaction.

The deduction applies immediately. The score can go below zero, so the first miss in a fresh round displays `−001000`. A red **Miss −1,000** notice appears below the score for 1.2 seconds and the round status announces the deduction. Reset clears the notice and restores zero.

In a short, narrow playfield, the notice sits beside the **SCORE** label above the open Game menu. During a rebound, flying awards keep clear of the notice and score digits until the notice clears.

## ZEC-367 Santa visits

Each freshly disturbed gift gives Santa a 20% chance to visit. A disturbance is a burst or a slide of about half a world unit from the gift’s place in the pile. A gift can count again after returning to its spot or being replaced. Santa can return in the same round. A fresh disturbance must happen at least 10 seconds after he leaves to trigger another visit.

Santa walks into the clearing, lifts and straightens up to three intact nearby gifts, and adds three wrapped presents. He then throws nine baubles in a single arc-shaped spread, three onto each tier. The new gifts burst and release toys, and the baubles can swing or be knocked loose just like the starting decorations. Santa pauses in front of the tree before walking out. The new decorations stay after he leaves. On return visits, he refills opened delivery slots and tosses fallen Santa baubles back onto the tree. Intact gifts and hanging baubles stay in play.

Santa’s gift placement and bauble hanging can set off visible chain reactions. His actions award zero points and add nothing to the combo glow, even if the player hits the tree before or during a scripted reaction. A player shot can still earn its usual points and combo during the visit, including from props Santa added.

A fired ornament that hits Santa scores 15,000 points once per shot, even before any tree hit. The hit gives normal impact feedback and the slingshot reloads with the status **Santa hit** if the shot is still the current one. Santa falls backwards, shakes his head, stands up, and picks up where he left off. Shots pass through him without scoring until he is upright again. **Reset** cancels any visit, recovery, or cooldown, clears its score and additions, and restores the original pile.

## ZEC-369 Santa visit sounds

A short sleigh-bell jingle plays when Santa appears. A synthesized three-syllable “ho-ho-ho” follows during his first entrance each round and every third entrance thereafter. Presents make soft, staggered thuds as Santa sets down straightened or newly delivered boxes. His bauble throw has a quick rising sound, followed by a glassy chime when the baubles reach the branches. On return visits, the delivery and bauble sounds play only when Santa has presents to add or baubles to rehang.

When an ornament knocks Santa down, he gives a quick “oof,” followed by a low thud and a softer tumble as he lands in the snow. Each knockdown plays one cue.

The **Sound** toggle and **Reset** cut off these cues immediately. Santa's visit works with the sound muted or unavailable.

## ZEC-366 side trees and ricochets

Every snowy evergreen around the clearing catches launched ornaments, including the front trees on either side and the grove farther back. Hits on snow-covered tips count. The aim sight ends at the first evergreen or stuck ornament in the shot's path. A direct side-tree hit sticks at the contact, reloads the slingshot, and earns 5,000 points, half the main tree's first-hit award.

A fast shot that skims the main trunk or foliage can glance off and keep flying. The main hit still shakes the tree and reloads the slingshot so the player can take another shot while the first ornament is airborne. If that same ornament sticks to a side tree, it earns 50,000 points for the side hit. A high-contrast **10x +50,000** callout appears at the contact and moves toward the score. With reduced motion the callout holds its position before the points post. The bonus is also announced to screen readers.

At a 1000 × 800 viewport, hold to 50% Draw and steer about 82 pixels right and 5 pixels up for a direct side-tree hit. For a ricochet, try about 41 pixels left and 11 pixels down at the same draw. At 1280 × 720, hold to 60% Draw and steer about 134 pixels left and 8 pixels down to hit the small evergreen at the left snowbank. The same draw with 91 pixels right and 1 pixel up hits an evergreen on the other side. Reset clears attached ornaments, the callout, and its pending award.

## ZEC-374 side-tree ornament knockoffs

A flying shot can knock an ornament off any side tree. The old ornament flies free and bounces in the snow. The new shot takes its place on the evergreen, reloads the slingshot, and earns the side-tree hit award plus 5,000 points for knocking an ornament loose. Reset clears both ornaments.

## ZEC-373 reindeer crossings

A toy reindeer crosses the clearing from a random side after 9–16 seconds of play. Once it leaves, a fresh random wait starts. Each crossing rolls independently for a walk or a gallop. The walk uses a slower four-beat stride and soft hoof crunches. The gallop uses longer strides and quicker clops. A red and cream bullseye on each flank marks the moving target.

Hit the reindeer with a launched ornament during the crossing to hear a cartoon pain yell and see it flinch before running off. The launcher reloads on contact and the reindeer hit carries no point award or miss penalty. If it reaches the far side untouched, it plants its hooves, laughs, and then runs out of view. A viewport rotation redirects the crossing from the reindeer's current position so the stop and laugh stay visible. The bullseye disappears when the crossing ends. Sound, Reset, and reduced motion apply to the crossing through the existing game controls and settings.

## ZEC-377 reindeer bell recovery

A hit knocks the reindeer's gold scarf bells into the snow, where they tumble and remain after it runs away. A later reindeer that passes within reach of a settled set turns toward it, dips its head, and carries the bells off screen in its mouth. Each crossing can recover one set. A reindeer hit while approaching a set leaves it behind for a later crossing and drops its own bells. Reset clears loose and carried bells. Bell drops and pickups carry no score awards.

## ZEC-375 Frosty crossings

Frosty walks across the launch lane from either side after a 13–21 second wait. His top hat sits brim-down against his head, with the crown above it. A body hit earns 10,000 points and makes him dance from side to side. A hit to his head or hat knocks the hat onto the snow for the same 10,000 points and leaves him standing still. The head counts so shots just below the brim can dislodge it.

About 4.5 seconds after a hat loss, a snowman in a scarf and his own top hat enters at a walk. He fetches the hat and puts it back on the owner's head. After his hat is restored, Frosty heads for the far edge at 1.5 times his normal walking speed. He remains hittable until he leaves. Knocking off his hat again strands him and puts him back in line for a rescue. Each knockoff earns another 10,000 points, and a repeat freeze earns a new 50,000-point bonus that is reversed on its own thaw. A rescued helper heads back out of the clearing.

Rescuers can dance, lose their hats, or freeze under the same rules as Frosty. If the current rescuer loses his hat, he drops any hat he was carrying. Another helper arrives after the same delay and works through the stranded snowmen in the order they lost their hats. Approaching and carrying rescuers remain hittable. Several snowmen can be stranded in the queue at once. A hatless snowman remains a target while waiting. A standard or Super Bauble hit makes him dance in place for 10,000 points. Ordinary hat rescues show a callout and leave the hit points in the score.

A randomly loaded **Ice Bauble** freezes a snowman and knocks off his hat on contact. Ice can freeze an already-hatless snowman while he waits. Each new freeze earns 50,000 points. More Ice hits on the same frozen snowman leave that bonus at 50,000. Returning that snowman's hat thaws him and deducts exactly his own freeze bonus.

Ice uses standard launch physics elsewhere in the clearing. Reset clears any rescue in progress, removes its score awards, and starts a fresh crossing timer.

## ZEC-380 Frosty’s clean crossing

When Frosty reaches the far side without a hit, he stops inside the playfield, turns toward the player, and does a 2.4-second dance to a short holiday bell melody. He then walks off screen. Shots pass through him from the start of the dance until he leaves.

A body hit still gives the brief hit reaction. Any hit during the crossing, including a hat loss or freeze followed by a rescue, makes Frosty head straight for the exit once he can move again. Reduced motion softens the dance, and the Game menu’s **Sound** toggle controls the bell cue independently of the background **Music** setting. **Reset** ends the dance and cuts off the cue.

## ZEC-379 world map and briefing

Choosing or naming a save file opens the **North Pole Atlas**. The original winter illustration spans the campaign. An ornament pin marks each discovered location, and a dotted trail extends to the next one after a Bronze, Silver, or Gold clear. Click or tap a pin to select it. Arrow keys move between pins, and **Files** or Escape returns to the slot picker.

Santa’s Book of Naughty & Nice shows a view of the selected location, its goals, the three inclusive medal times, and the file’s best successful score and fastest clear. Each time is paired with a ribbon medal. Unearned medals are gray, and earned medals show their bronze, silver, or gold finish and a checkmark. A higher medal fills the lower tiers too. The briefing announces each tier’s earned state to screen readers. **Play level** opens a fresh attempt in **Ready**. Grab the loaded ornament with a mouse or touch to start the clock, or start with an aim key on the focused playfield. Arrows steer, plus and minus change draw, and Enter fires. Pointer charge advances with the attempt clock, and release fires at the next simulation tick.

The atlas uses the goals and medal times in [the campaign plan](levels.md). Every revealed location is playable. Earning Bronze, Silver, or Gold in the Holiday Demolition Derby records the final campaign clear. **Free Play** opens the saved untimed clearing from the map. Campaign clears and Free Play checkpoints belong to the selected file and are erased together.

## Campaign difficulty

| Levels | What the challenges ask of the player |
| --- | --- |
| 1–5 | Switch from the main fir to a grove tree, open two marked gifts in order, and combine a 50,000-point score with two aimed shots. |
| 6–10 | Lead moving characters and aim repeat shots at grove trees. Use a Super Bauble to start a large reaction and earn a combo. |
| 11–15 | Time shots around a thaw, a toy landing, or a bell recovery. Then hit the named targets. |
| 16–20 | Interrupt an active rescue, keep two actors frozen at once, lead a faster crossing, and plan around Santa’s refill cooldown. |
| 21–25 | Bank shots, combine reactions with character goals, build permanent score after a thaw, and protect the upper tier. |
| 26–30 | Park two marked toys together, interrupt a bell retriever, and freeze Frosty during his escape. Level 29 asks for one bank into each grove, in either order, followed by two direct shots. The finale combines four opening goals and three aimed targets. |

Each level has an ordered sequence of direct shots. First Flurry and Rip the Ribbon begin with their first target active. In the other levels, settle the opening goals before launching at the next target. The HUD names each active target and a ring marks the active gift or grove fir. Shots fired before a target activates and snow bounces give no sequence credit. In Rip the Ribbon, only a direct shot launched during the current step can open a marked gift. A bounce or a shot left over from the previous step can bump the box and leaves it available for another shot. A fresh direct shot that opens the red gift before the plum gift ends the attempt.

Every attempt starts with Standard ammo. The briefing lists special reload sequences, and the HUD shows the loaded and next bauble when a level uses them. The marked bells must land in the outlined lane where a later reindeer can reach them. Parking goals require a direct shot on each marked toy after it lands and a half-second at rest. In Snow Parking, the toy’s circle can touch any part of the Christmas rug, including an edge or corner. In Aisle Cleanup, both toys must rest fully inside the wider Christmas rug at the same time. Try a low draw to keep the toys close.

In Bank Holiday, knock a hanging decoration or an earlier stuck shot loose so it hits the main fir or any grove fir. The launched shot can stick while the loose ornament completes the goal. Try a full-power shot straight down the center, then wait for the checklist to advance before aiming at the right grove fir and upper tier. In Two for the Show, bank launched shots off the main fir into any left grove fir and any right grove fir. Either bank can come first. Both goals must be checked before the direct shots at the marked right grove fir and upper tier unlock. The briefing gives a keyboard route for each side.

Every level allows unlimited launches. Keep shooting after the medal window closes to complete the goals. Pending motion, a parking dwell, or a thaw can still complete an opening goal. Retry restores the level setup and loads Standard ammo. **Keep the Star** fails on a qualifying upper-tier contact, including the star or a hanging bauble on that tier. Existing Atlas medals and unlocks remain on the save file.

## Campaign HUD and results

The campaign playfield shows a large countdown in the lower right and a checklist in the lower left. Opening goals, their tracked milestones, and each aimed target have individual read-only checkboxes. The goal labels say First, Second, Third, and so on to convey order. The status line for an ordered sequence shows whether the goal is current, locked, or complete. The Atlas briefing and results use the same goal labels. Independently available chains number their steps separately, and the first aimed shot says when it requires all the opening goals. Counts show partial progress within a step, such as one of two delivered gifts. Checks follow the live goal state, so a recovery chain that restarts clears its earlier checks. The results show the same checklist at the end of the attempt.

In Second Chance, missing the escape window and knocking off Frosty's hat on a later crossing makes the hat return current again. In the finale, calling Santa and opening his gifts, the two freezes and thaw, and dropping and recovering the bells each form their own sequence. They are available from the start and advance independently.

The checklist uses larger type and spacing, with a compact layout on short screens that keeps the Draw readout beside the Game menu. The timer shows **Ready**, the full Bronze time, and a short aim hint while players read the goals. Scheduled actors wait for the same first input as the clock. Canceling a grab keeps the clock running. To restart before the countdown reaches zero, choose **Abandon Level** from the Game menu, then **Retry Level** from the results. At zero, **Restart level** appears directly above the medal timer while the player can continue working on the goals. The button starts the same level fresh in Ready and returns keyboard focus to the playfield. A finish on the final Bronze tick still earns Bronze. Finishing later earns no medal and leaves the next location locked.

**Level goals** expands to show every checklist row and the live attempt details together. Roomier layouts place shorter checklists over the clearing. Checklists with five or more goals use two columns, with space for wrapping labels and live progress. These checklists sit below the playfield so the open Game menu stays clear of the full list. When the playfield is short, the menu actions spread across it so every button stays reachable. Smaller layouts also move shorter lists below the playfield when an overlay would crowd the controls. Starting or retrying a level shows the top of the playfield. If the window is too short for both the playfield and the complete panel, the page can still scroll as a whole.

On compact campaign screens the Game menu shows the shorter **Tune** label. Narrow screens place it beside the hamburger button so the menu stays clear of the ornament grab area. In short landscape and narrow portrait layouts, any install prompt or hint opens below the left edge of the action row.

The illustrated results page shows the medal or outcome, the score breakdown and total, each goal’s outcome, and the elapsed time alongside each medal cutoff. A medalled clear also shows each personal record it set. **Retry Level** sits at the left edge of every result and starts the attempt fresh. The button on the right returns to the Atlas. It reads **Continue** after a medalled clear and **Back to Map** after a late, failed, or abandoned attempt. **Abandon Level** in the Game menu closes the attempt with its partial checklist and score. Only medalled clears update the save file’s campaign records and unlocks.

After a Bronze, Silver, or Gold clear, returning to the Atlas selects and focuses the next campaign pin and opens its briefing, including after a replay. After clearing the finale or finishing an attempt without a medal, the Atlas selects the pin for the level just played.
