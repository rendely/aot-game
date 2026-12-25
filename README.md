# Updraft

A desktop, third-person ODM flight and combat game. The pilot, Titans, gear, buildings and sky are generated locally. Original sound effects and music are embedded in the game. **Flow** movement and **Kestrel Heights** are the defaults. Choose **Classic** and **Kestrel District** for the original grappling model and map. Both models have the same power jump.

## Play

Open **index.html** directly in a desktop browser with WebGL 2. Click **Start flight** to capture the mouse. The complete game is embedded in that file and runs offline.

### Graphics

Choose **Flight tuning → Graphics** before starting or from the pause menu. The choice is saved locally. Start with **Balanced** on an M1 Mac.

| Preset | 3D pixel limit | Shadow map width | Water reflections |
| --- | ---: | ---: | --- |
| Performance | 1.2 million | 2,048 | Sky only |
| Balanced (default) | 2.1 million | 3,072 | 384 px wide nearby |
| High | 3.6 million | 4,096 | 640 px wide nearby |

Balanced reduces 3D resolution in steps if frame times stay high during play. It restores detail after a longer stretch of smooth frames. Performance uses simpler shading on buildings and streets, fewer shadow samples and distance fog. Balanced and High add normal maps, roughness highlights and height fog. The HUD and physics use the same settings at every quality level.

With **Camera roll, speed zoom & trails** enabled, the pilot vents blue-white exhaust on a boost or dive and hotter gold jets during a locked **F** attack. On Balanced and High, heat bends the air behind the nozzles, the edges of the view blur toward the target and a pressure wave rolls out from the cut. Turn off **Jet heat shimmer & strike distortion** to keep the plumes and disable the lens effects. Performance skips those effects automatically.

Fly low along **Grand Avenue** to see the lamps and reflecting pools. In **Kestrel Heights**, press **2** and follow the bridges to Bastion’s reflecting pool. The water is decorative and you can still run, land and hook there. Press **3** to see the evening light across the roof tiles.

### Bellwater, the outer city

Follow **Grand Avenue** to the twin towers in the north wall. Stay low through the arch or grapple over the wall anywhere along its length. Both Kestrel maps open into Bellwater, which extends another 320 meters beyond the gate. You can turn back without resetting your flight, gas or patrols.

Press **4**, **5** or **6** to start a fresh run on the wall. Face straight ahead and hold both hooks for the first catch. **R** retries that launch and **1** returns you to Grand Avenue.

| Key | Route | Try this |
| --- | --- | --- |
| **4** | Bellwater Canal | Skim the center of the water under four stone bridges. Dive below 8 m before the third arch, then pull up between the two decks of the last crossing. |
| **5** | Foundry | Thread the first two chimneys. Release the left hook to pass the next stack on its right, then switch sides as the gaps alternate. Catch the underside of a gantry to stay low. |
| **6** | East Docks | Swing from the crane arms across the basin toward the striped lighthouse. Try a low return along the quays using the hanging cargo and the ships’ masts and spars. |

Look for refills on bridge decks, gantries, crane tips and at street level. Like the reflecting pools, the canal and dock basin support landing, running and ground hooks.

### The north gate evacuation

With **Titans on**, six escape routes feed into Grand Avenue in both districts. The crowd runs through the arch to the first canal bridge. The giant patrols start on the Kestrel side of the wall.

Giants wind up for a low sweep when a runner crosses in front of them. Nearby townspeople scatter, and a runner who gets clear can escape. Stay clear of the swinging arm. A giant already pursuing you at close range prioritizes you. Press **R** to restart the evacuation and the patrols together.

### Fighting Titans

Six giants in woven wraps patrol each district. Cinder wears red, the broad, bearded Slate wears blue, and Ivory, the fastest, wears green. They sprint to intercept you when they have a clear view within **80 meters**. Duck behind a building or bridge and change direction. They pursue your last visible position for another 2.6 seconds.

**Bastion guards the main square in Kestrel Heights.** Press **2** and follow the East Viaduct past both bridges to find this seventh, silver-haired Titan. At 75 meters, Bastion stands about three times as tall as the surrounding houses. It pursues you at 3 m/s and takes three times as long to turn as the street patrols.

Cut the four gold bands in any order using **F**. The first knee cut halves Bastion’s walking and turning speed. The second stops both. Each elbow cut stops that arm from reaching for you. Each band turns red when cut. When all four are red, get behind Bastion for the killing blow. Touching Bastion is still fatal until then.

