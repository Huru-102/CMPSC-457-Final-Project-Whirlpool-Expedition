// signs.js
// Travel hints: when you walk up to something that takes you to another planet (the volcano, a steam
// vent, the temple door), a banner pops up at the top of the screen saying where it goes.
// (These used to be wooden signposts in the world; now they're a HUD popup, shown by ui.js.)

// A hint shows while you're on `planet` within `range` (distance along the ground) of `dir`.
export function makeTravelHint(planet, dir, range, title, detail) {
    return { planet, dir, range, title, detail };
}

// The hint for where the player is standing, or null.
export function currentTravelHint(hints, player) {
    let best = null, bestD = Infinity;
    for (const h of hints) {
        if (h.planet !== player.planet) continue;
        const d = Math.acos(Math.max(-1, Math.min(1, dot(player.up, h.dir)))) * h.planet.radius;
        if (d < h.range && d < bestD) { best = h; bestD = d; }
    }
    return best;
}
