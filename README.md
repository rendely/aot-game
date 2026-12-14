# Updraft

A desktop, third-person ODM movement prototype. The pilot, gear, buildings, sky and sound effects are original and generated locally. **Flow** movement and **Kestrel Heights** are the defaults. Choose **Classic** and **Kestrel District** for the original grappling model and map. Both models have the same power jump.

## Play

Open **index.html** directly in a desktop browser with WebGL 2. Click **Start flight** to capture the mouse. The complete game is embedded in that file and runs offline.

From the starting roof, hold both mouse buttons to launch along the avenue. Release one hook to swing toward the other anchor. Release both to coast. Aim with the mouse and tap Shift to boost. In the air, only hooks and jets provide thrust. WASD works on solid ground.

Tap **Space** on a street, roof or wall to launch. Space alone adds lift and keeps your horizontal momentum. A standing jump rises about 20 meters at default gravity. Hold **WASD** at takeoff to add a push in that direction with a lower arc. You can combine keys for diagonals. Tap up to 180 ms before contact or during the first 160 ms of a landing slide to carry your incoming speed. If you wait, the slide brakes to a stop.

A wall kick keeps your speed along the wall and redirects some of the impact into your jump. When facing the wall, tap **Space** to climb, hold **A** or **D** to jump along it, or hold **S** to kick backward. Hold a grapple at its endpoint to brace. Release to drop, or tap Space to kick off even with both buttons down. Release and press the detached hooks again to fire. You can also kick off an unhooked wall while sliding down it.

| Input | Action |
| --- | --- |
| Mouse | Look and aim |
| Left mouse or Q | Hold left hook |
| Right mouse or E | Hold right hook |
| WASD | Run on the ground or on rooftops |
| Space | Power jump or wall kick. Hold WASD to aim at takeoff. |
| Shift | Boost along your swing in Flow. Free flight and Classic use 60° above horizontal |
| C or Ctrl | Use downward jet thrust and suspend automatic reeling |
| B | Switch between Flow and Classic in place |
| 1 / 2 / 3 | Launch points in Kestrel Heights |
| R | Restart the current route |
| Esc | Pause, release the cursor, and open the menu |
| M / F | Toggle sound / fullscreen |

The left and right sights aim 8° outward on each side. Each grapple reaches 140 meters from the rig by default. White diamonds mark available anchors and gold diamonds mark connected cables. If the browser declines mouse capture, move the cursor toward a screen edge to turn and back to center to stop.

## Try the new movement

1. **Grand Avenue (1)** — Hold both buttons and look straight ahead. Opposing hooks balance their pull. At speed, the next visible anchor can replace a passing one about 150 ms early while the other line carries you. Aim both at one wall to pull in and brace.
2. **East Viaduct (2)** — Stay low under the two bridges, then swing across the open square. Release the left hook to curve right. Tap C to drop under an arch. You can also land on the decks.
3. **West Ridge (3)** — Dive from the high roof, catch a tower and compare releasing near the bottom of the swing with holding into the climb. Tap Shift within 180 ms of release for an extra push along your exit.

The pivot starts turning you on contact. In Flow, a high hook can slow a fall even when you're already moving quickly toward the anchor. The steeper the cable, the stronger the recovery. Holding C or Ctrl suspends that help. Boosting through a turn winds the line faster. Clean transfers, low passes, turns, dive recoveries and well-timed releases temporarily reduce drag and raise the speed limit. Hard impacts, bracing and landing clear the bonus. At speed the pilot can skim a corner or vault a nearby roof while rising.

For a repeatable comparison, choose a district, press **B** to change models and **R** to restart before taking the same line. The active model appears below the speedometer. Switching districts resets to the avenue. Restore defaults also selects Flow and Kestrel Heights.

## Tuning

Choose **Flight tuning** before starting or while paused. Settings persist locally when the browser permits storage.

For a fast catch, try **Flow**, **High → low**, and **1.00× Hook pull** on West Ridge. Press **3**, dive forward off the roof, release **C**, then hook a high point on a tower. Repeat with **Constant** and **Low → high** at the same pull strength.

