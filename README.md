# Updraft

A desktop, third-person ODM movement prototype. The pilot, gear, buildings, sky and sound effects are original and generated locally. Kestrel District is an open practice space with a long center avenue and a ring of towers.

## Play

Open **index.html** directly in a desktop browser with WebGL 2. Click **Start flight** to capture the mouse. The complete game is embedded in that file and runs offline.

From the starting roof, hold both mouse buttons to launch along the avenue. Release one hook to swing toward the other anchor. Release both to coast. Aim with the mouse and tap Shift to boost. In the air, only hooks and jets provide thrust. WASD works on solid ground.

Keep a grapple held when you reach its wall to brace against it. Release to drop, or release and jump away. If both hooks brace you on the same face, release both to leave. Fast landings on roofs and streets start a short slide. Friction brings you to a stop before running resumes.

| Input | Action |
| --- | --- |
| Mouse | Look and aim |
| Left mouse or Q | Hold left hook |
| Right mouse or E | Hold right hook |
| WASD | Run on the ground or on rooftops |
| Space | Jump from the ground or a wall |
| Shift | Boost forward at 60° above horizontal, even when looking down |
| C or Ctrl | Use downward jet thrust and suspend automatic reeling |
| R | Reset to the starting roof |
| Esc | Pause, release the cursor, and open the menu |
| M / F | Toggle sound / fullscreen |

The left and right sights aim 8° outward on each side. Each grapple can reach 140 meters from the rig. White diamonds mark available anchors and gold diamonds mark connected cables. If the browser declines mouse capture, move the cursor toward a screen edge to turn and back to center to stop.

## Tuning

Choose **Flight tuning** before starting or while paused. Settings persist locally when the browser permits storage.

- **Aim assist** looks for a nearby visible surface on the same side if a sight misses. Turn it off to use only the exact point under each sight.
- **Auto-chain hooks** releases anchors you fly past and catches the next one while you hold. Turn it off to swing past an anchor manually. Obstructed and overextended cables still disconnect. A wall hold stays attached until release.
- **Hook pull** ranges from 0× to 1.80× in 0.01× steps. Lower values reduce reel speed, cable force and powered lift. At 0×, jump or boost to get moving. A side hook will still turn your momentum without pulling you in.
- **Boost thrust** and **gravity** are separate multipliers. Restore defaults returns all three multipliers to 1.0.
- **Camera roll, speed zoom & trails** can be switched off together.

## Development

Run `npm ci` with Node.js 20 or newer. Use `npm run build` to regenerate the offline HTML after editing the source. Optionally, `npm start` builds and hosts it at [localhost](http://127.0.0.1:4173).

- `src/flight.js` handles cable selection, reeling, steering, gravity, ground movement and wall contact. The main loop steps physics at 120 Hz.
- `src/world.js` holds the spatial grid, roof geometry and ray intersections. The collision shapes cover buildings, towers and walls. Small details such as trees, chimney pots, flags and roof trim are decorative.
- `src/city.js`, `surfaces.js`, `sky.js` and `pilot.js` construct the scene.
- `src/view.js` handles the camera, projected lines, markers and speed effects. `src/audio.js` synthesizes the wind, reels and boost.
- `src/main.js` handles input, timing and the menu. The HTML and CSS source are in `src/shell.html` and `src/game.css`.

Three.js is distributed under the MIT license included in the generated HTML.
