// main.js
// Setup, input, game loop (requestAnimationFrame), and drawing order.
//import {noraVerticesPusher, noraVerticesDraw} from '../Nora_Edits.js';
import { createRenderer, MatrixStack, material } from './renderer.js';
import * as G from './geometry.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { PLANETS, createGame, updateGame, cameraTarget, drawWorld, scanParts, planetWorld, beginTitle } from './gameplay.js';
import { secretLighting, stopZeep } from './secret.js';
import { initLeaderboard, updateLeaderboard } from './leaderboard.js';
import { dialScreenPoints, dialViewText } from './runes.js';
import { startIntro, setNarrator, stopNarrator, introLighting } from './intro.js';
import { initUI, updateUI, setCameraLabel, setViewLabel, setZoomSlider } from './ui.js';
import { mineLightPos, ORE_NEEDED, PET_NAME, SHOP_ITEMS, togglePickaxe, toggleHeadwear, cycleHeadwear, petNametagPos } from './quest.js';

// ---- Custom texture images ----
// Put image files in prototype/textures/ and set the path here (relative to index.html).
// Leave a value as null to use the procedurally generated texture instead.
const TEXTURE_FILES = {
    planet: 'textures/Planet_1_Rough.png',   // e.g. 'textures/planet.jpg'  (one image wrapped around the whole planet)
    planet2: 'textures/Planet_2_Rough.png',  // second planet (Kelpra)
    planet3: 'textures/PlanetC_Texture.png',
    planet2Pedestal: 'textures/PlanetB_Pedestal.png',
    planet2Rocks: 'textures/PlanetB_rocks.png',   // exact case matters on GitHub Pages / Mac / Linux
    rock:   null,   // e.g. 'textures/rock.png'
    hull:   null,   // e.g. 'textures/hull.png'    (applied to each face of the ship's boxes)
    pipe1: 'textures/pipe1.png',
    pipe2: 'textures/pipe2.png',
    pipe3: 'textures/pipe3.png',
    pipe4: 'textures/pipe4.png',
    pipe5: 'textures/pipe5.png',
    pipe6: 'textures/pipe6.png',
    
    TempleWall: 'textures/Temple_Wall_repeat.png',
    CastleWall: 'textures/FinalCastle_texture.png',
    cloud: 'textures/Cloud_texture.png',
    sun: 'textures/sun.png',   // pixelated solar surface map, wrapped around the sun (equirectangular, 2:1)
    //sky: 'textures/purple_galaxy.jpg',  alternative
    sky: 'textures/Galaxy_background.png'   // the space photo on the inside of the sky sphere (drawSky)
};

function textureFor(name, makeGenerated) {
    const generated = makeGenerated();
    return TEXTURE_FILES[name] ? G.loadImageTexture(gl, 
        TEXTURE_FILES[name], generated) : generated;
}

let gl, canvas, renderer, meshes, textures;
let player, camera, game;
const stack = new MatrixStack();
const keys = {};
const input = { interact: false, clickX: null, clickY: null, clickedTiles: null};
let lastTime = null;
let time = 0;


