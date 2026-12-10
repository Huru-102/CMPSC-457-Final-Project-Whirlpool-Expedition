// secret.js
// Planet 3 secret: the Glorp Grotto.
//   1. A dark cave on Planet 3 with eyes blinking in its doorway. Walk into the doorway to enter the cave room.
//   2. The room (a puzzle you walk around in): pitch dark except for whatever lamps are on. Four switches stand
//      on the floor, wired by cables to four crystal lamps. Each switch flips its own lamp and the lamps next
//      to it ("lights out" puzzle). Eyes blink in the dark all around you... Step on the glowing pad by the
//      tunnel to go back outside.
//   3. Light all four lamps -> cutscene: the crystals flicker on and the cave turns out to be FULL of Glorps.
//      They notice you, start chanting, and a tractor beam pulls you up through the ceiling.
//   4. Cutscene, outside: a Glorp flying saucer beams you aboard and flies off. Secret ending screen.
// The cutscene is a state machine driven by game.secret.t (seconds since the puzzle was solved).
// Transformations used: surface frames on the sphere (see renderer.js), rotate/translate/scale for every
// part, hierarchical models (the Glorps from items.js, the saucer with a Glorp pilot), additive blending
// for the light beams and the glass dome, and a scripted perspective camera (camera.js: target.eye/target.at).

import { surfaceFrame, frameAt, material } from './renderer.js';
import { drawPet, drawTopHat } from './items.js';
import { makeObstacle, offsetDir } from './collision.js';
import { fadeTeleport } from './quest.js';

const nrm = (x, y, z) => normalize(vec3(x, y, z));

// Planet 3, about 8 units from where you land, with its entrance turned toward the landing spot
export const GROTTO_DIR = nrm(0.808, 0.577, 0.119);
// The inside of the cave is drawn on the far side of the mine's big sphere (same trick as the Arterium Mine:
// a huge far-away sphere is an almost flat floor, and its `interior` flag gives a dark sky)
const INSIDE_DIR = vec3(0, -1, 0);

// ---- the cave room (local coordinates around INSIDE_DIR; +z is straight ahead as you walk in) ----
const SWITCH_X = [-3.0, -1.2, 1.2, 3.0];    // switches and lamps line up in two rows
const LEVER_Z = 2.6, LAMP_Z = 4.9;
const ROOM_SPAWN_Z = -4.4, EXIT_PAD_Z = -5.6, MOUTH_Z = -7.0;
const START_LAMPS = [false, true, false, true];   // solution: flip switches 2, 3 and 4
// ---- outside on Planet 3 ----
const DOOR_Z = 2.3;       // the dark doorway on the front of the mound
const STAND_Z = 5.0;      // where the saucer picks you up in the ending

// ---- cutscene timeline (seconds after solving) ----
const T = {
    fadeIn1: 1.9, inside: 2.5,                  // outside glow, then cut inside
    reveal: 3.6, revealEnd: 5.8,                // crystals light up one by one
    notice: 5.4, chant: 8.0,
    beam: 9.5, rise: 10.2, riseEnd: 12.8,       // tractor beam pulls you up
    fadeIn2: 12.6, outside: 13.3,               // cut to the saucer outside
    board: 15.8, leave: 16.6,                   // you're on board, saucer flies off
    fadeIn3: 18.8, end: 19.6,
};

const CYAN   = [0.35, 0.9, 1.0];
const VIOLET = [0.75, 0.45, 1.0];
const PINK   = [1.0, 0.5, 0.8];

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const deg = (r) => r * 180 / Math.PI;
const arcLen = (a, b, R) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;
const scaled = (c, k) => c.map(v => v * k);

function tangentPart(v, up) {
    const t = subtract(v, mult(dot(v, up), up));
    return normalize(t);
}

// a frame standing on planet `pl` at local (x, z) from `base`, `h` above the ground, turned `yaw` degrees
// (same convention as rotateY: yaw 0 = base forward, 90 = base side axis)
function standFrame(pl, base, x, z, h = 0, yaw = 0) {
    const dir = offsetDir(base, x, z, pl.radius);
    const f0 = tangentPart(base.az, dir), s0 = cross(dir, f0);
    const t = radians(yaw);
    const fwd = add(mult(Math.cos(t), f0), mult(Math.sin(t), s0));
    return surfaceFrame(dir, fwd, pl.radius + h, pl.center);
}
// a point in the flat tangent space of `base` (cameras, lights, flying things)
function flatPt(pl, base, x, y, z) {
    return add(add(pl.center, mult(pl.radius + y, base.dir)), add(mult(x, base.ax), mult(z, base.az)));
}
const yawToward = (x, z, tx, tz) => deg(Math.atan2(tx - x, tz - z));

function part(renderer, stack, mesh, mat, x, y, z, sx, sy, sz) {
    stack.push();
        stack.mul(translate(x, y, z));
        stack.mul(scale(sx, sy, sz));
        renderer.draw(mesh, stack.top, mat);
    stack.pop();
}

// additive blending: adds light on top of what's behind it (beams, glass); doesn't write depth
function drawGlow(renderer, mesh, model, color) {
    const gl = renderer.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    renderer.draw(mesh, model, material({ ambient: [0, 0, 0], diffuse: [0, 0, 0], specular: [0, 0, 0], emissive: color }));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
}