Fly behind a Titan and aim the center ring near the gold mark just below its hairline. The strike targeting area is twice the visible ring's diameter. When the ring turns gold and shows **F STRIKE**, **tap F once**. Your hooks release and your jets drive you straight to the moving mark at 128 m/s. A killing slash carries you through the nape at 64 m/s. A band cut sends you clear of the limb for the next pass. You can let go of F immediately.

The ring works with Aim assist on or off, in both Flow and Classic. You need a visible gold mark and a clear path from the pilot. Gravity, incoming momentum and held movement keys have no effect during the rush. A wall or low bridge can interrupt it.

**Bullet time** slows the world during a locked strike, reaching 22% speed at contact and easing back to full speed through the follow-through. It works on both napes and Bastion’s joint bands. Free swings stay at normal speed. You can turn off **Bullet time on locked strikes** in Flight tuning.

**One clean slash to an exposed nape kills a Titan.** The spray follows the blade, then the wound as the Titan falls. Splatter on streets, walls and roofs fades over six seconds. The body stays there until you restart the route or reset the Titans. Fallen Titans cannot attack or take new hooks.

Off target, F still swings once without changing your flight path. Watch for **F SLASH** during a close pass. Your blade can reach the nape from about 2.6 meters away during the first 0.2 seconds of the swing. This cue anticipates your path, so a sharp turn can still lead to a miss. Both attacks cycle through three cuts. Allow 0.44 seconds between swings.

Watch for **BITE** near the face or **GRAB** down low and just above the head. The yellow line shows how long you have to get clear. Titans track you at first, then commit to the attack. Boost clear before the line fills.

**Touching any living Titan triggers an immediate, fatal grab.** There’s no warning on contact, even from behind or while the Titan is recovering. Release your hooks or land your cut before you hit. Another Titan can intercept you during a locked strike.

The camera follows the catch into a crush, a squeeze followed by a throw, or a bite. Blood sprays from the grip or jaws at impact, and the pilot goes limp. Press **R** at any point to skip the animation and restart.

Use the **Titans** button on the start or pause menu for free flight. Turning Titans back on starts a fresh set of patrols.

### Sound

**M** mutes all audio. **Flight tuning → Combat music** adjusts the score independently (default 70%, set to 0% for effects only). The game saves both settings. Audio starts when you launch.

- Wind rises with speed, the winch responds to cable tension and the jets sustain while you boost or dive. A double click means the tank is empty. Below 25% gas, listen for a high metallic shimmer from a nearby ground refill.
- Listen for footfalls, roars and the sharp inhale before a windup. Instant contact grabs have no windup. Walls muffle sounds and nearby buildings add reflections. A crowd cry marks an attack on fleeing residents. Falling giants kick up a crash of masonry when they land.
- The orchestra fades in during pursuit. Drums join when the threat gets close. Warnings and hits briefly lower the background, and defeating Bastion leaves a beat of quiet.

### Gas

Each route starts with a full tank. Set **Gas capacity** in Flight tuning from 25 to 300 units (default 100). Adjusting it mid-run keeps the same percentage. Each hook costs 1.5 units to launch and 2.5 per second of powered pull. Boost costs 1 unit to start and 8 per second. A dive uses 5 per second and a boost strike costs 5 up front. Swinging and bracing are free.

Run or fly through a teal canister under a floating diamond for a full refill. Look on streets and roof ridges in both districts. Canisters return after 30 seconds. At 25% the arrow points toward the nearest available street refill. At zero, the hooks retract and jets cut out. You can still run, jump and slash. With less than 5 units, F only slashes.

### Flying

From the starting roof, hold both mouse buttons to launch along the avenue. Release one hook to swing toward the other anchor. Release both to coast. Tap **Shift** to boost 60° above horizontal in the direction you face. Looking down, diving, swinging or releasing a hook never changes that angle. Your existing momentum still affects your path. In the air, only hooks and jets provide thrust. WASD works on solid ground.

Aim either sight at the street, a building or a living Titan. A hook on a Titan stays attached to the moving body part. Defeating a Titan releases its cables.

Each hook opens three claws on contact. With **Camera roll, speed zoom & trails** on, the cable uncoils on launch, pulls taut on contact and winds back toward the reel on release. Gold sparks mark the catch and a blue flash marks the release. For a closer look, lower **Grapple speed** to 150 m/s.