window.onload = function init() {
    canvas = document.getElementById('gl-canvas');
    gl = canvas.getContext('webgl2');
    if (!gl) { alert("WebGL 2.0 isn't available"); return; }

    renderer = createRenderer(gl);
  

    meshes = {
        sphere: G.createMesh(gl, renderer, G.sphereData(3)),
        planet: G.createMesh(gl, renderer, G.sphereData(5)),
        rock:   G.createMesh(gl, renderer, G.sphereData(1)),     // low-poly = faceted rocks
        cube:   G.createMesh(gl, renderer, G.cubeData()),
        volcano: G.createMesh(gl, renderer, G.frustumData(0.47)),   // top radius 0.8 / base 1.7
        stars:  G.createMesh(gl, renderer, G.starfieldData(2500, 80), gl.POINTS),
        ventBase: G.createMesh(gl, renderer, G.ventBaseData()),
        pyramid: G.createMesh(gl, renderer, G.pyramidData()),
        buildingPyramid: G.createMesh(gl, renderer, G.buildingPyramidData()),
        crystal: G.createMesh(gl, renderer, G.crystalData()),          // Arterium ore (quest.js)
        cylinder: G.createMesh(gl, renderer, G.frustumData(1.0)),      // open cylinder (top hat)
    };
    // Each texture uses the image from TEXTURE_FILES if one is set, otherwise the generated one.
    textures = {
        planet: textureFor('planet', () => G.makeRockTexture(gl)),
        sky:    textureFor('sky', () => G.makeRockTexture(gl)),
        planet2: textureFor('planet2', () => G.makeRockTexture(gl)),
        planet3: textureFor('planet3', () => G.makeRockTexture(gl)),
        planet2Pedestal: textureFor('planet2Pedestal', () => G.makeRockTexture(gl)),
        planet2Rocks: textureFor ('planet2Rocks', () => G.makeRockTexture(gl)),
        rock:   textureFor('rock',   () => G.makeRockTexture(gl)),
        hull:   textureFor('hull',   () => G.makeHullTexture(gl)),
        pipe1: textureFor('pipe1', () => G.makeRockTexture(gl)),
        pipe2: textureFor('pipe2', () => G.makeHullTexture(gl)),
        pipe3: textureFor('pipe3', () => G.makeHullTexture(gl)),
        pipe4: textureFor('pipe4', () => G.makeHullTexture(gl)),
        pipe5: textureFor('pipe5', () => G.makeHullTexture(gl)),
        pipe6: textureFor('pipe6', () => G.makeHullTexture(gl)),

        TempleWall: textureFor('TempleWall',   () => G.makeRockTexture(gl)),
        CastleWall: textureFor('CastleWall',   () => G.makeRockTexture(gl)),
        cloud: textureFor('cloud',   () => G.makeRockTexture(gl)),
        sun:   textureFor('sun',     () => G.makeRockTexture(gl)),
        mine: G.makeRockTexture(gl),                                     // mine floor (procedural)
        shopSign: G.makeTextTexture(gl, 'ALIEN PETS'),                   // sign on the Planet 3 shop

    };

    camera = new Camera();
    resetGame();
    beginTitle(game);           // first load: title screen, then the opening cutscene (intro.js)
    player.visible = false;     // nobody on the planet yet: you haven't crashed
    setupInput();

    initUI({
        onInteract: () => { input.interact = true; },
        onToggleCamera: toggleCamera,
        onToggleView: toggleView,
        onReset: resetGame,
        onZoom: (z) => { camera.zoom = z; },
        onTurnSpeed: (v) => { turnSpeedSetting = v; player.turnSpeed = v; },
    });

    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.01, 0.0, 0.04, 1.0);

    window.addEventListener('resize', resize);
    resize();
    // handy for debugging in the browser console: whirlpool.game, whirlpool.player
    window.whirlpool = { get game() { return game; }, get player() { return player; }, get camera() { return camera; } };

    requestAnimationFrame(render);
};

// ---------- the 3D sky ----------
// Everything in the sky is drawn in its own pass, centered on the camera: the view matrix keeps only the camera's
// ROTATION (no translation), with a perspective projection. So the sky turns exactly with the camera, but you can
// never get closer to it, like real stars, and it works with both the ortho and perspective game cameras.
//   1. the space photo on the inside of a huge sphere (unlit; mirrored-repeat wrapping hides the seam)
//   2. the star points
// Afterwards the depth buffer is cleared, so the sky is always behind the game world.
const SKY_MAT = material({ diffuse: [0.95, 0.95, 1.0], unlit: true, texScale: [2, 2] });
function drawSky(view, aspect) {
    const skyView = mat4();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) skyView[i][j] = view[i][j];
    const skyProj = perspective(60, aspect, 0.5, 600);
    renderer.setView(skyView);
    renderer.setProjection(skyProj);

    // 1. sky sphere, seen from inside (no depth writes: everything else draws over it)
    gl.depthMask(false);
    gl.bindTexture(gl.TEXTURE_2D, textures.sky);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    renderer.draw(meshes.planet, mult(rotateZ(28), scale(400, 400, 400)), { ...SKY_MAT, texture: textures.sky });
    // 2. star points (in front of the photo)
    renderer.drawPoints(meshes.stars, skyView, skyProj, 2.0 * (window.devicePixelRatio || 1), [0.9, 0.9, 1.0]);
    renderer.setProjection(skyProj);         // drawPoints changes the projection uniform
    gl.depthMask(true);

    // back to the game camera; the world always draws in front of the sky
    gl.clear(gl.DEPTH_BUFFER_BIT);
    renderer.setView(view);
    renderer.setProjection(camera.projectionMatrix(aspect));
}