// ---------------- "Zeep Glorp!" sound ----------------
// Only plays once the lamp puzzle is solved: the clip (~4 s) loops through the whole inside shot of the
// cutscene and fades out as it cuts to the saucer outside.
function zeepAudio() { return document.getElementById('zeepGlorpAudio'); }
function playZeepLoop() {
    const z = zeepAudio();
    if (!z) return;
    z.loop = true;
    z.volume = 1;
    z.currentTime = 0;
    z.play().catch(() => {});
}
export function stopZeep() {
    const z = zeepAudio();
    if (!z) return;
    z.loop = false;
    z.pause();
    z.volume = 1;
}

// a hopping glorp: squash on landing, stretched in the air
function hopGlorp(renderer, meshes, stack, frame, s, time, hopAmp, hopSpeed, phase) {
    const w = Math.abs(Math.sin(time * hopSpeed + phase));
    const squash = w < 0.3 ? (0.3 - w) * 2.2 : -0.15 * w;
    stack.load(frame);
    stack.mul(translate(0, hopAmp * w, 0));
    stack.mul(scale(s, s, s));
    drawPet(renderer, meshes, stack, time + phase, squash);
}

// ---------------- setup ----------------
export function setupSecret(game, planets) {
    const B = planets[1], C = planets[2], M = planets[3];
    const R = C.radius;
    // face the entrance toward where you land on planet 3
    const cTowardB = normalize(subtract(B.center, C.center));
    const ref = Math.abs(cTowardB[1]) < 0.95 ? vec3(0, 1, 0) : vec3(1, 0, 0);
    const landing = normalize(add(cTowardB, mult(0.35, normalize(cross(ref, cTowardB)))));

    // outside: the cave mound (also its collision shape: a dome 2.35 wide, 1.7 tall, like the drawn rock)
    const base = makeObstacle(GROTTO_DIR, { name: 'glorp grotto', fwd: landing, r: 2.35, height: 1.7, profile: 'dome' });
    const standBase = makeObstacle(offsetDir(base, 0, STAND_Z, R), { fwd: base.az, r: 1, height: 1 });
    game.obstacles[2].push(base);

    // inside: the room on the far side of the mine sphere
    const inBase = makeObstacle(INSIDE_DIR, { fwd: vec3(0, 0, 1), r: 1, height: 1 });
    const at = (x, z) => offsetDir(inBase, x, z, M.radius);
    const leverDirs = SWITCH_X.map(x => at(x, LEVER_Z));
    const lampDirs = SWITCH_X.map(x => at(x, LAMP_Z));
    const walls = makeWalls();
    game.obstacles[3].push(
        ...walls.map(w => makeObstacle(at(w.r * Math.sin(radians(w.a)), w.r * Math.cos(radians(w.a))),
                                       { name: 'grotto wall', r: 0.95 * w.sx, height: 1.45 * w.sy - 0.4, profile: 'dome' })),
        ...lampDirs.map(d => makeObstacle(d, { name: 'lamp', r: 0.42, height: 1.4 })),
        ...leverDirs.map(d => makeObstacle(d, { name: 'switch', r: 0.14, height: 0.6 })));

    // the Glorps of the reveal stand everywhere except right on the lamps
    const crowd = makeCrowd().filter(g => !SWITCH_X.some(x => Math.hypot(g.x - x, g.z - LAMP_Z) < 1.0));

    game.secret = {
        C, M, base, standBase, inBase, leverDirs, lampDirs,
        doorDir: offsetDir(base, 0, DOOR_Z, R),
        outsideSpot: offsetDir(base, 0, DOOR_Z + 1.5, R),
        roomSpawn: at(0, ROOM_SPAWN_Z), exitPad: at(0, EXIT_PAD_Z),
        lamps: START_LAMPS.slice(),
        flash: [0, 0, 0, 0],
        levers: SWITCH_X.map(() => ({ on: false, anim: 0 })),
        hinted: false, solved: false, inRoom: false, visits: 0, exitArmed: false,
        t: 0, inside: false, placed: false, outside2: false, boarded: false, said: {},
        crowd, walls, clusters: makeClusters(), ring: makeRing(), eyes: makeEyes(),
    };
}

// pairs of eyes blinking in the dark around the walls of the room (the Glorps, before the lights come on)
function makeEyes() {
    const out = [];
    for (let i = 0; i < 16; i++) {
        const a = 25 + i * 21 + (i % 3) * 7;
        if (a > 155 && a < 205) continue;                 // not over the tunnel you came in by
        out.push({ a, r: 6.1 - (i % 2) * 0.5, h: 0.35 + (i * 7 % 5) * 0.32, phase: i * 1.37 });
    }
    return out;
}

