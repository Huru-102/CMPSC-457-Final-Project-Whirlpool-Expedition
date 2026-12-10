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

// narration: [start time, line, delivery]. Delivery = how the narrator says it: rate (speed) and pitch.
// The times are when each line *may* start: if the narrator is still talking, the cutscene slows down
// (slow motion) until the previous line is finished, so no line is ever cut off or skipped.
const LINES = [
    [0.4,  'Beyond the known stars... lies the Whirlpool. Three worlds no one has ever charted.',
           { rate: 0.88, pitch: 0.9 }],                                   // calm, mysterious
    [5.7,  'Warning! Meteor strike!', { rate: 1.12, pitch: 1.05 }],      // alarm
    [7.2,  'The blast tears three parts off your ship!', { rate: 1.04, pitch: 0.95 }],  // urgent
    [10.4, 'With no power... you fall toward the nearest planet.', { rate: 0.84, pitch: 0.82 }],   // grave
    [15.6, 'You survived. Now find the three lost parts, fix your ship... and escape the Whirlpool.',
           { rate: 0.92, pitch: 0.95 }],                                  // hopeful
];

// Recorded narration (optional): put one audio file per line in prototype/Audio/narration/ and list them here,
// e.g. ['Audio/narration/line1.mp3', ..., 'Audio/narration/line5.mp3']. Listed files play instead of the
// browser's voice (the subtitles stay the same). Empty = use the browser's text-to-speech.
const RECORDED = [];
const recorded = RECORDED.map(src => { const a = new Audio(src); a.preload = 'auto'; return a; });

let narratorOn = true;
export function setNarrator(on) { narratorOn = on; if (!on) stopNarrator(); }
export function stopNarrator() {
    stopSiren(0.15);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    for (const a of recorded) { a.pause(); a.currentTime = 0; }
    live.clear();
}

// Is the narrator still talking? `live` holds the pieces being spoken (holding on to them also stops
// Chrome from garbage-collecting an utterance mid-sentence, which can skip its end event).
// `busyUntil` is a safety limit in case a browser never reports that a piece finished.
const live = new Set();
let busyUntil = 0;
function narratorBusy() {
    if (!narratorOn) return false;
    if (recorded.some(a => !a.paused && !a.ended)) return true;
    return live.size > 0 && performance.now() < busyUntil;
}

// The most natural voice this browser has. Best: Microsoft Edge's "Natural" (neural) voices, which sound
// like a real narrator. Then voices installed on the computer (e.g. Microsoft George on Windows). Last:
// Chrome's online "Google" voices, which can go silent if the connection hiccups.
function pickVoice() {
    const voices = window.speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    const natural = voices.filter(v => /natural|neural/i.test(v.name));
    const local = voices.filter(v => v.localService);
    const male = /ryan|thomas|guy|christopher|andrew|brian|davis|eric|roger|steffan|george|daniel|david|male/i;
    const pick = (list) => list.find(v => /en-GB/i.test(v.lang) && male.test(v.name))
                        || list.find(v => /en-US/i.test(v.lang) && male.test(v.name))
                        || list.find(v => /en-GB/i.test(v.lang)) || list[0];
    return pick(natural) || pick(local) || pick(voices) || null;
}
if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = () => {};   // makes Chrome load its voice list early

