// ui.js
// HTML overlay: objective, repair progress, inventory, scanner, messages, buttons/slider.

const $ = (id) => document.getElementById(id);
const last = {};
function setText(id, html) {
    if (last[id] === html) return;      // only touch the DOM when something changed
    last[id] = html;
    $(id).innerHTML = html;
}

export function initUI(handlers) {
    $('btn-interact').onclick = () => { handlers.onInteract(); $('btn-interact').blur(); };
    $('btn-camera').onclick = () => { handlers.onToggleCamera(); $('btn-camera').blur(); };
    $('btn-view').onclick = () => { handlers.onToggleView(); $('btn-view').blur(); };
    $('btn-reset').onclick = () => { handlers.onReset(); $('btn-reset').blur(); };
    // gear button in the bottom-left corner: opens / closes the controls panel above it
    $('btn-settings').onclick = () => {
        const open = $('controls').classList.toggle('open');
        $('btn-settings').classList.toggle('open', open);
        $('btn-settings').blur();                            // so Space (jump) doesn't press it again
    };
    $('btn-again').onclick = () => handlers.onReset();
    $('zoom-slider').oninput = (e) => handlers.onZoom(parseFloat(e.target.value));
    $('turn-slider').oninput = (e) => { handlers.onTurnSpeed(parseFloat(e.target.value)); };
    $('turn-slider').onchange = (e) => e.target.blur();      // give the keyboard back to the game
}

export function setViewLabel(view) {
    $('btn-view').textContent = 'View: ' + (view === 'front' ? 'Front' : 'Follow');
}

export function setCameraLabel(useOrtho) {
    $('btn-camera').textContent = 'Camera: ' + (useOrtho ? 'Ortho' : 'Perspective');
}

export function setZoomSlider(z) { $('zoom-slider').value = z; }

// ---- popup (quest / shop). buttons = [{ label, onClick, disabled }] ----
export function showPopup(title, html, buttons) {
    $('popup-title').innerHTML = title;
    $('popup-body').innerHTML = html;
    const box = $('popup-buttons');
    box.innerHTML = '';
    for (const b of buttons) {
        const el = document.createElement('button');
        el.textContent = b.label;
        el.disabled = !!b.disabled;
        el.onclick = (e) => { e.stopPropagation(); b.onClick(); };
        // a button with `slot` goes inside the popup body (e.g. one per shop row); others go at the bottom
        const target = b.slot ? document.getElementById(b.slot) : null;
        (target || box).appendChild(el);
    }
    $('popup').style.display = 'block';
}
export function hidePopup() { $('popup').style.display = 'none'; }

