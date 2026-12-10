// Speedrun leaderboard: the fastest times for each ending, saved in this browser (localStorage).
//   - "Fastest escapes": the normal ending (repair the ship and fly away)
//   - "Fastest secret endings": abducted by the Glorps (secret.js)
// The time is the in-game stopwatch (game.totalTime), which starts when you take control after the intro.
// When a run ends, the end screen asks for a name (if the time makes the top 10) and shows the board.
// The title screen has a Leaderboard button that shows both boards.

const KEY = 'whirlpool-leaderboard-v1';
const NAME_KEY = 'whirlpool-runner-name';
const MAX = 10;
const CATS = {
    escape: { box: 'lb-escape', title: 'Fastest escapes', phase: 'won' },
    secret: { box: 'lb-secret', title: 'Fastest secret endings', phase: 'secretWon' },
};

function load() {
    try {
        const d = JSON.parse(localStorage.getItem(KEY));
        if (d && typeof d === 'object') return {
            escape: Array.isArray(d.escape) ? d.escape : [],
            secret: Array.isArray(d.secret) ? d.secret : [],
        };
    } catch (e) { /* no storage or bad data: start empty */ }
    return { escape: [], secret: [] };
}
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* storage off */ } }

// 42.3s, or 2:05.3 once it's over a minute
export function formatTime(t) {
    const m = Math.floor(t / 60), s = t - 60 * m;
    return m > 0 ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)}s`;
}
// names are typed by players, so escape them before putting them in the page
function esc(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function listHTML(runs, highlight) {
    if (!runs.length) return '<p class="lb-empty">No runs yet. Be the first!</p>';
    return '<ol class="lb-list">' + runs.map((r, i) =>
        `<li class="${i === highlight ? 'lb-you' : ''}"><span class="lb-time">${formatTime(r.time)}</span>${esc(r.name)}</li>`).join('') + '</ol>';
}
const makesBoard = (runs, t) => runs.length < MAX || t < runs[runs.length - 1].time;

// end screen: your time, a name box (if it makes the top 10), and the board
function showResult(cat, time) {
    const box = document.getElementById(CATS[cat].box);
    if (!box) return;
    const runs = load()[cat];
    let lastName = '';
    try { lastName = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* storage off */ }
    const places = makesBoard(runs, time);
    box.innerHTML = `<h3>${CATS[cat].title}</h3>` +
        (places
            ? `<div class="lb-form">Your time: <b>${formatTime(time)}</b>. Put your name on the board:<br>` +
              `<input type="text" maxlength="14" placeholder="Your name" value="${esc(lastName)}"><button type="button">Save</button></div>`
            : `<div class="lb-form">Your time: <b>${formatTime(time)}</b>. Not fast enough for the top ${MAX} this time!</div>`) +
        `<div class="lb-board">${listHTML(runs, -1)}</div>`;
    if (!places) return;

    const input = box.querySelector('input'), btn = box.querySelector('.lb-form button');
    let saved = false;
    const submit = () => {
        if (saved) return;
        saved = true;
        const name = (input.value.trim() || 'Anonymous').slice(0, 14);
        try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* storage off */ }
        const d = load();
        const entry = { name, time, date: Date.now() };
        d[cat].push(entry);
        d[cat].sort((a, b) => a.time - b.time);
        d[cat] = d[cat].slice(0, MAX);
        save(d);
        const rank = d[cat].indexOf(entry);
        box.querySelector('.lb-form').innerHTML = rank >= 0
            ? `Saved! You're <b>#${rank + 1}</b> with ${formatTime(time)}.`
            : `Your time: <b>${formatTime(time)}</b>.`;
        box.querySelector('.lb-board').innerHTML = listHTML(d[cat], rank);
    };
    btn.addEventListener('click', submit);
    // typing a name must not move the astronaut or press R (reset) etc.
    input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
    });
    setTimeout(() => input.focus(), 50);
}

// called every frame from main.js: shows the result once when a run ends
export function updateLeaderboard(game) {
    if (game.lbShown) return;
    for (const cat in CATS) {
        if (game.phase === CATS[cat].phase) {
            game.lbShown = true;          // a new game (createGame) starts without it
            showResult(cat, game.totalTime);
        }
    }
}

// title screen: Leaderboard button -> popup with both boards
export function initLeaderboard() {
    const btn = document.getElementById('btn-leaderboard'), pop = document.getElementById('lb-popup');
    if (!btn || !pop) return;
    btn.addEventListener('click', () => {
        const d = load();
        pop.querySelector('.lb-cols').innerHTML = Object.keys(CATS)
            .map(c => `<div class="lb"><h3>${CATS[c].title}</h3>${listHTML(d[c], -1)}</div>`).join('');
        pop.style.display = 'block';
    });
    document.getElementById('btn-lb-close').addEventListener('click', () => { pop.style.display = 'none'; });
}
