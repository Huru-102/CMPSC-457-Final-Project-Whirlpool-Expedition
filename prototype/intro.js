// intro.js
// Title screen + opening cutscene with a narrator.
//   'title' phase: a slow orbit around Planet 1 behind the title screen (index.html #title-screen).
//   'intro' phase (~22 s, Esc / E / Space / Skip skips it):
//     1. Your ship cruises toward the Whirlpool system (chase camera).
//     2. Meteor strike! Alarms, the ship shakes, and the fuel cell, thruster core and a wing panel are torn
//        off and fly away toward the other planets.
//     3. Trailing smoke, the ship spirals down and crashes on Planet 1 (ground camera, dust burst, flash).
//     4. You jump out of the wreck; the camera glides into the normal game view.
// The narrator uses the browser's built-in text-to-speech (speechSynthesis), with subtitles on screen.
// The ship flies along a quadratic Bezier curve; its frame comes from the curve's tangent (frameAt), and
// drawShip in gameplay.js draws the same hierarchical ship model there (game.intro.ship).

import { frameAt, material } from './renderer.js';
import { drawShipPart } from './items.js';

const END = 22.0;           // length of the intro
const HIT = 6.0;            // meteor hits the ship
const CRASH = 13.0;         // ship hits the ground
const PLAYER_OUT = 15.6;    // you jump out of the wreck
const BLEND = 19.5;         // camera starts gliding into the game view

// narration: [start time, line]. Kept short so each one finishes before the next starts.
const LINES = [
    [0.5,  'Beyond the known stars lies the Whirlpool: three worlds no one has ever charted.'],
    [5.7,  'Warning! Meteor strike!'],
    [7.2,  'The blast tears three parts off your ship!'],
    [10.4, 'With no power, you fall toward the nearest planet...'],
    [15.6, 'You survived! Find the three lost parts, fix your ship, and escape the Whirlpool.'],
];

let narratorOn = true;
export function setNarrator(on) { narratorOn = on; if (!on) stopNarrator(); }
export function stopNarrator() { if (window.speechSynthesis) window.speechSynthesis.cancel(); }