// Rune dial close-up: where each dial is on the screen (in CSS pixels), so a click can be matched to a dial.
// Same projection as the nametag below: projection * view * point, divide by w, then to pixels.
function updateDialScreen(view, projection) {
    const toPx = (p) => {
        const c = mult(projection, mult(view, vec4(p[0], p[1], p[2], 1.0)));
        return { x: (c[0] / c[3] * 0.5 + 0.5) * canvas.clientWidth, y: (1 - (c[1] / c[3] * 0.5 + 0.5)) * canvas.clientHeight };
    };
    game.runes.screen = dialScreenPoints(game).map(({ center, rim }) => {
        const c = toPx(center), e = toPx(rim);
        return { x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y) };
    });
    const t = dialViewText(game);
    document.getElementById('dial-clues').innerHTML = t.clues;
    document.getElementById('dial-selected').textContent = t.selected;
}

// Minecraft-style nametag over the pet: project the point above its head to the screen
// (projection * view * position, then divide by w) and place the HTML label there.
function updatePetNametag(view, projection) {
    const tag = document.getElementById('pet-nametag');
    const pos = petNametagPos(game, player);
    let visible = false;
    if (pos) {
        const clip = mult(projection, mult(view, vec4(pos[0], pos[1], pos[2], 1.0)));
        if (clip[3] > 0) {
            const x = clip[0] / clip[3], y = clip[1] / clip[3], z = clip[2] / clip[3];
            if (Math.abs(x) < 1.1 && Math.abs(y) < 1.1 && Math.abs(z) < 1) {
                tag.style.left = ((x * 0.5 + 0.5) * canvas.clientWidth) + 'px';
                tag.style.top = ((1 - (y * 0.5 + 0.5)) * canvas.clientHeight) + 'px';
                visible = true;
            }
        }
    }
    tag.textContent = PET_NAME;
    tag.style.display = visible ? 'block' : 'none';
}

function syncInventoryToUI(game) {
    const slots = document.querySelectorAll('.inv-slot');
    
    slots.forEach(slot => {slot.querySelector('.item-name').textContent = ''});

    // ship parts, plus side-quest items (pickaxe, Arterium ore, pet, hat, bow).
    // Equippable items can be clicked to equip / unequip; equipped ones get a gold outline.
    const entries = game.inventory.map(item => ({ name: item.name }));
    const q = game.quest;
    if (q) {
        if (q.pickaxe) entries.push({ name: 'Pickaxe', equipped: q.pickaxeEquipped, onClick: () => togglePickaxe(game, player) });
        if (q.ore > 0 || q.started) entries.push({ name: q.petBought ? `Arterium x${q.ore}` : `Arterium ${q.ore}/${ORE_NEEDED}` });
        if (q.petBought) entries.push({ name: `Pet: ${PET_NAME}` });
        for (const [id, it] of Object.entries(SHOP_ITEMS)) {
            if (q.owned[id]) entries.push({ name: it.name, equipped: q.headwear === id, onClick: () => toggleHeadwear(game, player, id) });
        }
    }
    slots.forEach((slot, index) => {
        const e = entries[index];
        if (e) slot.querySelector('.item-name').textContent = e.name;
        slot.classList.toggle('equipped', !!(e && e.equipped));
        slot.classList.toggle('clickable', !!(e && e.onClick));
        slot.onclick = (e && e.onClick) ? (ev) => { ev.stopPropagation(); e.onClick(); } : null;
    });
}
// turn speed chosen with the slider (radians / second); kept across resets
let turnSpeedSetting = 1.7;

function resetGame() {
    game = createGame();
    player = new Player(PLANETS[0]);
    player.turnSpeed = turnSpeedSetting;
    camera.snapNext = true;
    stopNarrator();
    stopZeep();
    const fade = document.getElementById('fadingScreen');    // in case R was pressed mid-cutscene
    if (fade) fade.style.opacity = 0;
}

// V: switch between the normal follow camera and the 2nd-person front camera
function toggleView() {
    camera.view = camera.view === 'front' ? 'follow' : 'front';
    setViewLabel(camera.view);
}

function toggleCamera() {
    camera.useOrtho = !camera.useOrtho;
    setCameraLabel(camera.useOrtho);
}