// the Glorps inside: rows on rising rock ledges all around you (a gap behind you for the camera)
function makeCrowd() {
    const rows = [
        { r: 2.6, n: 10, h: 0.0 }, { r: 3.8, n: 14, h: 0.35 },
        { r: 5.0, n: 18, h: 0.8 }, { r: 6.2, n: 22, h: 1.3 },
    ];
    const out = [];
    let seed = 1;
    for (const [ri, row] of rows.entries()) {
        for (let i = 0; i < row.n; i++) {
            const a = (i + (ri % 2) * 0.5) / row.n * 360;
            if (ri < 2 && a > 140 && a < 220) continue;          // keep the view from behind you clear
            if (ri === 3 && (a < 22 || a > 338)) continue;       // the Elder Glorp sits here
            seed = (seed * 16807) % 2147483647;
            const rnd = (seed % 1000) / 1000;
            const x = row.r * Math.sin(radians(a)), z = row.r * Math.cos(radians(a));
            out.push({ x, z, h: row.h, s: 0.85 + 0.45 * rnd, phase: rnd * 6.28,
                       idleYaw: a + 180 + (rnd - 0.5) * 160, faceYaw: yawToward(x, z, 0, 0), ledge: row.h > 0 });
        }
    }
    return out;
}
function makeWalls() {
    const out = [];
    for (let i = 0; i < 26; i++) {
        const a = i / 26 * 360, k = (i * 7919) % 13 / 13;
        out.push({ a, r: 9.4 + 0.6 * k, sx: 2.2 + 0.6 * k, sy: 3.6 + 2.6 * ((i * 31) % 7 / 7), spin: i * 53 });
    }
    return out;
}
function makeClusters() {
    const out = [];
    for (let i = 0; i < 14; i++) {
        out.push({ a: (i + 0.5) / 14 * 360, r: 7.7, color: [CYAN, VIOLET, PINK][i % 3], size: 0.8 + 0.5 * ((i * 5) % 4) / 4,
                   on: T.reveal + (i * 5 % 14) / 14 * (T.revealEnd - T.reveal - 0.3) });
    }
    return out;
}
// the Glorps outside, around the spot where you get beamed up
function makeRing() {
    const out = [];
    for (let i = 0; i < 12; i++) {
        const a = -165 + i * 30 + (i % 2) * 8, r = 1.9 + (i % 3) * 0.45;
        const x = r * Math.sin(radians(a)), z = r * Math.cos(radians(a));
        out.push({ x, z, s: 0.8 + 0.1 * (i % 4), phase: i * 1.7, yaw: yawToward(x, z, 0, 0) });
    }
    return out;
}

// ---------------- update while exploring (the puzzle) ----------------
export function updateSecret(game, player, dt, input) {
    const S = game.secret;
    if (!S) return;
    for (let i = 0; i < 4; i++) {
        const l = S.levers[i];
        l.anim += ((l.on ? 1 : 0) - l.anim) * Math.min(1, dt * 12);
        S.flash[i] = Math.max(0, S.flash[i] - dt * 2.5);
    }
    if (S.solved) return;

    // ---- outside, on Planet 3: walk into the doorway ----
    if (player.planet === S.C) {
        const R = S.C.radius;
        const d = arcLen(player.up, S.base.dir, R);
        if (d < 8 && !S.hinted) {
            S.hinted = true;
            game.message = 'A dark cave... something is blinking inside.';
            game.messageTime = 4;
        }
        if (player.h < 0.8 && arcLen(player.up, S.doorDir, R) < 0.8) {
            enterRoom(game, player);
            return;
        }
        if (d < 6.5) game.prompt = 'A dark cave: walk into the doorway to go inside';
        return;
    }

    // ---- in the cave room ----
    if (!S.inRoom || player.planet !== S.M) return;
    const R = S.M.radius;
    const dPad = arcLen(player.up, S.exitPad, R);
    if (dPad > 1.0) S.exitArmed = true;                  // step off the pad once before it works
    if (S.exitArmed && dPad < 0.6 && player.onGround) {
        fadeTeleport(game, player, S.C, S.outsideSpot, S.base.az, () => {
            S.inRoom = false;
            game.message = 'Back outside on Planet 3.';
            game.messageTime = 2;
        });
        return;
    }

    let best = -1, bd = Infinity;
    S.leverDirs.forEach((dir, i) => {
        const dd = arcLen(player.up, dir, R);
        if (dd < bd) { bd = dd; best = i; }
    });
    if (bd < 0.9 && player.h < 0.5) {
        game.prompt = `Press <b>E</b> to flip switch ${best + 1}`;
        if (input.interact) {
            input.interact = false;               // used up: gameplay.js won't show "nothing to interact with"
            flipSwitch(game, best);
        }
    } else if (dPad < 1.5) {
        game.prompt = 'Exit: step on the glowing pad';
    } else {
        game.prompt = 'Light all <b>4 lamps</b>: each switch flips the lamps its cables lead to';
    }
    if (input.interact) { input.interact = false; game.message = 'Walk up to a switch to flip it.'; game.messageTime = 2; }
}

function enterRoom(game, player) {
    const S = game.secret;
    S.inRoom = true;
    S.exitArmed = false;
    S.visits++;
    fadeTeleport(game, player, S.M, S.roomSpawn, S.inBase.az, () => {
        if (S.visits === 1) {
            game.message = "It's pitch dark in here... four switches, four crystal lamps. And something is watching you.";
            game.messageTime = 5;
        }
    });
}

