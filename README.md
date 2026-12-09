# Whirlpool Expedition

A 3D puzzle-adventure game in WebGL 2: walk around small planets, collect 3 ship parts, climb a volcano and ride its geyser between planets, mine Arterium ore for an alien pet, repair the crashed ship and escape.

## How to run
ES modules don't load from `file://`, so serve the **repo root** with a local server and open `prototype/index.html`:
- VS Code: right-click `prototype/index.html` → *Open with Live Server*, or
- `python -m http.server` in the repo root → http://localhost:8000/prototype/index.html

It uses the shared `../initShaders.js.download` and `../MVnew.js.download` from the repo root.

## Controls
| Input | Action |
|---|---|
| W / S | walk forward / back |
| Space | jump |
| A / D | turn |
| E, click on canvas, or *Interact* button | install parts / launch (near the ship), mine ore, enter the shop, close popups |
| P or *Camera* button | toggle ortho / perspective |
| Q | put away / take out the pickaxe |
| H | cycle your headwear: top hat → bow → nothing |
| Click an item in the inventory bar | equip / unequip it (pickaxe, hat, bow); equipped items have a gold outline |
| V or *View* button | switch between the follow camera and the 2nd-person **front view** (camera in front of the astronaut, looking back at it) |
| Mouse wheel or Zoom slider | zoom |
| R or *Reset* button | restart |

Parts are picked up automatically when you walk into them. The Scanner in the HUD shows the distance to the nearest part.

## Files
| File | What it does |
|---|---|
| `index.html` | GLSL ES 3.0 shaders (per-pixel Blinn-Phong, texture, emissive, point mode) + HUD |
| `main.js` | setup, input key map, `requestAnimationFrame` loop, draw order |
| `renderer.js` | uniforms, materials, `draw()`, `MatrixStack`, `surfaceFrame()` (places objects on the sphere) |
| `geometry.js` | our own vertex data: tetrahedron-subdivision sphere, cube, 3D star, starfield points, procedural textures |
| `player.js` | movement on the sphere (direction vector from planet center) + hierarchical astronaut with walk cycle |
| `camera.js` | smoothed `lookAt` follow camera, `ortho` / `perspective` |
| `gameplay.js` | game state, parts, rocks, collision, ship repair + escape sequence, drawing the world |
| `ui.js` | HTML overlay and popups |
| `quest.js` | side quest: pickaxe, Arterium Mine, quest popup, shop, pet that follows you |
| `items.js` | hierarchical models: pickaxe, ore crystals, alien pet, shop, cave hill, mine cart, lanterns, cloud platforms |

## Where each requirement shows up
1. **Own 3D vertex data**: `geometry.js` (sphere, cube, star, starfield)
2. **Translate / rotate / scale**: everywhere; e.g. rocks, spinning stars, the ship's crash tilt and lift-off
3. **lookAt + ortho/perspective**: `camera.js`
4. **Interaction**: keyboard, mouse click/wheel, buttons, slider
5. **Animation with requestAnimationFrame**: `main.js` loop; walk cycle, bobbing items, orbiting sun, launch
6. **Lighting**: orbiting sun is a point light; per-fragment Blinn-Phong with materials + emissive

Advanced features already in, at a basic level:
- **Hierarchical modeling**: astronaut (torso → head/arms/legs → boots) and ship (hull → wings/engine → flame) using `MatrixStack`
- **Texture mapping**: procedural rock texture on the planet/rocks and a panel texture on the ship hull (`gl.texImage2D`)
- Bonus: simple **collision detection** (bounding spheres on rocks and the ship) and **procedural content** (starfield, rock placement, textures)

## Debugging
Open the browser console: `whirlpool.game`, `whirlpool.player`, `whirlpool.camera` show live state.


## Custom texture images
1. Put the image in `prototype/textures/` (png or jpg, any size; e.g. 512x256 or 1024x512 for the planet).
2. In `main.js`, set its path in `TEXTURE_FILES`, e.g. `planet: 'textures/planet.jpg'`.
3. Reload. Leave a value as `null` to keep the generated texture.

Notes:
- The image loads asynchronously (`loadImageTexture` in `geometry.js`). The generated texture shows until it arrives, and stays if the file is missing (a warning appears in the console).
- Run through a local server (Live Server); browsers block images loaded from `file://` into WebGL.
- The planet image wraps around once horizontally (like a world map). Make the left and right edges match to hide the seam.
- The hull image is applied to every face of the ship's boxes and is tinted by the repair color (scorched → gray). The rock image repeats 2x2 and is tinted slightly purple-gray.
- The material's `diffuse` color multiplies the texture: use `[1, 1, 1]` to show an image in its true colors.

## Two planets + volcano parkour
- **planet 1** (purple, where you crash) has the ship, two parts, and a **volcano**.
- **planet 2** (teal, floating nearby) has the third part (Thruster Core).
- To get to Kelpra: jump (**Space**) up the 5 floating platforms that spiral around the volcano (blue → orange as they get higher), then jump onto the glowing crust at the top. The geyser erupts and launches you along a curved path to Kelpra.
- To get back: step into the glowing **steam vent** on Kelpra (near where you land). It drops you right next to the ship.