function setupInput() {
    window.addEventListener('keydown', (e) => {
        if (e.target && e.target.tagName === 'INPUT') return;      // typing a name for the leaderboard
        const k = e.key.toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
        // title screen / opening cutscene (intro.js): Enter plays, Esc / E / Space / Enter skip the intro
        if (game.phase === 'title') {
            if (k === 'enter' && !e.repeat) startIntro(game, player, true);
            return;
        }
        if (game.phase === 'intro') {
            if (!e.repeat && ['escape', 'e', ' ', 'enter'].includes(k)) input.introSkip = true;
            return;
        }
        // rune dial close-up (runes.js): keys pick and turn the dials instead of the usual actions
        if (game.phase === 'dials') {
            if (!e.repeat) {
                if (k === 'e') input.interact = true;
                else if (k === 'r') resetGame();
                else input.dialKey = k;
            }
            return;
        }
        if (!e.repeat) {
            if (k === 'e') input.interact = true;
            if (k === 'p') toggleCamera();
            if (k === 'v') toggleView();
            if (k === 'q' && !game.popupOpen) togglePickaxe(game, player);     // put away / take out the pickaxe
            if (k === 'h' && !game.popupOpen) cycleHeadwear(game, player);     // hat -> bow -> nothing
            if (k === 'r') resetGame();
        }
        keys[k] = true;
    });
    window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

    // mouse: click the scene to interact, wheel to zoom
    
    canvas.addEventListener('click', () => { 
        input.interact = true;
        
    
    });

    window.addEventListener("click", (e) => {
        if (typeof e.clientX !== "number" || typeof e.clientY !== "number") return;

        const canvasEl = document.querySelector("canvas");
        const rect = canvasEl ? canvasEl.getBoundingClientRect() : { left: 0, top: 0 };

        input.clickX = Math.round(e.clientX - rect.left);
        input.clickY = Math.round(e.clientY - rect.top);
        // a click on the canvas in the rune dial close-up: runes.js turns the dial under it
        if (game.phase === 'dials' && e.target === canvas) input.dialClick = { x: input.clickX, y: input.clickY };
        if (game.phase === 'cave') {
        const aspect = canvas.width / canvas.height;
        const zoom = camera.currentZoom;

        const screenX = (input.clickX / canvas.clientWidth) * 2 - 1;
        const screenY = 1 - (input.clickY / canvas.clientHeight) * 2;

        const halfWidth = zoom * aspect;
        const halfHeight = zoom;

        const up = normalize(camera.upv);
        const forward = normalize(subtract(camera.at, camera.eye));
        const right = normalize(cross(forward, up));
        const cameraUp = normalize(cross(right, forward));

        const rayStart = add(
            camera.eye,
            add(
                mult(screenX * halfWidth, right),
                mult(screenY * halfHeight, cameraUp)
            )
        );

        const t = (-5.9 - rayStart[2]) / forward[2];

        const caveX = rayStart[0] + t * forward[0];
        const caveY = rayStart[1] + t * forward[1];

        const padding = 0.15;

        input.clickedTile = game.tileBounds.findIndex(
            ([minX, maxX, minY, maxY]) =>
                caveX >= minX - padding &&
                caveX <= maxX + padding &&
                caveY >= minY - padding &&
                caveY <= maxY + padding
        );
    }
    }, true);
    
// fixed canvas to window zoom error - n
    window.addEventListener('wheel', (e) => {
        if (game.phase === "cave"){
            alert("Cannot zoom while in cave"); 
            return;        }
        e.preventDefault();
        camera.zoom = Math.min(14, Math.max(3, camera.zoom + Math.sign(e.deltaY) * 0.5));
        setZoomSlider(camera.zoom);
    }, { passive: false });

    //  play again  fix
    document.getElementById('btn-again').addEventListener('click', () => {
        resetGame();
        document.getElementById('win').style.display = 'none';
});
    document.getElementById('btn-dial-leave').addEventListener('click', () => { input.dialKey = 'escape'; });
    // title screen buttons (intro.js)
    document.getElementById('btn-play').addEventListener('click', () => startIntro(game, player, true));
    document.getElementById('btn-play-skip').addEventListener('click', () => startIntro(game, player, false));
    document.getElementById('btn-narrator').addEventListener('click', (e) => {
        const on = e.target.dataset.on !== 'true';
        e.target.dataset.on = on;
        e.target.textContent = 'Narrator voice: ' + (on ? 'ON' : 'OFF');
        setNarrator(on);
    });
    initLeaderboard();          // title screen Leaderboard button (leaderboard.js)
    document.getElementById('btn-intro-skip').addEventListener('click', () => { input.introSkip = true; });
    document.getElementById('btn-again-secret').addEventListener('click', () => {
        resetGame();
        document.getElementById('secret-win').style.display = 'none';
    });  
    
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
}