Press **H** during flight or uncheck **Flight tuning → Show reticles** to hide both hook sights, anchor diamonds, the strike ring, weak-point marks and attack prompts. The game remembers your choice. Aim assist and locked strikes still work. Fuel, speed and incoming grab or bite warnings stay visible. To hide only the diamonds, leave reticles on and uncheck **Show anchor markers**.

Tap **Shift** while grappling to switch each held hook to a swing. The cable stops reeling, goes slack as you move closer and catches you at full extension. Letting go of Shift cuts the jet but keeps the swing. Release and fire a hook again without Shift to restore its pull. Each hook works independently in both movement models.

Each cable can bend around **one edge**. Hook a rooftop from above, tap Shift, then drop past the lip while holding the hook. The cable slides along the edge as you move. The part lying on the roof uses up some of your swing length. Swing back into view of the anchor and the line straightens automatically. Release to reel the hook back around the edge.

**Aerial flips & spins** in Flight tuning shuffles forward flips, backflips, left and right spins, and two ordinary launches across six jumps or midair boosts. The camera and flight path stay steady. Uncheck it to skip tricks.

Tap **Space** on a street or roof for a short jump. At default gravity, a standing jump rises about 1.45 meters. Press **WASD** and Space together from rest to take a small step into the jump. Above 7 m/s of horizontal speed, the jump gets progressively stronger, reaching full power at 16 m/s. Falling straight down adds no power.

At speed, Space alone keeps your horizontal momentum and adds lift. Hold **WASD** at takeoff for a directional push with a lower arc. You can combine keys for diagonals. Tap up to 180 ms before contact or during the first 160 ms of a landing slide to carry your incoming speed. If you wait, the slide brakes to a stop.

**Hold Space while grappling** to jump on contact with a street, wall, roof or bridge. You can start holding it at any point in the approach. An underside contact pushes you down and away. Hooks on the surface you jump from release. A second hook on a different surface can stay attached.

Keep Space released and hold a grapple through touchdown on a street or roof to stop where you land. Release the last hook there to run, or tap **Space** to jump off. Release the grapple before landing for a normal slide.

A wall kick keeps your speed along the wall and redirects some of the impact into your jump. When facing the wall, tap **Space** to climb, hold **A** or **D** to jump along it, or hold **S** to kick backward. Hold a grapple at its endpoint to brace. Release to drop, or tap Space to kick off even with both buttons down. Release and press the detached hooks again to fire. You can also kick off an unhooked wall while sliding down it.

| Input | Action |
| --- | --- |
| Mouse | Look and aim |
| Left mouse or Q | Hold left hook |
| Right mouse or E | Hold right hook |
| WASD | Run on the ground or on rooftops |
| Space | Tap to jump or wall kick. Hold while grappling to jump on contact. Hold WASD to aim at takeoff. |
| Shift | Boost 60° above horizontal in both movement models |
| C or Ctrl | Use downward jet thrust and suspend automatic reeling |
| B | Switch between Flow and Classic in place |
| 1 | Grand Avenue in either district |
| 2 / 3 | East Viaduct and West Ridge in Kestrel Heights |
| 4 / 5 / 6 | Bellwater Canal, Foundry and East Docks in either district |
| R | Restart the current route |
| Esc | Pause, release the cursor, and open the menu |
| F | Boost and slash when the center ring turns gold. Otherwise slash in place. |
| H | Show or hide all reticles |
| M | Toggle sound |
| Alt + Enter (Option + Enter on Mac) | Toggle fullscreen |

By default, the sights aim 10° outward on each side and each grapple reaches 100 meters from the rig. White diamonds mark available anchors. An open diamond tracks each distant hook and turns gold on contact. It fades as you approach so you can see the claws. If the browser declines mouse capture, move the cursor toward a screen edge to turn and back to center to stop.

## Try the new movement

1. **Grand Avenue (1)** — Hold both buttons and look straight ahead. Opposing hooks balance their pull. With Auto-chain hooks enabled, Flow can transfer a hook up to 450 ms early at speed, depending on range and grapple speed. The other line carries you while the first retracts and fires again. Aim both at one wall to pull in and brace.
2. **East Viaduct (2)** — Stay low under the two bridges, then swing across the open square. Release the left hook to curve right. Tap C to drop under an arch. You can also land on the decks.
3. **West Ridge (3)** — Dive from the high roof, catch a tower and compare releasing near the bottom of the swing with holding into the climb. Tap Shift within 180 ms of release for a stronger burst at the same 60° angle in Flow.