| Grapple acceleration | Reel response | Best for |
| --- | --- | --- |
| Constant | Holds the selected pull from contact onward | Predictable pulls and sustained climbs. Classic default. |
| High → low | Starts at 175% of the selected pull and eases to 75% over 0.5 seconds | Catching a fall or chaining short taps |
| Low → high | Ramps from zero to the selected pull in 0.2 seconds | A softer entry into a swing. Flow default. |

Each hook starts its own curve when it connects, including after an automatic transfer. Curves scale reel speed and motor force. Actual acceleration also depends on cable angle, tension, speed and gravity. Flow and Classic remember their curves separately and share the Hook pull slider.

- **Aim assist** looks for a nearby visible surface on the same side if a sight misses. Flow considers your velocity, aim, likely path and nearby corners. Turn it off to use only the exact point under each sight.
- **Auto-chain hooks** releases anchors you fly past and catches the next one while you hold. Turn it off to swing past an anchor manually. Obstructed and overextended cables still disconnect. A wall hold stays attached until release.
- **Hook pull** ranges from 0× to 4× in 0.01× steps. At 0×, jump or boost to get moving. A side hook will still turn your momentum without pulling you in. High values can pull you into a wall quickly, so try small increases first.
- **Max grapple range** sets how far either hook can reach, from 20 to 300 m in 5 m steps. It applies to direct shots, aim assist and automatic transfers. Attached cables can stretch another 6 m before releasing.
- **Boost thrust** ranges from 0.40× to 9.00× in 0.05× steps. It affects both boost and downward jets. The speed limit stays the same. Restore defaults resets the range to 140 m and the pull, boost and gravity multipliers to 1.00×.
- **Jump bias** sets the ratio of horizontal push to upward lift when you hold WASD. The default is 70% direction and 30% up. Move left for height or right for a flatter, faster launch, from 0% to 90% direction. Try 50% to cross a wide gap between level roofs. The new push adds to your existing motion, so jumping against your travel slows you down. Wall kicks always push clear of the wall.
- **Wall rebound** controls how much of your speed into the wall comes back outward. At the default 15%, a head-on approach at 40 m/s gives you 6 m/s outward and about 41 m/s upward with Space alone. At 0% you get just enough push to clear the wall. At 100% you get the original full bounce. Flow and Classic share this setting.
- **Camera roll, speed zoom & trails** also controls Flow's look-ahead, swing framing and boost camera lag. The mouse controls aim throughout.

## Development

Run `npm ci` with Node.js 20 or newer. Use `npm run build` to regenerate the offline HTML after editing the source. Optionally, `npm start` builds and hosts it at [localhost](http://127.0.0.1:4173).

Run `node --test` for the movement, camera and collision suite. The avenue replay holds both hooks for five seconds over 21 initial pitch angles on each map in each model, with physics at 120 Hz and camera updates at 60 Hz. The source archive includes `Updraft-history.bundle`. Run `git clone Updraft-history.bundle Updraft` from the extracted folder to inspect the history in a fresh checkout. Commit `5ca058f` is the checkpoint before Flow.

- `src/flight.js` handles cable selection, reeling, steering, gravity, ground movement and wall contact. The main loop steps physics at 120 Hz.
- `src/jump.js` handles jump timing, momentum carry and wall kicks.
- `src/flow.js` handles predictive transfers, assisted aim scoring, tension balancing, swing and jet response, corner clearance and momentum rewards.
- `src/world.js` holds the spatial grid, roof geometry and ray intersections. The collision shapes cover buildings, towers and walls. Small details such as trees, chimney pots, flags and roof trim are decorative.
- `src/city.js`, `surfaces.js`, `sky.js` and `pilot.js` construct the scene.
- `src/view.js` handles the camera, projected lines, markers and speed effects. `src/audio.js` synthesizes the wind, reels and boost.
- `src/main.js` handles input, timing and the menu. The HTML and CSS source are in `src/shell.html` and `src/game.css`.

Three.js is distributed under the MIT license included in the generated HTML.