// The diffuse color MULTIPLIES the texture. The generated texture is gray so we tint it per planet
// and repeat it; a custom image is shown in its true colors, wrapped once around the planet.
function planetMaterial(p) {
    return TEXTURE_FILES[p.texture]
        ? material({ diffuse: [1, 1, 1], texture: textures[p.texture], texScale: [1, 1], specular: [0.15, 0.15, 0.15], shininess: 10 })
        : material({ diffuse: p.tint, texture: textures[p.texture], texScale: p.texScale, specular: [0.15, 0.15, 0.15], shininess: 10 });
}
// The sun is lit from its own center, so its surface gets no diffuse light: its color comes from the ambient
// term (ambient 1 x the texture), plus a little emissive glow, so the texture shows at full brightness.
const SUN = material({ diffuse: [1.1, 1.08, 1.0], ambient: [1, 1, 1], specular: [0, 0, 0], emissive: [0.12, 0.1, 0.03] });

function render(now) {
    const RUNTIME = document.getElementById('runTime');
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    time += dt;

    // ---------- update ----------
    if (game.phase === 'explore' && !game.popupOpen) player.update(dt, keys, planetWorld(game, player.planet));
    updateGame(game, player, dt, input);
    input.interact = false;
    if (game.phase === 'cave') { //locking zoom for cave scene
        camera.zoom = 5; 
        camera.currentZoom = 5;
}
    if (RUNTIME && game) { //Time elapsed stopwatch on canvas
        RUNTIME.textContent = `Time elapsed: ${(game.totalTime ?? 0).toFixed(1)}s`;
    }
    updateLeaderboard(game);    // end screens: name entry + speedrun board (leaderboard.js)

    if (game.snapCamera) { camera.snapNext = true; game.snapCamera = false; }   // after teleporting into/out of the mine
    camera.update(dt, cameraTarget(game, player));

    // ---------- draw ----------
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = canvas.width / canvas.height;
    const view = camera.viewMatrix();
    renderer.setView(view);
    renderer.setProjection(camera.projectionMatrix(aspect));
    if (game.phase === 'dials') updateDialScreen(view, camera.projectionMatrix(aspect));

    // inside the mine: dark cave background, no stars
    const indoors = player.planet.interior && game.phase !== 'cave';
    if (indoors) {
        gl.clearColor(0.04, 0.02, 0.03, 1.0);               // solid: hides the space photo
    } else {
        gl.clearColor(0.01, 0.0, 0.04, 1.0);
        drawSky(view, aspect);
    }

    // the sun orbits both planets and is the point light
    const sunAngle = time * 0.1;
    const sunPos = vec3(13 + 50 * Math.cos(sunAngle), 22, -7 + 50 * Math.sin(sunAngle));
    renderer.setLight(sunPos);
    // textured with a solar map and turning slowly on its axis
    renderer.draw(meshes.sphere, mult(translate(sunPos[0], sunPos[1], sunPos[2]), mult(rotateY(time * 6), scale(4, 4, 4))),
        { ...SUN, texture: textures.sun });

    if (indoors) {
        renderer.setLight2(mineLightPos(player), [1.0, 0.75, 0.5]);    // warm "headlamp" in the mine
    } else if (game.doorLightPos) {
        // the temple door only glows once the Planet 2 rune dials are solved (runes.js)
        renderer.setLight2(game.doorLightPos, game.runes && game.runes.solved ? [1.0, 1.0, 1.0] : [0.15, 0.1, 0.05]);
    }


    // the Glorp Grotto's lamps and the secret-ending cutscene bring their own lights (secret.js)
    const sl = secretLighting(game, player) || introLighting(game);
    if (sl && sl.light) renderer.setLight(sl.light);
    renderer.setLightColor(sl && sl.color ? sl.color : [1.0, 0.95, 0.85]);
    if (sl && sl.light2) renderer.setLight2(sl.light2, sl.color2);
    renderer.ambientScale = sl && sl.ambient !== undefined ? sl.ambient : 1;

    drawWorld(renderer, meshes, textures, stack, game, time, PLANETS.map(planetMaterial));
    renderer.ambientScale = 1;
    player.draw(renderer, meshes, stack);

    updateUI(game, scanParts(game, player), game.phase === 'secret' ? '???'
        : (game.secret && game.secret.inRoom ? 'Glorp Grotto' : player.planet.name));

    syncInventoryToUI(game);
    updatePetNametag(view, camera.projectionMatrix(aspect)); 
    requestAnimationFrame(render);
}