The pivot starts turning you on contact. In Flow, a high hook can slow a fall even when you're already moving quickly toward the anchor. The steeper the cable, the stronger the recovery. Holding C or Ctrl suspends that help. Clean transfers, low passes, turns, dive recoveries and well-timed releases temporarily reduce drag and raise the speed limit. Hard impacts, bracing and landing clear the bonus. At speed the pilot can skim a corner or vault a nearby roof while rising.

For a repeatable comparison, choose a district, press **B** to change models and **R** to restart before taking the same line. The active model appears below the speedometer. Switching districts resets to the avenue. Restore defaults also selects Flow and Kestrel Heights.

## Tuning

Choose **Flight tuning** before starting or while paused. Settings persist locally when the browser permits storage.

**Titan 180° turn time** defaults to 4.0 seconds. Pick a value from 0.5 to 8.0 seconds in 0.1-second steps. A higher value gives you more time to line up a cut from behind.

For a fast catch, try **Flow**, **High → low**, and **1.00× Hook pull** on West Ridge. Press **3**, dive forward off the roof, release **C**, then hook a high point on a tower. Repeat with **Constant** and **Low → high** at the same pull strength.

| Grapple acceleration | Reel response | Best for |
| --- | --- | --- |
| Constant | Holds the selected pull from contact onward | Predictable pulls and sustained climbs. Default for both models. |
| High → low | Starts at 175% of the selected pull and eases to 75% over 0.5 seconds | Catching a fall or chaining short taps |
| Low → high | Ramps from zero to the selected pull in 0.2 seconds | A softer entry into a swing. |

Each hook starts its own curve when it connects, including after an automatic transfer. Curves scale reel speed and motor force. Actual acceleration also depends on cable angle, tension, speed and gravity. Flow and Classic remember their curves separately and share the Hook pull slider.

- **Aim assist** prioritizes a visible, reachable gold mark in the middle 20% of the screen's width and height. With anchor markers enabled, two short bars appear above and below the selected mark. Both hooks can converge on it. If several qualify, the mark closest to screen center wins. Otherwise each hook uses its own sight and searches nearby on the same side if it misses. Turn assist off to use only the exact point under each sight.
- **Auto-chain hooks** fires the next hook while you hold the button after an automatic release. With it off, let go and press again. Both settings use the same release angle. With auto-chain on, Flow can also transfer one of two powered hooks early. Cables still release when they need a second bend or exceed their range.
- **Hook pull** ranges from 0× to 4× in 0.01× steps. At 0×, jump or boost to get moving. A side hook will still turn your momentum without pulling you in. High values can pull you into a wall quickly, so try small increases first.
- **Grapple speed** controls both launch and return, from 80 to 1,000 m/s in 10 m/s steps. At the default 350 m/s, a 70 m shot takes 0.20 s each way if you stand still. Try 150 m/s for a more visible delay. The hook pulls only after contact. Release at any time to stop pulling and bring the hook back from its current position. Press and hold again during return to fire as soon as it reaches the rig. The two hooks operate independently.
- **Max grapple range** sets how far either hook can reach, from 20 to 300 m in 5 m steps. It applies to direct shots, aim assist and automatic transfers. Attached cables can stretch another 6 m before releasing.
- **Grapple V angle** sets the total angle between the two sights from 4° to 80° in 1° steps. The default is 20° (10° per side). Aim assist searches around each sight and can catch nearby surfaces. Turn it off to compare exact aim angles. Changing the angle leaves existing anchors in place.
- **Grapple release angle** ranges from 0° to 180° in 1° steps. Each hook lets go when the line from your rig to its anchor turns more than **90°** from its launch direction by default. Camera turns and rope bends leave that reference unchanged. Try 75° to coast sooner or 120° for a longer swing. At 180° angle release is off. A wall brace or the last few meters of a landing on a hooked roof or street still hold for a jump.
- **Boost thrust** ranges from 0.40× to 9.00× in 0.05× steps. It affects both boost and downward jets. The speed limit stays the same. Restore defaults sets grapple range to 100 m, hook pull to 1.65×, boost to 1.85×, gravity to 1.60× and sensitivity to 1.80×. Aim assist is on and auto-chain is off by default.
- **Jump bias** sets the ratio of horizontal push to upward lift when you hold WASD. The default is 70% direction and 30% up. Move left for height or right for a flatter, faster launch, from 0% to 90% direction. Try 50% to cross a wide gap between level roofs. The new push adds to your existing motion, so jumping against your travel slows you down. Wall kicks always push clear of the wall.
- **Wall rebound** controls how much of your speed into the wall comes back outward. At the default 15%, a head-on approach at 40 m/s gives you 6 m/s outward and about 41 m/s upward with Space alone. At 0% you get just enough push to clear the wall. At 100% you get the original full bounce. Flow and Classic share this setting.
- **Camera roll, speed zoom & trails** also controls Flow's look-ahead, swing framing and boost camera lag. Turn it off to disable the over-the-shoulder strike camera, impact sparks and brief pause on contact.