function speakLine(i) {
    if (!narratorOn) return;
    const [, text, d] = LINES[i];
    if (recorded[i]) {                                   // a recorded clip for this line
        recorded[i].currentTime = 0;
        recorded[i].play().catch(e => console.warn('Narration clip error:', e.message));
        return;
    }
    if (!window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    synth.resume();
    const voice = pickVoice();
    // Say it in pieces split at the punctuation: each piece is its own utterance, so there's a short dramatic
    // pause between them, and the pitch starts a little higher and falls on the last piece, like a sentence.
    const pieces = text.split(/(?<=\.\.\.|[.!?:])\s+/).filter(Boolean);
    pieces.forEach((piece, k) => {
        const u = new SpeechSynthesisUtterance(piece);
        u.voice = voice;
        u.rate = d.rate;
        u.pitch = d.pitch + (k === 0 ? 0.05 : 0) - (k === pieces.length - 1 && pieces.length > 1 ? 0.05 : 0);
        u.volume = 1;
        u.onend = () => live.delete(u);
        u.onerror = (e) => { live.delete(u); console.warn('Narrator voice error:', e.error, '| voice:', voice ? voice.name : 'default'); };
        live.add(u);
        synth.speak(u);
    });
    // safety limit: about 0.45 s per word at normal speed, plus the pauses, plus a little slack
    const words = text.split(/\s+/).length;
    busyUntil = Math.max(busyUntil, performance.now()) + 1000 * (words * 0.45 / d.rate + pieces.length * 0.4 + 1.5);
}

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------- the alarm siren (Web Audio, no sound file needed) ----------------
// A sawtooth tone whose pitch is swept up and down by a slow sine wave (an LFO: low-frequency oscillator),
// 500 -> 1200 Hz about once a second: the classic "wailing" alarm. A low-pass filter takes the harsh edge
// off, and the volume fades in and out so it doesn't click.
let audioCtx = null, siren = null;
function getAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}
function startSiren() {
    const ctx = getAudio();
    if (!ctx || siren) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 850;                       // center pitch
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.9;                       // about one wail per second
    const sweep = ctx.createGain();
    sweep.gain.value = 350;                          // +-350 Hz around the center
    lfo.connect(sweep).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(0.07, now + 0.3);   // quiet enough to hear the narrator over it
    osc.connect(filter).connect(volume).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    siren = { osc, lfo, volume };
}
// The crash on landing: a deep thump (a sine wave dropping from 120 Hz to 35 Hz) plus a burst of
// rumbling noise (random samples through a low-pass filter), both fading out over about a second.
function playCrash() {
    const ctx = getAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(ctx.destination);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(120, now);
    thump.frequency.exponentialRampToValueAtTime(35, now + 0.6);
    const thumpVol = ctx.createGain();
    thumpVol.gain.setValueAtTime(0.9, now);
    thumpVol.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    thump.connect(thumpVol).connect(out);
    thump.start(now);
    thump.stop(now + 1.0);

    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);   // fades out
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(200, now + 1.0);   // bright crunch -> low rumble
    const noiseVol = ctx.createGain();
    noiseVol.gain.value = 0.5;
    noise.connect(lp).connect(noiseVol).connect(out);
    noise.start(now);
}

function stopSiren(fade) {
    if (!siren || !audioCtx) return;
    const s = siren, now = audioCtx.currentTime;
    siren = null;
    s.volume.gain.cancelScheduledValues(now);
    s.volume.gain.setValueAtTime(s.volume.gain.value, now);
    s.volume.gain.linearRampToValueAtTime(0, now + fade);
    s.osc.stop(now + fade + 0.05);
    s.lfo.stop(now + fade + 0.05);
}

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
    getAudio();         // browsers only allow sound after a click: create the audio context now (Play was clicked)
    if (narratorOn && window.speechSynthesis) {
        window.speechSynthesis.resume();
        window.speechSynthesis.getVoices();
    }
    const music = document.getElementById('audiopapkin-ambient-soundscapes-003-space-atmosphere-303242');
    if (music && music.paused) music.play().catch(() => {});
    if (!playIntro) { finishIntro(game, player); return; }
    game.phase = 'intro';
    I.t = 0;
    player.visible = false;
}

function finishIntro(game, player) {
    const I = game.intro;
    // (no stopNarrator here: when the intro ends on its own the last line is allowed to finish;
    //  skipping stops the voice in updateIntro, and startIntro stops it before starting)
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
    if (input.introSkip) { input.introSkip = false; I.skipped = true; stopNarrator(); finishIntro(game, player); return; }
    input.interact = false;

    // The cutscene waits for the narrator: when the next line is due (or the intro is about to end) but the
    // previous line is still being spoken, time runs in slow motion until the narrator is done.
    const nextAt = I.said < LINES.length ? LINES[I.said][0] : END;
    const waiting = I.t + dt >= nextAt && narratorBusy();
    I.t += waiting ? dt * 0.15 : dt;
    const t = I.t;

    // narrator + subtitles: start the next line once it's due and the narrator is free
    if (I.said < LINES.length && t >= LINES[I.said][0] && !narratorBusy()) {
        I.subtitle = LINES[I.said][1];
        I.subtitleTime = 3;
        speakLine(I.said);
        if (I.said === 1 && t < CRASH) startSiren();    // the siren starts with "Warning! Meteor strike!"
        I.said++;
    }
    I.subtitleTime -= dt;
    if (I.subtitleTime <= 0 && !narratorBusy()) I.subtitle = '';    // subtitles stay while it's being said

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
            // impact: switch to the crashed wreck, dust burst, white flash, crash sound
            playCrash();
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
    // the siren (started with the warning line) wails until the crash, then fades out
    if (t >= CRASH) stopSiren(1.2);

    // you jump out of the wreck: an arc from the cockpit down to the ground beside the ship
    if (t >= PLAYER_OUT) {
        const k = smooth((t - PLAYER_OUT) / 1.0);
        const up = normalize(add(mult(1 - k, I.U), mult(k, I.world.landingDir)));
        player.placeOn(I.world.A, up, I.world.awayDir);
        player.h = 0.9 * (1 - k) + 1.2 * Math.sin(Math.PI * k);
        player.visible = true;
    }

    if (t >= END && I.said >= LINES.length) finishIntro(game, player);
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