function speak(text) {
    if (!narratorOn || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    // a calm English voice if there is one (names differ between Windows / Mac / Chrome)
    u.voice = voices.find(v => /en-GB/i.test(v.lang) && /male|daniel|george|ryan/i.test(v.name))
           || voices.find(v => /en-GB/i.test(v.lang))
           || voices.find(v => /^en/i.test(v.lang)) || null;
    u.rate = 0.95; u.pitch = 0.85; u.volume = 1;
    window.speechSynthesis.speak(u);
}

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------- setup / start ----------------
// world: { A, B, C, shipDir, shipFwd, landingDir, awayDir } from gameplay.js
export function setupIntro(game, world) {
    const U = world.shipDir, F = world.shipFwd, S = cross(U, F);
    const A = world.A;
    const C0 = add(A.center, mult(A.radius, U));            // crash point on the surface
    const at = (f, u, s) => add(C0, add(mult(f, F), add(mult(u, U), mult(s, S))));
    game.intro = {
        world, U, F, S, C0, at,
        // flight path (quadratic Bezier): from far out in space, curving down onto the crash point
        p0: at(-70, 34, 10), p1: at(-22, 16, 4), p2: C0,
        t: 0, said: 0, hideWreck: true, ship: null,
        pieces: [], smoke: [], dust: [], meteors: makeMeteors(),
        flash: 0, alarm: 0, subtitle: '', subtitleTime: 0, skipped: false,
    };
    game.phase = 'title';
    game.messageTime = 0;
}

export function startIntro(game, player, playIntro) {
    const I = game.intro;
    stopNarrator();
    const music = document.getElementById('audiopapkin-ambient-soundscapes-003-space-atmosphere-303242');
    if (music && music.paused) music.play().catch(() => {});
    if (!playIntro) { finishIntro(game, player); return; }
    game.phase = 'intro';
    I.t = 0;
    player.visible = false;
}

function finishIntro(game, player) {
    const I = game.intro;
    stopNarrator();
    I.hideWreck = false; I.ship = null; I.flash = 0; I.alarm = 0; I.subtitle = '';
    player.placeOn(I.world.A, I.world.landingDir, I.world.awayDir);
    player.visible = true;
    game.phase = 'explore';
    game.totalTime = 0;
    game.message = 'Your ship crashed! Find the 3 missing ship parts and bring them back.';
    game.messageTime = 5;
}

function makeMeteors() {
    // [time it passes the ship, sideways offset, up offset, size]; the one with offset 0 is the one that hits
    return [[4.6, 7, 3, 0.5], [5.2, -6, -2, 0.7], [5.6, 4, -4, 0.45], [HIT, 0, 0, 0.6], [6.6, -5, 4, 0.5]]
        .map(([t, s, u, size]) => ({ t, s, u, size }));
}

// ---------------- the flight path ----------------
function bezier(I, u) {
    const a = mult((1 - u) * (1 - u), I.p0), b = mult(2 * (1 - u) * u, I.p1), c = mult(u * u, I.p2);
    return add(a, add(b, c));
}
function flightU(t) { return Math.pow(Math.max(0, Math.min(1, t / CRASH)), 1.5); }     // speeds up as it falls
function shipPose(I, t) {
    const u = flightU(t);
    const pos = bezier(I, u), ahead = bezier(I, Math.min(1, u + 0.01));
    let fwd = normalize(subtract(ahead, pos));
    if (u >= 0.999) fwd = normalize(subtract(I.p2, I.p1));
    const up = normalize(subtract(I.U, mult(dot(I.U, fwd), fwd)));
    return { pos, fwd, up };
}

// ---------------- update ----------------
export function updateIntro(game, player, dt, input) {
    const I = game.intro;
    if (game.phase === 'title') { I.t += dt; input.interact = false; return; }
    if (input.introSkip) { input.introSkip = false; I.skipped = true; finishIntro(game, player); return; }
    input.interact = false;
    I.t += dt;
    const t = I.t;

    // narrator + subtitles
    while (I.said < LINES.length && t >= LINES[I.said][0]) {
        I.subtitle = LINES[I.said][1];
        I.subtitleTime = I.said + 1 < LINES.length ? LINES[I.said + 1][0] - t : 6;
        speak(LINES[I.said][1]);
        I.said++;
    }
    I.subtitleTime -= dt;
    if (I.subtitleTime <= 0) I.subtitle = '';

    // the ship
    if (t < CRASH) {
        const pose = shipPose(I, t);
        const hit = t >= HIT;
        const roll = hit ? Math.pow(t - HIT, 1.6) * 55 : 3 * Math.sin(t * 1.3);
        const shake = hit ? 0.06 * Math.sin(t * 57) : 0;
        I.ship = {
            frame: mult(frameAt(add(pose.pos, mult(shake, pose.up)), pose.up, pose.fwd), mult(rotateZ(roll), translate(0, -0.45, 0))),
            has: { fuel: !hit, engine: !hit, wing: !hit },
            condition: hit ? 0.25 : 1,
            flame: hit ? 0 : 0.6 + 0.3 * Math.sin(t * 30),
        };
        I.shipPos = pose.pos; I.shipFwd = pose.fwd; I.shipUp = pose.up;
        // smoke trail after the hit
        if (hit && Math.random() < dt * 30) {
            I.smoke.push({ pos: add(pose.pos, mult(-1.2, pose.fwd)), life: 1.2, size: 0.12 + 0.1 * Math.random() });
        }
    } else {
        if (I.ship) {
            // impact: switch to the crashed wreck, dust burst, white flash
            I.ship = null; I.hideWreck = false; I.flash = 1;
            for (let i = 0; i < 40; i++) {
                const a = Math.random() * Math.PI * 2, sp = 2 + 3 * Math.random();
                const v = add(mult(sp * Math.cos(a), I.F), add(mult(sp * Math.sin(a), I.S), mult(1 + 3 * Math.random(), I.U)));
                I.dust.push({ pos: add(I.C0, mult(0.3, I.U)), vel: v, life: 1.5 + Math.random(), size: 0.3 + 0.3 * Math.random() });
            }
        }
    }

    // the three parts flying off after the hit
    if (t >= HIT + 0.25 && I.pieces.length === 0 && I.shipPos) {
        const to = [I.world.B.center, I.world.C.center, add(I.shipPos, mult(30, I.S))];
        ['fuel', 'engine', 'wing'].forEach((id, k) => {
            const dir = normalize(add(normalize(subtract(to[k], I.shipPos)), mult(0.3, I.shipUp)));
            I.pieces.push({ id, pos: I.shipPos, vel: add(mult(3.2, dir), mult(1.8, I.shipFwd)), spin: Math.random() * 360,
                            color: game.parts.find(p => p.id === id).color });
        });
    }
    for (const p of I.pieces) { p.pos = add(p.pos, mult(dt, p.vel)); p.spin += dt * 400; }
    for (const s of I.smoke) { s.life -= dt; s.size += dt * 0.35; }
    I.smoke = I.smoke.filter(s => s.life > 0);
    for (const d of I.dust) { d.pos = add(d.pos, mult(dt, d.vel)); d.vel = mult(1 - 1.8 * dt, d.vel); d.life -= dt; }
    I.dust = I.dust.filter(d => d.life > 0);
    I.flash = Math.max(0, I.flash - dt * 1.6);
    I.alarm = t > HIT - 0.2 && t < CRASH ? 0.5 + 0.5 * Math.sin(t * 9) : Math.max(0, I.alarm - dt * 2);

    // you jump out of the wreck: an arc from the cockpit down to the ground beside the ship
    if (t >= PLAYER_OUT) {
        const k = smooth((t - PLAYER_OUT) / 1.0);
        const up = normalize(add(mult(1 - k, I.U), mult(k, I.world.landingDir)));
        player.placeOn(I.world.A, up, I.world.awayDir);
        player.h = 0.9 * (1 - k) + 1.2 * Math.sin(Math.PI * k);
        player.visible = true;
    }

    if (t >= END) finishIntro(game, player);
}

// ---------------- camera ----------------
export function introCamera(game, player) {
    const I = game.intro;
    if (!I) return null;
    if (game.phase === 'title') {
        // slow orbit around Planet 1 behind the title screen
        const a = I.t * 0.08, A = I.world.A;
        const eye = add(A.center, vec3(24 * Math.cos(a), 9, 24 * Math.sin(a)));
        return { pos: A.center, up: vec3(0, 1, 0), forward: vec3(1, 0, 0), eye, at: add(A.center, vec3(0, 2, 0)), perspective: true };
    }
    if (game.phase !== 'intro') return null;
    const t = I.t;
    const cam = (eye, at, up) => ({ pos: at, up, forward: I.F, eye, at, perspective: true });
    if (t < HIT - 0.4 && I.shipPos) {                  // 1: alongside the ship
        const p = I.shipPos, f = I.shipFwd, u = I.shipUp, s = cross(u, f);
        return cam(add(p, add(mult(5.5, s), add(mult(1.4, u), mult(-4.5, f)))), add(p, mult(3, f)), u);
    }
    if (t < 9.6 && I.shipPos) {                        // 2: close behind, shaking
        const p = I.shipPos, f = I.shipFwd, u = I.shipUp, s = cross(u, f);
        const sh = t > HIT ? 0.25 * Math.sin(t * 43) : 0;
        return cam(add(p, add(mult(-3.2, f), add(mult(2.2 + sh, u), mult(4.2 + sh, s)))), add(p, mult(1.0, f)), u);
    }
    if (t < BLEND) {                                   // 3: on the ground, watching it come down
        const shake = t > CRASH && t < CRASH + 0.8 ? 0.35 * (CRASH + 0.8 - t) * Math.sin(t * 70) : 0;
        const eye = add(I.at(6.0, 2.4 + shake, 6.5), mult(shake, I.S));
        const at = t < CRASH && I.shipPos ? I.shipPos : add(I.C0, mult(0.8, I.U));
        return cam(eye, at, I.U);
    }
    return null;                                       // 4: glide into the normal game camera
}

// keep the crash site lit (the sun orbits, so it could be on the far side)
export function introLighting(game) {
    const I = game.intro;
    if (!I || (game.phase !== 'intro' && game.phase !== 'title')) return null;
    return { light: I.at(20, 40, 10) };
}

// ---------------- drawing ----------------
const ROCK = material({ diffuse: [0.35, 0.28, 0.25], specular: [0.1, 0.1, 0.1] });
function glow(renderer, mesh, model, color) {
    const gl = renderer.gl;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    renderer.draw(mesh, model, material({ ambient: [0, 0, 0], diffuse: [0, 0, 0], specular: [0, 0, 0], emissive: color }));
    gl.depthMask(true); gl.disable(gl.BLEND);
}
const at3 = (p, s) => mult(translate(p[0], p[1], p[2]), scale(s, s, s));

export function drawIntro(renderer, meshes, textures, stack, game, time) {
    const I = game.intro;
    if (!I || game.phase !== 'intro') return;
    const t = I.t;

    // meteors: streak past the ship (one of them hits it at HIT)
    if (I.shipPos) {
        for (const m of I.meteors) {
            const k = (t - m.t) / 1.2;                   // -1..1 around the moment it passes
            if (k < -1 || k > 0.05) continue;
            const s = cross(I.shipUp, I.shipFwd);
            const target = add(I.shipPos, add(mult(m.s, s), mult(m.u, I.shipUp)));
            const from = normalize(add(mult(-0.6, I.shipFwd), add(mult(0.8, s), mult(0.5, I.shipUp))));
            const pos = add(target, mult(-k * 18, from));
            renderer.draw(meshes.rock, mult(at3(pos, m.size), rotateX(time * 200)), ROCK);
            for (let i = 1; i <= 5; i++) glow(renderer, meshes.sphere, at3(add(pos, mult(i * 0.5 * m.size * 2, from)), m.size * (1 - i * 0.15)),
                                              [0.9 / i, 0.4 / i, 0.1 / i]);
        }
        // the impact fireball
        const f = (t - HIT) / 0.6;
        if (f > 0 && f < 1) glow(renderer, meshes.sphere, at3(I.shipPos, 0.6 + 1.4 * f), [1.2 * (1 - f), 0.6 * (1 - f), 0.15 * (1 - f)]);
    }

    // parts flying off, spinning
    for (const p of I.pieces) {
        if (t > CRASH) break;
        stack.load(mult(frameAt(p.pos, I.U, I.F), mult(rotateY(p.spin), rotateX(p.spin * 0.7))));
        stack.mul(scale(1.4, 1.4, 1.4));
        drawShipPart(renderer, meshes, stack, p.id, p.color, time);
    }

    // smoke trail and crash dust
    for (const s of I.smoke) renderer.draw(meshes.sphere, at3(s.pos, s.size * Math.min(1, s.life * 1.5)),
        material({ diffuse: [0.25, 0.24, 0.24], ambient: [0.2, 0.2, 0.2], specular: [0, 0, 0] }));
    for (const d of I.dust) renderer.draw(meshes.sphere, at3(d.pos, d.size * Math.min(1, d.life)),
        material({ diffuse: [0.55, 0.45, 0.35], specular: [0, 0, 0] }));
    // engine fire on the falling ship
    if (I.ship && t > HIT) glow(renderer, meshes.sphere, at3(add(I.shipPos, mult(-1.3, I.shipFwd)), 0.5 + 0.15 * Math.sin(time * 30)), [0.9, 0.35, 0.05]);
}