function flipSwitch(game, i) {
    const S = game.secret;
    S.levers[i].on = !S.levers[i].on;
    for (let j = i - 1; j <= i + 1; j++) {
        if (j < 0 || j > 3) continue;
        S.lamps[j] = !S.lamps[j];
        S.flash[j] = 1;
    }
    if (S.lamps.every(Boolean)) {
        // start the cutscene from the moment the room goes dark (the outside shot isn't needed any more)
        S.solved = true;
        S.t = T.fadeIn1;
        S.inside = true;
        game.phase = 'secret';
        game.message = 'All four lamps are lit... and then everything goes dark.';
        game.messageTime = 2.5;
    }
}

// ---------------- the cutscene ----------------
function sayOnce(game, key, text, seconds) {
    const S = game.secret;
    if (S.said[key]) return;
    S.said[key] = true;
    game.message = text;
    game.messageTime = seconds;
}

export function updateSecretCutscene(game, player, dt, input) {
    const S = game.secret;
    if (game.phase === 'secretWon') return;
    S.t += dt;
    // E (or a click) skips to the end
    if (input.interact && S.t > 1.5 && S.t < T.fadeIn3) {
        S.t = T.fadeIn3;
        stopZeep();
    }
    input.interact = false;
    const t = S.t;

    // fades to black between the shots (the CSS transition on #fadingScreen smooths them)
    const fade = document.getElementById('fadingScreen');
    const black = (t > T.fadeIn1 && t < T.inside + 0.05) || (t > T.fadeIn2 && t < T.outside + 0.05) || t > T.fadeIn3;
    if (fade) fade.style.opacity = black ? 1 : 0;

    // ---- shot 2: inside the cave ----
    if (!S.placed && t >= T.inside) {
        S.placed = true;
        S.inside = true;
        player.placeOn(S.M, S.inBase.dir, S.inBase.az);
        player.visible = true;
        game.snapCamera = true;
        // "Zeep Glorp!" on a loop while you're inside (not when the cutscene was skipped past this point)
        if (t < T.outside) playZeepLoop();
    }
    // fade the looping "Zeep Glorp!" out as the shot cuts to the saucer outside
    if (S.placed && !S.zeepDone && t > T.fadeIn2) {
        const z = zeepAudio();
        const v = 1 - (t - T.fadeIn2) / 0.7;
        if (!z || v <= 0) { stopZeep(); S.zeepDone = true; }
        else z.volume = v;
    }
    if (S.inside && !S.outside2) {
        if (t > T.reveal - 0.6) sayOnce(game, 'dark', '...hello?', 1.6);
        if (t > T.notice) sayOnce(game, 'notice', "It's... FULL of Glorps!!", 3);
        if (t > T.chant) sayOnce(game, 'chant', 'GLORP! GLORP! GLORP!', 2.5);
        if (t > T.beam) sayOnce(game, 'beam', "Wait, what's that light?!", 2.5);
        const k = smooth((t - T.rise) / (T.riseEnd - T.rise));
        player.h = 7 * k;
        spin(player, dt * 4 * k);
    }

    // ---- shot 3: outside, the saucer ----
    if (!S.outside2 && t >= T.outside) {
        S.outside2 = true;
        player.placeOn(S.C, S.standBase.dir, negate(S.standBase.az));
        player.visible = true;
        game.snapCamera = true;
    }
    if (S.outside2) {
        sayOnce(game, 'abduct', "You're being abducted by the Glorps!", 3);
        if (!S.boarded) {
            player.h = lerp(1.6, 6.0, smooth((t - T.outside) / (T.board - T.outside)));
            spin(player, dt * 3);
            if (t >= T.board) { S.boarded = true; player.visible = false; }
        }
        if (t > T.leave) sayOnce(game, 'bye', 'Bye bye, planet!', 2);
    }

    if (t >= T.end) {
        game.phase = 'secretWon';
        if (fade) fade.style.opacity = 0;
    }
}

function spin(player, a) {
    const side = cross(player.up, player.forward);
    player.forward = normalize(add(mult(Math.cos(a), player.forward), mult(Math.sin(a), side)));
}

const UFO_H = 6.8;
function ufoPos(S, t) {
    const u = Math.max(0, t - T.leave);
    return { h: UFO_H + 1.2 * u * u, x: 1.6 * u * u, tilt: -18 * Math.min(1, u * 1.5) };
}
function ufoWorld(S, t) {
    const p = ufoPos(S, t);
    return flatPt(S.C, S.standBase, p.x, p.h, 0);
}