// scan = { dist, elsewhere } from gameplay.scanParts; planetName = planet the player is on
export function updateUI(game, scan, planetName) {
    const total = game.parts.length;
    const allCollected = game.parts.every(p => p.collected);

    let objective;
    if (game.phase === 'won') objective = 'Escaped!';
    else if (game.phase === 'escaping') objective = 'Escaping the planet...';
    else if (game.phase === 'geyser' || game.phase === 'flight') objective = 'Hold on tight!';
    else if (planetName === 'Arterium Mine') objective = 'Mine the glowing Arterium crystals with <b>E</b>. Step on the glowing pad to leave.';
    else if (game.installed === total) objective = 'Ship repaired. Go to the ship and press <b>E</b> to launch!';
    else if (planetName !== 'Planet 1' && allCollected) objective = 'Step into the glowing <b>steam vent</b> to fly back to the ship.';
    else if (planetName === 'Planet 1' && !isFinite(scan.dist) && scan.elsewhere)
        objective = game.inventory.length
            ? 'Install your parts at the ship (<b>E</b>), then climb the <b>volcano</b>: a part is on ' + scan.elsewhere + '.'
            : 'A part is on ' + scan.elsewhere + '! Jump (<b>Space</b>) up the platforms around the <b>volcano</b> and ride the geyser.';
    else if (game.inventory.length > 0 && planetName === 'Planet 1') objective = 'Bring the parts back to the ship and press <b>E</b>.';
    else objective = 'Explore ' + planetName + ' and collect the glowing ship parts.';
    setText('objective', objective);

    setText('repair', game.parts.map(p =>
        `<span style="color:rgb(${p.color.map(c => Math.round(c * 255)).join(',')})">${p.installed ? '&#9632;' : '&#9633;'}</span> ${p.name}`
    ).join('<br>') + `<br><small>${game.installed}/${total} installed</small>`);

    // side quest row (hidden until the quest starts)
    const q = game.quest;
    if (q && (q.started || q.pickaxe)) {
        $('quest-row').style.display = 'block';
        let qt;
        if (q.petBought) qt = 'Done! Your alien pet is following you.';
        else if (!q.started) qt = 'You found a pickaxe. Maybe there is something to mine nearby...';
        else if (q.ore < 10) qt = `Mine Arterium ore in the cave on Planet 2: <b>${q.ore}/10</b>` + (q.pickaxe ? '' : '<br>Find the <b>pickaxe</b> on Planet 2 first!');
        else qt = 'Take your <b>10 Arterium</b> to the shop on <b>Planet 3</b>.';
        setText('quest', qt);
    } else {
        $('quest-row').style.display = 'none';
    }

    setText('inventory', game.inventory.length ? game.inventory.map(p => p.name).join(', ') : '<i>empty</i>');

    let scanner;
    if (isFinite(scan.dist)) scanner = `Nearest part: ${scan.dist.toFixed(1)} m`;
    else if (scan.elsewhere) scanner = `No parts here. Signal from <b>${scan.elsewhere}</b>.`;
    else scanner = 'All parts found.';
    setText('scanner', `<small>Location: ${planetName}</small><br>` + scanner);

    const msg = $('message');
    msg.style.display = game.messageTime > 0 ? 'block' : 'none';
    setText('message', game.message);

    // travel banner ("TO PLANET 2 ...") at the top; moves down below a message when one is showing
    const hint = game.phase === 'explore' ? game.travelHint : null;
    const banner = $('travel-hint');
    banner.style.display = hint ? 'block' : 'none';
    if (hint) {
        setText('travel-hint', `<span class="th-title">&#10148; ${hint.title}</span><span class="th-detail">${hint.detail}</span>`);
        banner.style.top = game.messageTime > 0 ? '66px' : '14px';
    }

    const prompt = $('prompt');
    let t = null;
    if (game.phase === 'explore' && game.prompt) {
        t = game.prompt;                      // quest prompts (quest.js)
    } else if (game.phase === 'explore' && game.nearShip) {
        if (game.inventory.length) t = 'Press <b>E</b> to install parts';
        else if (game.installed === total) t = 'Press <b>E</b> to launch!';
        else t = 'Crashed ship';
    } else if (game.phase === 'explore' && game.nearVolcano) {
        t = 'Volcano: <b>Space</b> to jump up the platforms. Reach the top to ride the geyser!';
    }
    prompt.style.display = t ? 'block' : 'none';
    if (t) setText('prompt', t);

    $('win').style.display = game.phase === 'won' ? 'block' : 'none';
    // rune dial close-up help panel (runes.js / main.js)
    $('dial-ui').style.display = game.phase === 'dials' ? 'block' : 'none';
    // title screen + opening cutscene overlays (intro.js)
    const intro = game.phase === 'intro', title = game.phase === 'title';
    $('title-screen').style.display = title ? 'flex' : 'none';
    $('intro-overlay').style.display = intro ? 'block' : 'none';
    if (intro && game.intro) {
        $('intro-subs').textContent = game.intro.subtitle;
        $('intro-subs').style.opacity = game.intro.subtitle ? 1 : 0;
        $('intro-alarm').style.opacity = 0.45 * game.intro.alarm;
        $('intro-flash').style.opacity = game.intro.flash;
    }
    // the side panels would cover the left dial in the close-up, and the title / intro
    const hideHud = game.phase === 'dials' || title || intro;
    for (const id of ['hud', 'controls', 'btn-settings', 'inventory-bar', 'runTime']) $(id).style.visibility = hideHud ? 'hidden' : 'visible';
    // secret ending (secret.js)
    $('secret-win').style.display = game.phase === 'secretWon' ? 'block' : 'none';
    if (game.phase === 'secretWon') setText('secret-time', `Found in ${game.totalTime.toFixed(1)}s`);
}
