# Updraft

A desktop, third-person ODM movement prototype. The pilot, gear, buildings, sky and sound effects are original and generated locally. Kestrel District is an open practice space with a long center avenue and a ring of towers.

## Play

Open **index.html** directly in a desktop browser with WebGL 2. Click **Start flight** to capture the mouse. The complete game is embedded in that file and runs offline.

From the starting roof, hold both mouse buttons and W to launch along the avenue. Release one hook and steer into a side street. Release both to coast. Aim up and use short bursts of Shift to regain height. Gas is unlimited.

| Input | Action |
| --- | --- |
| Mouse | Look and aim |
| Left mouse or Q | Hold left hook |
| Right mouse or E | Hold right hook |
| W / S | Accelerate / brake or back up |
| A / D | Steer left / right |
| Space | Jump from ground or wall, reel upward while attached |
| Shift | Boost in the direction of the camera |
| C | Dive |
| R | Reset to the starting roof |
| Esc | Pause, release the cursor, and open the menu |
| M / F | Toggle sound / fullscreen |

White diamonds show available anchors. A gold diamond indicates a connected cable. If the browser declines mouse capture, move the cursor toward a screen edge to turn and back to center to stop.

## Tuning

Choose **Flight tuning** before starting or while paused. Settings persist locally when the browser permits storage.

- **Aim assist** searches on each side of the reticle for a visible surface. Turn it off for direct aiming with the center dot.
- **Auto-chain hooks** releases anchors you fly past and catches the next one while you hold. Turn it off to swing past an anchor manually. Obstructed, overextended and fully reeled cables still disconnect.
- **Hook pull**, **boost thrust** and **gravity** are multipliers. Restore defaults returns them to 1.0.
- **Camera roll, speed zoom & trails** can be switched off together.

## Development

Run `npm ci` with Node.js 20 or newer. Use `npm run build` to regenerate the offline HTML after editing the source. Optionally, `npm start` builds and hosts it at [localhost](http://127.0.0.1:4173).

- `src/flight.js` handles cable selection, reeling, steering, gravity, ground movement and wall contact. The main loop steps physics at 120 Hz.
- `src/world.js` holds the spatial grid, roof geometry and ray intersections. The collision shapes cover buildings, towers and walls. Small details such as trees, chimney pots, flags and roof trim are decorative.
- `src/city.js`, `surfaces.js`, `sky.js` and `pilot.js` construct the scene.
- `src/view.js` handles the camera, projected lines, markers and speed effects. `src/audio.js` synthesizes the wind, reels and boost.
- `src/main.js` handles input, timing and the menu. The HTML and CSS source are in `src/shell.html` and `src/game.css`.

Three.js is distributed under the MIT license included in the generated HTML.