// camera for the cutscene (camera.js uses eye/at directly when they're given)
export function secretCamera(game, player) {
    const S = game.secret;
    if (!S || game.phase !== 'secret') return null;
    const t = S.t;
    const cam = (eye, at, up) => ({ pos: at, up, forward: S.base.az, eye, at, perspective: true });

    if (!S.inside) {          // shot 1: the grotto lights up
        const k = t / T.inside;
        return cam(flatPt(S.C, S.base, lerp(3.2, 2.2, k), 2.6, lerp(9.8, 8.6, k)), flatPt(S.C, S.base, 0, 0.9, 2.0), S.base.dir);
    }
    if (!S.outside2) {        // shot 2: inside
        const B = S.inBase, M = S.M, up = B.dir;
        if (t < T.revealEnd) {
            const k = smooth((t - T.inside) / (T.revealEnd - T.inside));
            return cam(flatPt(M, B, 0.45, lerp(1.35, 2.5, k), lerp(-1.9, -4.4, k)), flatPt(M, B, 0, 1.0, lerp(1.5, 3.0, k)), up);
        }
        if (t < T.beam) {
            const a = radians(lerp(180, 330, smooth((t - T.revealEnd) / (T.beam - T.revealEnd))));
            return cam(flatPt(M, B, 5.4 * Math.sin(a), 4.6, 5.4 * Math.cos(a)), flatPt(M, B, 0, 0.8, 0), up);
        }
        return cam(flatPt(M, B, 1.6, 1.1, -2.8), add(player.position, mult(0.6, up)), up);
    }
    // shot 3: outside, watching the saucer
    const sb = S.standBase;
    const at = t < T.leave
        ? flatPt(S.C, sb, 0, lerp(2.2, 4.6, smooth((t - T.outside) / (T.board - T.outside))), -0.8)
        : ufoWorld(S, t);
    return cam(flatPt(S.C, sb, -3.4, 0.6, 6.4), at, sb.dir);
}

// lights for the puzzle (lamps glow on the cave) and the cutscene. main.js applies whatever is returned.
export function secretLighting(game, player) {
    const S = game.secret;
    if (!S) return null;
    const t = S.t;
    // the cave room while you're solving the puzzle: dark, lit by your helmet lamp and the crystal lamps
    if (game.phase !== 'secret' && S.inRoom && player.planet === S.M) {
        const lit = S.lamps.filter(Boolean).length / 4;
        return {
            light: add(player.position, mult(2.2, player.up)),
            color: [0.3, 0.29, 0.34],
            light2: flatPt(S.M, S.inBase, 0, 1.8, LAMP_Z - 0.6),
            color2: scaled(CYAN, 0.2 + 1.5 * lit),
            ambient: 0.25 + 0.3 * lit,
        };
    }
    if (game.phase === 'secret' && S.inside && !S.outside2) {
        const r = smooth((t - T.reveal) / (T.revealEnd - T.reveal));
        const beam = smooth((t - T.beam) / 0.6);
        return {
            light: flatPt(S.M, S.inBase, 0, 7, 0),
            color: scaled([0.55, 0.75, 1.0], 0.06 + 0.9 * r),
            light2: flatPt(S.M, S.inBase, 0, 2.0, 0),
            color2: add(vec3(...scaled(VIOLET, 0.15 + 1.3 * r)), vec3(...scaled([0.4, 1.0, 0.5], 1.2 * beam))),
            ambient: 0.15 + 0.65 * r,
        };
    }
    if (game.phase === 'secret' && S.outside2) {
        const beam = S.boarded ? 1 - smooth((t - T.board) / 0.6) : 1;
        return { light2: flatPt(S.C, S.standBase, 0, 2.5, 0), color2: scaled([0.5, 1.0, 0.6], 1.6 * beam) };
    }
    if (S.solved && player.planet === S.C) {
        return { light2: flatPt(S.C, S.base, 0, 1.2, DOOR_Z + 1.0), color2: scaled(CYAN, 1.5) };
    }
    return null;
}

// ---------------- drawing ----------------
const ROCK = (tex, c = [0.34, 0.27, 0.42]) => material({ diffuse: c, texture: tex, texScale: [2, 2], specular: [0.08, 0.08, 0.1] });
const METAL = material({ diffuse: [0.45, 0.47, 0.55], specular: [0.9, 0.9, 1.0], shininess: 60 });
const DARKMETAL = material({ diffuse: [0.18, 0.18, 0.22], specular: [0.5, 0.5, 0.6], shininess: 40 });

export function drawSecret(renderer, meshes, textures, stack, game, time) {
    const S = game.secret;
    if (!S) return;
    drawGrotto(renderer, meshes, textures, stack, game, time);
    const cutsceneInside = game.phase === 'secret' && S.inside && !S.outside2;
    if (S.inRoom || cutsceneInside) drawRoom(renderer, meshes, textures, stack, game, time, cutsceneInside);
    if (cutsceneInside) drawCrowd(renderer, meshes, textures, stack, game, time);
    if (game.phase === 'secret' && S.outside2) drawAbduction(renderer, meshes, textures, stack, game, time);
}