How it works (mostly `gameplay.js` + `player.js`):
- Each planet has its own `center` and `radius` (`PLANETS` in `gameplay.js`). The player stores which planet they're on, a direction `up` from its center, and a height `h` above the ground.
- **Jumping / gravity:** `h` and a vertical speed `vh` are updated every frame; gravity pulls along `-up`. Max jump height is ~1.5; platforms are 0.8 apart vertically.
- **Landing:** each frame we look for the highest platform under the player whose top we were above last frame; if we fall through it, we snap onto it. Otherwise the ground is the floor.
- **Coyote time:** you can still jump for 0.12 s after running off an edge (makes it feel fair).
- **Blob shadow** under the player shows where you'll land; near the volcano the camera drops lower and further back so heights are easier to read.
- **Volcano collision:** a cone obstacle whose radius shrinks with height, so you can't walk through it but can jump over the top.
- **Flight:** a quadratic Bézier curve from the launch point to the landing point, with the player spinning along it and a steam trail.
- **Steam particles:** small puffs that rise, slow down and shrink (procedural content).

Tuning knobs: `GRAVITY`, `JUMP_SPEED`, `COYOTE_TIME` in `player.js`; `VOLCANO`, the `tops` list and `ring` in `makePlatforms()` in `gameplay.js`; planet positions/sizes in `PLANETS`. Custom image for the second planet: `planet2` in `TEXTURE_FILES` (`main.js`).

## Side quest: Arterium Mine + alien pet shop
1. **Pickaxe:** a glowing pickaxe lies on Planet 2, a short walk from where you land. Walk into it to pick it up; the astronaut then carries it in the right hand.
2. **Cave:** the rocky hill with the timber-framed entrance on Planet 2 is the **Arterium Mine**. Walk into the entrance. The first time, a **QUEST!** popup appears: collect 10 Arterium ore and head to the shop on the 3rd planet.
3. **Mining:** stand next to a glowing pink crystal and press **E** to swing the pickaxe (it must be equipped: **Q**). There are 12 crystals; you need 10. All crystals grow back every time you enter the mine. Step on the glowing pad by the entrance to leave.
4. **Shop:** on Planet 3, near where you land, is the **Alien Pets** shop. Press **E** at the door:
   - **Alien Pet** (10 Arterium): Glorp, a one-eyed green blob, then hops along at your right side on every planet, with a Minecraft-style nametag above it. (The nametag is an HTML label; `updatePetNametag` in `main.js` projects the point above the pet with projection × view and divides by w to find its screen position.)
   - **Space Top Hat** and **Pink Bow** (1 Arterium each): worn on the helmet, one at a time. Owned items show **Equip / Unequip** in the shop; you can also press **H** or click them in the inventory bar.

How it works:
- `quest.js` has the quest logic; `items.js` has the hierarchical models (pickaxe, ore crystals, pet, shop, cave hill, mine cart, lanterns, cloud platforms).
- The mine is a 4th entry in `PLANETS`: a huge sphere (radius 40) far below the others, so its floor is almost flat and the normal walking, jumping and collision code works inside it. Going in/out fades the screen and moves the player there.
- In the mine there are no stars and a warm "headlamp" point light follows the player (the second light in the shader).
- While a popup is open the game is paused; **E** or a button closes it.
- The pickaxe is a child of the astronaut's right hand in the matrix stack, so it moves with the arm; mining plays a swing animation and bursts pink ore particles. The hat and bow are children of the head.
- Shop items are listed in `SHOP_ITEMS` in `quest.js` (name, icon, price), so adding another cosmetic is one entry plus a draw function in `items.js`.
- The shop sign text is drawn on a 2D canvas and uploaded as a texture (`makeTextTexture` in `geometry.js`).
- The volcano steps are now puffy clouds: clusters of flattened spheres that slowly swirl, with smoke wisps drifting off them. Collision is unchanged (same landing height and size).

## Inventory bar
How it works:
- html and css to make an inventory box at the center bottom of the canvas, that is linked to existing item collection, that will put the text of the name of the item in an open slot.

## cave puzzle
How it works:
- game phase switched to a new phase called "cavePhase" that is activated when you enter the cave. Upon approaching the cave entrance made by existing rock textures, the screen
- fades out using html and then appears a zoom locked viewing a wall with tiles on it to which I uploaded some pipe textures. Upon entering the cave you cannot leave until the puzzle is complete. When you interact with the the tiles on the wall, only a select few pipe textures are circulated through requiring a bit more effort in completing the puzzle, and it gives the appearence of rotating blocks. The winning puzzle combinations are preset and then matched against so when each of the tiles match a specific winning puzzle combination, the red blocks on the sides turn from red to green symbolizing the completed puzzle. Upon exiting you can pick up the fuel which is needed later on to escape. Upon leaving the cave you cannot re-enter. This is done by adding the position of the cave's entrance to the existing collision. 

## audio
How it works: 
- importing mp3 files using js .play() and putting specific audios to be played at specific points of the game such as at collecting items or escaping the planet.

## Time elapsed stopwatch
How is works:
- tracking time as soon as loading is complete and presented using html and css on the top right of the canvas, and once you escape the ongoing time recording stops and then it outputs how long it took for the user to escape, in seconds. 

## favicon icon
- added to browser tab implemented using a simple line of html to make the tab browser look more polished

AI USAGE
-----------------
AI was used in the creation of the readme as well as comments.

AI was used in bug fixing converting canvas click coordinates to normalized device coordinates, using camera to determine which tile is being selected when clicked to be much more accurate.

AI was used in bug fixing the for loop for placing tiles on cave wall