## Development

Run `npm ci` with Node.js 20 or newer. Use `npm run build` to regenerate the offline HTML after editing the source. Optionally, `npm start` builds and hosts it at [localhost](http://127.0.0.1:4173).

Run `node --test` for the combat, movement, camera, collision and graphics tests. The avenue replay holds both hooks for five seconds over 21 initial pitch angles on each map in each model, with physics at 120 Hz and camera updates at 60 Hz. The source archive contains the current working files and `Updraft-history.bundle` for earlier commits. Run `git clone Updraft-history.bundle Updraft` from the extracted folder to inspect the committed history in a fresh checkout. Commit `5ca058f` is the checkpoint before Flow.

- `src/flight.js` handles cable selection, reeling, steering, gravity, ground movement and wall contact. The main loop steps physics at 120 Hz.
- `src/combat.js` handles patrols, sight, timed attacks, sword contact and defeat. `src/stage.js` advances the world and capture clocks. `src/capture.js` directs the two character rigs and camera after a fatal hit. `src/anatomy.js` generates the meshes and texture maps. `src/titans.js` animates the four Titan designs. `src/evacuation.js` routes and renders the crowd and resolves sweeps. `src/blood.js` places hit effects on their moving bodies. Sword poses and trails live in `src/pilot.js`.
- `src/rope.js` finds a sliding bend on the collision geometry and verifies both segments have a clear path.
- `src/jump.js` handles jump timing, momentum carry and wall kicks.
- `src/flow.js` handles predictive transfers, assisted aim scoring, tension balancing, swing and jet response, corner clearance and momentum rewards.
- `src/world.js` holds the spatial grid, roof geometry and ray intersections. The collision shapes cover buildings, towers and walls. Small details such as trees, chimney pots, flags and roof trim are decorative.
- `src/city.js` builds the inner city and perimeter. `src/bellwater.js` builds the outer city, its launch points and refill sites. `surfaces.js`, `sky.js` and `pilot.js` construct the rest of the scene. Shared procedural maps contain normal, roughness and ambient occlusion detail. `src/relief.js` also bakes pavement occlusion from each district’s footprints.
- `src/lighting.js` handles adaptive resolution, Fresnel highlights, analytic height fog, wrapped skin lighting and local glow. The latter two approximate subsurface scattering and bloom. The renderer uses ACES filmic tone mapping and caches filtered directional shadows. Moving characters use soft contact shadows.
- `src/water.js` renders nearby facades, roofs, sky and Titans into one shared planar reflection. Distant pools use the sky. Ripples distort the reflection and animate the tiled caustics on all presets.
- `src/exhaust.js` and `src/lens.js` sample the rendered scene on the GPU during boosts and strikes. The heat pass copies only the region around the jets. The strike pass runs before the HUD. Both share a noise texture with the vapor and mist in `src/particles.js`.
- `src/impact.js` draws the spray and sparks along curved paths. `src/splatters.js` uses the same collision surfaces as the grapples and recycles a pool of 96 marks.
- `src/grapples.js` draws the folding hooks and cables along the physics path. `src/impact.js` pools the flashes and sparks for catches and releases.
- `src/view.js` handles the camera, sights and impact effects. `src/audio.js` manages Web Audio and procedural layers. `src/audio/` contains the mixer, acoustics and original Sound recordings edited into two MP3 banks. `effects.mp3` holds mono clips indexed by `cues.js`, including a 16-second drum loop. `pursuit.mp3` holds the 48-second stereo orchestral loop. Both run at 120 BPM. Keep the sync pulse at 40 ms outside the playable regions when editing. The build embeds both banks for offline use.
- `src/main.js` handles input, timing and the menu. The HTML and CSS source are in `src/shell.html` and `src/game.css`.

Three.js is distributed under the MIT license included in the generated HTML.