// outside on Planet 3: the mound with its dark doorway
function drawGrotto(renderer, meshes, textures, stack, game, time) {
    const S = game.secret, C = S.C, base = S.base;
    const glow = S.solved ? 1 : 0;

    stack.load(standFrame(C, base, 0, 0, -0.3));
    part(renderer, stack, meshes.rock, ROCK(textures.rock), 0, 0, 0, 2.4, 2.0, 2.4);
    for (const [x, z, s] of [[-2.1, -0.6, 0.9], [2.2, -0.2, 0.75], [1.0, -2.0, 1.0], [-1.3, 1.6, 0.55]]) {
        stack.load(standFrame(C, base, x, z, -0.15, x * 40));
        part(renderer, stack, meshes.rock, ROCK(textures.rock, [0.3, 0.24, 0.36]), 0, 0, 0, s, 0.8 * s, 1.1 * s);
    }

    // the doorway: dark (with eyes blinking in it) until the cave is lit, then it glows
    stack.load(standFrame(C, base, 0, 0, 0));
    const ENTRANCE = material({ diffuse: [0.02, 0.02, 0.03], ambient: [0, 0, 0], specular: [0, 0, 0],
                                emissive: scaled(CYAN, 0.9 * glow + 0.15 * glow * Math.sin(time * 6)) });
    part(renderer, stack, meshes.sphere, ENTRANCE, 0, 0.25, 2.12, 0.8, 0.75, 0.35);
    if (!S.solved) {
        const EYE = material({ diffuse: [1, 1, 1], emissive: [0.9, 0.95, 0.85] });
        [[-0.3, 0.32], [0.28, 0.12], [0.02, 0.55]].forEach(([ex, ey], k) => {
            const cyc = (time * 0.6 + k * 1.37) % 3.2;
            if (cyc > 1.8 || (cyc > 0.9 && cyc < 1.0)) return;      // closed / blinking
            for (const side of [-1, 1]) part(renderer, stack, meshes.sphere, EYE, ex + side * 0.05, ey, 2.12 + 0.3, 0.032, 0.04, 0.02);
        });
    }
}

// the cave room: walls, crystal clusters, the four lamps, switches and cables, the tunnel back out,
// and eyes in the dark. During the cutscene the switches and cables are hidden (the Glorps stand there).
function drawRoom(renderer, meshes, textures, stack, game, time, cutscene) {
    const S = game.secret, M = S.M, B = S.inBase, t = S.t;

    // cave walls
    const WALL = ROCK(textures.rock, [0.3, 0.24, 0.36]);
    for (const w of S.walls) {
        stack.load(standFrame(M, B, w.r * Math.sin(radians(w.a)), w.r * Math.cos(radians(w.a)), -0.4, w.spin));
        part(renderer, stack, meshes.rock, WALL, 0, w.sy * 0.45, 0, w.sx, w.sy, w.sx);
    }
    // crystal clusters on the walls: dark until the reveal, then each switches on at its own time
    for (const c of S.clusters) {
        const on = cutscene ? smooth((t - c.on) / 0.25) * (0.85 + 0.15 * Math.sin(time * 5 + c.a)) : 0;
        const mat = material({ diffuse: scaled(c.color, 0.3 + 0.7 * on), specular: [1, 1, 1], shininess: 80,
                               emissive: scaled(c.color, 0.85 * on) });
        stack.load(standFrame(M, B, c.r * Math.sin(radians(c.a)), c.r * Math.cos(radians(c.a)), 0, c.a + 180));
        for (const [rx, tilt, ang, h] of [[0, 8, 0, 1.6], [0.25, 28, 80, 1.0], [0.25, -30, 200, 1.1], [0.3, 35, 300, 0.7]]) {
            stack.push();
                stack.mul(rotateY(ang));
                stack.mul(translate(rx * c.size, 0, 0));
                stack.mul(rotateZ(tilt));
                stack.mul(scale(0.3 * c.size, h * c.size, 0.3 * c.size));
                renderer.draw(meshes.crystal, stack.top, mat);
            stack.pop();
        }
    }

    // the tunnel you came in by: faint daylight on the back wall, and the exit pad in front of it
    stack.load(standFrame(M, B, 0, MOUTH_Z, 0, 0));
    part(renderer, stack, meshes.sphere, material({ diffuse: [0.1, 0.12, 0.16], emissive: [0.32, 0.4, 0.55] }), 0, 0.9, 0, 1.2, 1.4, 0.35);
    if (!cutscene) {
        stack.load(standFrame(M, B, 0, EXIT_PAD_Z, 0));
        const p = 0.5 + 0.2 * Math.sin(time * 3);
        part(renderer, stack, meshes.sphere, material({ diffuse: [0.3, 0.4, 0.5], emissive: [0.25 * p, 0.45 * p, 0.6 * p] }), 0, 0, 0, 0.6, 0.03, 0.6);
    }

    // lamps: big crystals on rock pedestals
    for (let i = 0; i < 4; i++) {
        const lit = S.lamps[i], f = S.flash[i];
        const pulse = 0.55 + 0.15 * Math.sin(time * 3 + i);
        const CRYSTAL = lit
            ? material({ diffuse: CYAN, specular: [1, 1, 1], shininess: 80, emissive: scaled(CYAN, pulse + 0.6 * f) })
            : material({ diffuse: [0.2, 0.22, 0.3], specular: [0.6, 0.6, 0.7], shininess: 60, emissive: scaled(CYAN, 0.5 * f) });
        stack.load(standFrame(M, B, SWITCH_X[i], LAMP_Z, 0));
        part(renderer, stack, meshes.rock, ROCK(textures.rock, [0.28, 0.25, 0.3]), 0, 0.15, 0, 0.5, 0.35, 0.5);
        for (const [rx, tilt, ang, h] of [[0, 0, 0, 1.4], [0.18, 22, 70, 0.75], [0.18, -25, 230, 0.6]]) {
            stack.push();
                stack.mul(rotateY(ang));
                stack.mul(translate(rx, 0.38, 0));
                stack.mul(rotateZ(tilt));
                stack.mul(scale(0.3, h, 0.3));
                renderer.draw(meshes.crystal, stack.top, CRYSTAL);
            stack.pop();
        }
    }

    if (!cutscene) {
        // cables: switch i -> lamps i-1, i, i+1 (glowing when that lamp is on)
        for (let i = 0; i < 4; i++) {
            for (let j = Math.max(0, i - 1); j <= Math.min(3, i + 1); j++) {
                const CABLE = material({ diffuse: [0.1, 0.1, 0.12], specular: [0.2, 0.2, 0.2],
                                         emissive: S.lamps[j] ? scaled(CYAN, 0.45) : [0.02, 0.02, 0.03] });
                const x0 = SWITCH_X[i] + (j - i) * 0.1, z0 = LEVER_Z + 0.12, x1 = SWITCH_X[j] + (i - j) * 0.15, z1 = LAMP_Z - 0.45;
                const yaw = yawToward(x0, z0, x1, z1), len = Math.hypot(x1 - x0, z1 - z0);
                const N = 5;
                for (let k = 0; k < N; k++) {
                    const u = (k + 0.5) / N;
                    stack.load(standFrame(M, B, lerp(x0, x1, u), lerp(z0, z1, u), 0.02, yaw));
                    part(renderer, stack, meshes.cube, CABLE, 0, 0, 0, 0.06, 0.04, len / N + 0.03);
                }
            }
        }
        // switches: a base with a lever that tilts toward the lamps when ON (yaw 180: you face them from the front)
        for (let i = 0; i < 4; i++) {
            const l = S.levers[i];
            stack.load(standFrame(M, B, SWITCH_X[i], LEVER_Z, 0, 180));
            part(renderer, stack, meshes.cube, DARKMETAL, 0, 0.08, 0, 0.36, 0.16, 0.28);
            part(renderer, stack, meshes.cube, METAL, -0.14, 0.2, 0, 0.04, 0.14, 0.14);
            part(renderer, stack, meshes.cube, METAL, 0.14, 0.2, 0, 0.04, 0.14, 0.14);
            stack.push();
                stack.mul(translate(0, 0.2, 0));
                stack.mul(rotateX(lerp(35, -35, l.anim)));
                part(renderer, stack, meshes.cube, METAL, 0, 0.2, 0, 0.05, 0.4, 0.05);
                const KNOB = material({ diffuse: l.on ? [0.3, 1, 0.4] : [1, 0.3, 0.25], specular: [1, 1, 1], shininess: 60,
                                        emissive: l.on ? [0.1, 0.45, 0.12] : [0.35, 0.06, 0.05] });
                part(renderer, stack, meshes.sphere, KNOB, 0, 0.42, 0, 0.075, 0.075, 0.075);
            stack.pop();
        }
        // eyes blinking in the dark (the Glorps are watching...)
        const EYE = material({ diffuse: [1, 1, 1], emissive: [0.9, 0.95, 0.85] });
        for (const e of S.eyes) {
            const cyc = (time * 0.5 + e.phase) % 3.6;
            if (cyc > 2.0 || (cyc > 1.0 && cyc < 1.1)) continue;
            stack.load(standFrame(M, B, e.r * Math.sin(radians(e.a)), e.r * Math.cos(radians(e.a)), e.h, e.a + 180));
            for (const side of [-1, 1]) part(renderer, stack, meshes.sphere, EYE, side * 0.07, 0, 0, 0.045, 0.06, 0.03);
        }
    }
}

// the reveal: the Glorp crowd, the Elder Glorp and the tractor beam
function drawCrowd(renderer, meshes, textures, stack, game, time) {
    const S = game.secret, M = S.M, B = S.inBase, t = S.t;

    // the Glorps: idle and looking around in the dark, then they notice you (turn to face you),
    // hop excitedly, and finally all chant in sync
    const notice = smooth((t - T.notice + 0.4) / 0.7);
    const excited = t > T.notice + 0.5, chant = t > T.chant;
    const LEDGE = ROCK(textures.rock, [0.27, 0.22, 0.3]);
    for (const g of S.crowd) {
        if (g.ledge) {
            stack.load(standFrame(M, B, g.x, g.z, 0, g.faceYaw));
            part(renderer, stack, meshes.rock, LEDGE, 0, g.h / 2, 0, 0.75, g.h / 2 + 0.15, 0.75);
        }
        let dy = ((g.faceYaw - g.idleYaw) % 360 + 540) % 360 - 180;        // shortest turn
        const yaw = g.idleYaw + dy * notice + (notice < 1 ? 25 * Math.sin(time * 0.8 + g.phase) * (1 - notice) : 0);
        const frame = standFrame(M, B, g.x, g.z, g.h + (g.ledge ? 0.12 : 0), yaw);
        if (chant) hopGlorp(renderer, meshes, stack, frame, g.s, time, 0.45, 7, 0);
        else if (excited) hopGlorp(renderer, meshes, stack, frame, g.s, time, 0.3, 5.5, g.phase);
        else hopGlorp(renderer, meshes, stack, frame, g.s, time, 0.0, 1, g.phase);
    }
    // the Elder Glorp on a throne, wearing a very fancy hat
    stack.load(standFrame(M, B, 0, 6.4, 0, 180));
    part(renderer, stack, meshes.rock, LEDGE, 0, 0.5, 0, 1.2, 0.75, 1.1);
    const elder = standFrame(M, B, 0, 6.4, 1.15, 180);
    hopGlorp(renderer, meshes, stack, elder, 2.4, time, chant ? 0.25 : 0, 3.5, 0);
    stack.load(elder);
    stack.mul(translate(0, (chant ? 0.25 * Math.abs(Math.sin(time * 3.5)) : 0) + 2.4 * 0.62, 0));
    stack.mul(scale(2.4 * 1.1, 2.4 * 1.1, 2.4 * 1.1));
    drawTopHat(renderer, meshes, stack);

    // tractor beam from far above, with sparkles rising in it
    const beam = smooth((t - T.beam) / 0.6);
    if (beam > 0) {
        const f = standFrame(M, B, 0, 0, 0);
        drawGlow(renderer, meshes.volcano, mult(f, scale(1.4, 16, 1.4)), scaled([0.16, 0.38, 0.22], beam));
        drawGlow(renderer, meshes.cylinder, mult(f, scale(0.55, 16, 0.55)), scaled([0.12, 0.3, 0.16], beam));
        drawSparkles(renderer, meshes, f, time, 10, 1.0, beam);
    }
}

function drawSparkles(renderer, meshes, frame, time, height, radius, k) {
    for (let i = 0; i < 18; i++) {
        const y = (time * 1.6 + i * 0.61) % height;
        const a = i * 2.4 + time * 0.7, r = radius * (0.3 + 0.7 * ((i * 37) % 10) / 10);
        const m = mult(frame, mult(translate(r * Math.cos(a), y, r * Math.sin(a)), scale(0.05, 0.05, 0.05)));
        drawGlow(renderer, meshes.sphere, m, scaled([0.6, 1.0, 0.7], k));
    }
}

function drawAbduction(renderer, meshes, textures, stack, game, time) {
    const S = game.secret, C = S.C, sb = S.standBase, t = S.t;

    // Glorps that followed you out, hopping and cheering
    for (const g of S.ring) {
        hopGlorp(renderer, meshes, stack, standFrame(C, sb, g.x, g.z, 0, g.yaw), g.s, time, 0.35, 6, g.phase);
    }

    // the saucer: hull + rim + glass dome with a Glorp pilot + blinking rim lights (a hierarchy:
    // everything is drawn relative to the saucer's frame, which moves and tilts as it flies away)
    const p = ufoPos(S, t);
    const frame = mult(frameAt(flatPt(C, sb, p.x, p.h, 0), sb.dir, sb.az), rotateZ(p.tilt));
    const beamOn = S.boarded ? 1 - smooth((t - T.board) / 0.6) : smooth((t - T.outside + 0.3) / 0.5);
    stack.load(frame);
    stack.mul(rotateY(time * 40));                            // the saucer spins slowly
    part(renderer, stack, meshes.sphere, METAL, 0, 0, 0, 2.0, 0.42, 2.0);
    part(renderer, stack, meshes.sphere, DARKMETAL, 0, -0.02, 0, 2.35, 0.14, 2.35);
    part(renderer, stack, meshes.sphere, material({ diffuse: [0.3, 0.6, 0.35], emissive: scaled([0.4, 1.0, 0.5], 0.3 + 0.7 * beamOn) }),
         0, -0.32, 0, 0.8, 0.16, 0.8);
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * 2 * Math.PI;
        const on = (Math.floor(time * 6) + i) % 3 === 0;
        const c = [CYAN, PINK, [0.4, 1.0, 0.5]][i % 3];
        part(renderer, stack, meshes.sphere, material({ diffuse: c, emissive: scaled(c, on ? 1 : 0.25) }),
             2.18 * Math.cos(a), 0.02, 2.18 * Math.sin(a), 0.13, 0.13, 0.13);
    }
    stack.push();
        stack.mul(translate(0, 0.3, 0));
        stack.mul(rotateY(-time * 40 + 180));               // the pilot keeps looking at the camera side
        stack.mul(scale(1.15, 1.15, 1.15));
        drawPet(renderer, meshes, stack, time, 0);
    stack.pop();
    drawGlow(renderer, meshes.sphere, mult(stack.top, mult(translate(0, 0.3, 0), scale(0.95, 0.9, 0.95))), [0.07, 0.13, 0.18]);

    // tractor beam down to the ground
    if (beamOn > 0) {
        const ground = standFrame(C, sb, 0, 0, 0);
        const H = p.h - 0.35;
        drawGlow(renderer, meshes.volcano, mult(ground, scale(1.6, H, 1.6)), scaled([0.16, 0.4, 0.22], beamOn));
        drawGlow(renderer, meshes.cylinder, mult(ground, scale(0.6, H, 0.6)), scaled([0.12, 0.3, 0.16], beamOn));
        drawSparkles(renderer, meshes, ground, time, H, 1.1, beamOn);
    }
}
