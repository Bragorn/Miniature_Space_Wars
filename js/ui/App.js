class App {
    // Faction comparison rows. low = a smaller number is better.
    static FACTION_STATS = [
        { label: 'SHIP HEALTH',  get: f => Number((f.hp / f.laserDamage).toFixed(1)) },
        { label: 'SHIPS PER MINUTE', get: f => Math.round(60 / (Planet.DEFAULT_TIER_STATS[1].spawnInterval * f.spawnIntervalMult)) },
        { label: 'CAPTURE COST',   get: f => f.neutralCaptureCost, low: true }
    ];

    static MAP_PLANET_SCALE = 1.4;   // planets drawn a bit larger than true size so they read on the preview

    constructor() {
        this.canvas = document.getElementById('game');
        this.ctx = this.canvas.getContext('2d');

        this.state = 'MENU';
        this.selectedSlotNum = 1;
        this.lastTime = performance.now();
        this.speedBeforeExit = 1;
        this.matchFlags = { lostPlanet: false, comeback: false };   // tracked per match for the Flawless / Comeback achievements
        this.humanSide = 1;   // 1 = left, 2 = right, 0 = both CPU (watch)
        this.matchBadges = [];   // achievements earned during the current match (shown on the results screen)

        this.factionsList = [];
        this.p1FactionIndex = 0;
        this.p2FactionIndex = 1;
        this.gameMode = 'PLAYER_VS_CPU';

        this.registry = new MapRegistry();
        this.logger = new MatchLogger();
        this.hud = new HUD(window.gameManager);
        this.reveal = new ResultsReveal();
        this.title = new TitleScreen(this.canvas);
        this.demos = [1, 2].map(n => new PlanetDemo(document.getElementById(`p${n}-demo`)));
        window.gameManager.onGameOver = (winningTeam) => this.showGameOver(winningTeam);
        window.gameManager.onEvent = (type, team, details) => this.onGameEvent(type, team, details);
        this.initFactions();
        document.getElementById('version-label').textContent = 'v' + window.GAME_CONFIG.VERSION;
        this.bindEvents();
        this.showTitleScreen();
        this.loop(performance.now());
    }

    initFactions() {
        this.factionsList = Object.keys(FACTION_DATA);
        this.p1FactionIndex = this.factionsList.indexOf('REMNANTS');
        this.p2FactionIndex = this.factionsList.indexOf('PROTOCOL');
    }

    bindEvents() {
        const $ = (id) => document.getElementById(id);

        $('btn-title-enter').addEventListener('click', () => this.showMatchSetup());
        $('btn-setup-back').addEventListener('click', () => this.showTitleScreen());
        $('btn-export-data').addEventListener('click', () => this.logger.exportCsv());
        $('btn-setup-launch').addEventListener('click', () => this.launchSelectedMap());
        $('btn-quick-match').addEventListener('click', () => this.quickMatch());
        $('btn-new-match').addEventListener('click', () => this.showMatchSetup());
        $('btn-results-rematch').addEventListener('click', () => this.launchSelectedMap());

        window.addEventListener('keydown', (e) => this.onKeyDown(e));

        // UI sounds: hover plays when the mouse really moves onto a button, click plays on press.
        // A button that appears under a stationary mouse (new screen, popup) also fires mouseover,
        // so hover is skipped when the mouse position hasn't changed.
        this.lastMouseX = -1;
        this.lastMouseY = -1;
        document.addEventListener('mousemove', (e) => {
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        });
        document.addEventListener('mouseover', (e) => {
            const btn = e.target.closest('button');
            if (!btn || btn.contains(e.relatedTarget)) return;
            if (e.clientX === this.lastMouseX && e.clientY === this.lastMouseY) return;
            AudioManager.play('ui_hover');
        });
        document.addEventListener('click', (e) => {
            if (e.target.closest('button')) AudioManager.play('ui_click');
        });

        // Arcade Faction Selector Arrows
        $('p1-prev').addEventListener('click', () => this.cycleFaction(1, -1));
        $('p1-next').addEventListener('click', () => this.cycleFaction(1, 1));
        $('p2-prev').addEventListener('click', () => this.cycleFaction(2, -1));
        $('p2-next').addEventListener('click', () => this.cycleFaction(2, 1));

        // YOU / CPU tags: your own tag hands the side to the CPU, a CPU tag moves you there
        $('p1-control').addEventListener('click', () => this.setHumanSide(this.humanSide === 1 ? 0 : 1));
        $('p2-control').addEventListener('click', () => this.setHumanSide(this.humanSide === 2 ? 0 : 2));
        $('map-prev').addEventListener('click', () => this.cycleMap(-1));
        $('map-next').addEventListener('click', () => this.cycleMap(1));

        // Pause menu (MENU button / Esc) and settings
        $('btn-esc-menu').addEventListener('click', () => this.openPauseMenu());
        $('btn-pause-resume').addEventListener('click', () => this.resumeFromPause());
        $('btn-pause-settings').addEventListener('click', () => this.openSettings());
        $('btn-pause-quit').addEventListener('click', () => this.showQuitConfirm(true));
        $('btn-exit-no').addEventListener('click', () => this.showQuitConfirm(false));
        $('btn-exit-yes').addEventListener('click', () => {
            if (window.gameManager.gameMode === 'PLAYER_VS_CPU') Progress.abandon();   // quitting breaks the win streak
            this.logger.finish('abandoned');
            this.closePauseMenu();
            this.showMatchSetup();
        });
        $('btn-setup-settings').addEventListener('click', () => this.openSettings());
        $('btn-options-howto').addEventListener('click', () => this.openHowTo());
        $('btn-record-options').addEventListener('click', () => this.openSettings());
        $('btn-howto-more').addEventListener('click', () => this.showHowToInfo($('howto-info').classList.contains('hidden')));
        $('btn-howto-close').addEventListener('click', () => this.closeHowTo());
        $('howto-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) this.closeHowTo(); });
        $('btn-profile').addEventListener('click', () => this.openRecord());
        $('btn-record-close').addEventListener('click', () => this.closeRecord());
        $('btn-reset-progress').addEventListener('click', () => this.askResetProgress());
        $('btn-confirm-yes').addEventListener('click', () => this.answerConfirm(true));
        $('btn-confirm-no').addEventListener('click', () => this.answerConfirm(false));
        document.addEventListener('visibilitychange', () => this.onVisibilityChange());
        window.addEventListener('pagehide', () => Progress.flush());
        $('btn-settings-close').addEventListener('click', () => this.closeSettings());
        this.bindSettingSliders();
    }

    isOpen(id) {
        return !document.getElementById(id).classList.contains('hidden');
    }

    // Keyboard: 1/2/3 = speed, Space = pause / play, Esc = pause menu (Esc again = back to the game),
    // backtick = dev panel (only when DEV_TOOLS is on)
    onKeyDown(e) {
        const cfg = window.GAME_CONFIG;
        const gm = window.gameManager;
        if (e.repeat) return;

        // Esc closes the how-to-play / settings popups first, wherever they were opened from
        if (e.key === 'Escape') {
            if (this.isOpen('confirm-modal')) { e.preventDefault(); this.answerConfirm(false); return; }
            if (this.isOpen('howto-modal')) { e.preventDefault(); this.closeHowTo(); return; }
            if (this.isOpen('settings-modal')) { e.preventDefault(); this.closeSettings(); return; }
            if (this.isOpen('record-modal')) { e.preventDefault(); this.closeRecord(); return; }
        }
        if (e.key === '`') {
            if (cfg.DEV_TOOLS) this.hud.toggleDevPanel();
            return;
        }
        if (this.state !== 'GAME') return;

        const pauseOpen = this.isOpen('pause-modal');
        if (e.key === 'Escape') {
            e.preventDefault();
            if (pauseOpen) {
                if (this.isOpen('pause-confirm')) this.showQuitConfirm(false);
                else this.resumeFromPause();
            } else if (gm.isRunning) {
                this.openPauseMenu();
            }
            return;
        }
        if (pauseOpen || !gm.isRunning) return;

        if (e.key === ' ') {
            e.preventDefault();
            gm.togglePause();
        } else if (e.key === '1' || e.key === '2' || e.key === '3') {
            gm.setSpeed(Number(e.key));
        }
    }

    // ---------- pause menu ----------
    openPauseMenu() {
        if (this.isOpen('pause-modal')) return;

        this.speedBeforeExit = window.gameManager.gameSpeed;
        window.gameManager.setSpeed(0);   // auto-pause

        document.getElementById('hud-top-center').inert = true;   // lock the HUD
        document.getElementById('pause-modal').classList.remove('hidden');
        this.showQuitConfirm(false);
    }

    closePauseMenu() {
        document.getElementById('pause-modal').classList.add('hidden');
        document.getElementById('hud-top-center').inert = false;   // unlock the HUD
    }

    resumeFromPause() {
        this.closePauseMenu();
        window.gameManager.setSpeed(this.speedBeforeExit);
        if (document.activeElement) document.activeElement.blur();
    }

    // true = "Confirm Exit?" view, false = the normal pause menu view
    showQuitConfirm(show) {
        document.getElementById('pause-main').classList.toggle('hidden', show);
        document.getElementById('pause-confirm').classList.toggle('hidden', !show);
        const focusId = show ? 'btn-exit-no' : 'btn-pause-resume';   // safe default for Enter/Space
        document.getElementById(focusId).focus();
    }

    // ---------- achievements earned during a match ----------
    // Only your own play against the CPU counts (team 1, not spectator games).
    // Kills: SHIP_KILLED is logged for the attacker. Losses: SHIP_DESTROYED is logged for the ship's owner.
    onGameEvent(type, team, details) {
        const gm = window.gameManager;
        if (team !== 1 || gm.gameMode !== 'PLAYER_VS_CPU' || this.state !== 'GAME') return;

        let hits = [];
        if (type === 'PLANET_CAPTURE') {
            hits = Progress.bump('captures');
        } else if (type === 'PLANET_UPGRADE') {
            hits = Progress.bump('upgrades');
            if (details.level >= Planet.MAX_TIER_CAP) this.awardBadge('full_power');
        } else if (type === 'SHIP_KILLED') {
            hits = Progress.bump('kills');
            if (gm.telemetry.summary.team1.shipsKilled === Progress.BREAKER_KILLS) this.awardBadge('breaker');
        } else if (type === 'SHIP_DESTROYED') {
            hits = Progress.bump('lost');
        } else if (type === 'PLANET_LOST') {
            this.matchFlags.lostPlanet = true;
            // Down to one planet (or none) after losing one: if you still win, it is a comeback
            if (gm.planets.filter(p => p.owner === 1).length <= 1) this.matchFlags.comeback = true;
        }
        this.showLadderHits(hits);
    }

    // Pop-ups for counters that just passed a step
    showLadderHits(hits) {
        if (hits.length === 0) return;
        for (const b of hits) { this.matchBadges.push(b); this.showToast('ACHIEVEMENT UNLOCKED', b.name); }
        this.hud.refreshRank();
    }

    awardBadge(id) {
        const badge = Progress.award(id);
        if (!badge) return;
        this.matchBadges.push(badge);
        this.showToast('ACHIEVEMENT UNLOCKED', badge.name);
        this.hud.refreshRank();
    }

    // Small box at the top of the screen that fades away by itself. Never blocks the game.
    showToast(title, text) {
        const box = document.getElementById('toasts');
        const toast = document.createElement('div');
        toast.className = 'toast';
        const a = document.createElement('span');
        a.className = 'toast-title';
        a.textContent = title;
        const b = document.createElement('span');
        b.textContent = text;
        toast.append(a, b);
        box.appendChild(toast);
        while (box.children.length > 3) box.removeChild(box.firstChild);
        requestAnimationFrame(() => toast.classList.add('show'));
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 400);
        }, 4000);
    }

    // ---------- leaving the tab: open the pause menu so no time is lost ----------
    onVisibilityChange() {
        if (document.hidden) Progress.flush();
        if (document.hidden && this.state === 'GAME' && window.gameManager.isRunning && !this.isOpen('pause-modal')) {
            this.openPauseMenu();
        }
    }

    // ---------- record (wins, rank, achievements) ----------
    openRecord() {
        this.renderRecord();
        document.getElementById('record-modal').classList.remove('hidden');
        document.getElementById('btn-record-close').focus();
    }

    closeRecord() {
        const wasOpen = this.isOpen('record-modal');
        document.getElementById('record-modal').classList.add('hidden');
        if (document.activeElement) document.activeElement.blur();
        if (wasOpen) Progress.markAllSeen();   // anything shown as NEW has now been looked at
        this.updateRecordButton();
    }

    // Profile card on the setup page: rank and badges (NEW = badges not looked at yet)
    updateRecordButton() {
        document.getElementById('profile-rank').textContent = Progress.rank().name;
        document.getElementById('profile-badges').textContent = Progress.unseenCount() > 0 ? 'NEW ACHIEVEMENT' : '';
    }

    renderRecord() {
        const rank = Progress.rank();
        const s = Progress.data.stats;
        document.getElementById('record-rank-title').textContent = rank.name;
        document.getElementById('record-rank').textContent = `${rank.name}   XP ${rank.xp}`;
        document.getElementById('record-xp-fill').style.width = Math.round(rank.frac * 100) + '%';
        document.getElementById('record-next').textContent = rank.next
            ? `${rank.next.at - rank.xp} XP TO ${rank.next.name}` : 'TOP RANK';
        const hours = s.secs / 3600, best = Progress.data.fastest;
        const ids = Progress.factionIds();
        const sum = list => list.reduce((a, b) => a + b, 0);
        const top = score => ids.reduce((best, id) => score(id) > (best ? score(best) : 0) ? id : best, null);
        const games = (f, e) => Progress.count('w', f, e) + Progress.count('l', f, e);
        const fav = top(f => sum(ids.map(e => games(f, e))));
        const rival = fav && top(e => games(fav, e));
        const nemesis = top(e => sum(ids.map(f => Progress.count('l', f, e))));
        const name = id => id ? FACTION_DATA[id].name : '-';
        document.getElementById('record-stats').innerHTML = [
            ['WINS', s.wins], ['LOSSES', Math.max(0, s.matches - s.wins)],
            ['SHIPS DESTROYED', s.kills], ['SHIPS LOST', s.lost],
            ['PLANETS CAPTURED', s.captures], ['UPGRADES', s.upgrades],
            ['BEST WIN STREAK', s.bestStreak], ['TIME PLAYED', hours.toFixed(1) + 'H'],
            ['FASTEST WIN', best ? Math.floor(best / 60) + 'M ' + Math.floor(best % 60) + 'S' : '-'],
            ['FAVOURITE TEAM', name(fav)],
            ['BIGGEST RIVAL', rival ? `${name(rival)}  ${Progress.count('w', fav, rival)}-${Progress.count('l', fav, rival)}` : '-'],
            ['NEMESIS', name(nemesis)]
        ].map(([name, v]) => `<div><span>${name}</span><i></i><span>${v}</span></div>`).join('');

        const table = document.getElementById('record-grid');
        table.innerHTML = '';
        // YOU down the side, THEM across the top, one little ship per faction
        const points = HULL_POINTS.map(([x, y]) => `${y},${-x}`).join(' ');
        const ship = (tr, id) => {
            const td = tr.insertCell();
            td.title = FACTION_DATA[id].name;   // name shows on hover
            td.innerHTML = `<svg width="12" height="17" viewBox="-2.5 -4 5 7"><polygon points="${points}" fill="${FACTION_DATA[id].color}"/></svg>`;
        };
        // YOU and the empty column on the right are the same width, so the grid stays centered
        const axis = (tr, text, rows = 1, cols = 1) => {
            const td = tr.insertCell();
            td.className = 'axis';
            td.textContent = text;
            td.rowSpan = rows;
            td.colSpan = cols;
        };

        const title = table.insertRow();
        axis(title, '');
        axis(title, '');
        axis(title, 'THEM', 1, ids.length);
        axis(title, '');

        const head = table.insertRow();
        axis(head, '');
        axis(head, 'VS');
        for (const id of ids) ship(head, id);
        axis(head, '');

        for (const [n, row] of Progress.grid().entries()) {
            const tr = table.insertRow();
            if (n === 0) axis(tr, 'YOU', ids.length);
            ship(tr, row.faction);
            for (const cell of row.cells) {
                const td = tr.insertCell();
                td.className = 'rc ' + cell.state;
                td.textContent = cell.state === 'self' ? '-' : cell.state === 'none' ? '.' : cell.w + '-' + cell.l;
            }
            if (n === 0) axis(tr, '', ids.length);
        }
        // Rank list: Recruit on top. Earned cells are full, the next one fills like the XP bar.
        const ladder = document.getElementById('rank-ladder');
        ladder.innerHTML = '';
        const steps = Progress.levelTable();
        for (let r = 0; r < Progress.RANKS.length; r++) {
            const name = document.createElement('span');
            name.textContent = Progress.RANKS[r].name;
            name.className = 'rank-name';
            ladder.appendChild(name);
            for (const st of steps.filter(x => x.rankIndex === r)) {
                const next = st.index === rank.level + 1;
                const cell = document.createElement('span');
                cell.className = next ? 'step next' : 'step';
                const fill = document.createElement('i');
                fill.style.width = st.index <= rank.level ? '100%' : next ? Math.round(rank.frac * 100) + '%' : '0';
                const text = document.createElement('b');
                text.textContent = st.name.split(' ').pop() + (next ? '  ' + st.at : '');
                cell.append(fill, text);
                ladder.appendChild(cell);
            }
        }

        this.renderAchievements();
    }

    // Achievements, grouped into categories. Each tile is one family (e.g. KILLS, a faction, a map):
    // pips show the steps done, the text shows the next goal and how far along it is.
    renderAchievements() {
        const box = document.getElementById('record-badges');
        box.innerHTML = '';
        let earned = 0, total = 0;
        for (const cat of Progress.families()) {
            earned += cat.earned;
            total += cat.total;

            const head = document.createElement('div');
            head.className = 'ach-cat';
            const label = document.createElement('span');
            label.textContent = cat.label;
            const count = document.createElement('span');
            count.textContent = cat.earned + '/' + cat.total;
            head.append(label, count);

            const grid = document.createElement('div');
            grid.className = 'ach-grid';
            for (const fam of cat.items) grid.appendChild(this.makeAchievementTile(fam));
            box.append(head, grid);
        }
        document.getElementById('record-ach-count').textContent = earned + '/' + total;
    }

    makeAchievementTile(fam) {
        const el = (cls, text) => {
            const d = document.createElement('div');
            d.className = cls;
            if (text !== undefined) d.textContent = text;
            return d;
        };
        const tile = el('ach' + (fam.complete ? ' complete' : '') + (fam.hasNew ? ' new' : ''));
        const head = el('ach-head');
        const title = el('ach-name', fam.title);
        if (fam.id.startsWith('faction_') && !fam.complete) title.style.color = FACTION_DATA[fam.id.slice(8)].color;
        head.appendChild(title);
        const right = el('ach-pips');
        if (fam.hasNew) {
            const tag = document.createElement('span');
            tag.className = 'ach-new';
            tag.textContent = 'NEW';
            head.appendChild(tag);
        }
        for (const st of fam.steps) {
            const pip = document.createElement('i');
            if (st.earned) pip.className = 'on';
            right.appendChild(pip);
        }
        head.appendChild(right);
        tile.appendChild(head);

        // single achievements show their description; ladders show the next step (or the last one when finished)
        const shown = fam.complete ? fam.steps[fam.total - 1] : fam.next;
        const text = (fam.total > 1 && !fam.complete ? 'NEXT: ' : '') + shown.desc;
        const foot = el('ach-foot');
        foot.appendChild(el('ach-desc', text));
        if (fam.progress) foot.appendChild(el('ach-prog', fam.progress));
        tile.appendChild(foot);
        return tile;
    }

    // ---------- are-you-sure popup ----------
    askConfirm(text, onYes) {
        document.getElementById('settings-modal').style.visibility = 'hidden';
        this.confirmYes = onYes;
        const box = document.getElementById('confirm-text');
        box.innerHTML = '';
        text.split('*').forEach((part, i) => {   // words between *stars* get the warning highlight
            const span = document.createElement('span');
            if (i % 2) span.className = 'warn-word';
            span.textContent = part;
            box.appendChild(span);
        });
        document.getElementById('confirm-modal').classList.remove('hidden');
        document.getElementById('btn-confirm-no').focus();   // safe default for Enter/Space
    }

    answerConfirm(yes) {
        const fn = this.confirmYes;
        this.confirmYes = null;
        document.getElementById('confirm-modal').classList.add('hidden');
        document.getElementById('settings-modal').style.visibility = '';
        if (yes && fn) fn();
        else if (document.activeElement) document.activeElement.blur();
    }

    // Two questions in a row: nothing is erased unless both are answered Yes
    askResetProgress() {
        this.askConfirm('Reset ALL progress? Your logbook, achievements and rank will be *erased*.', () => {
            this.askConfirm('Are you sure? This *cannot be undone*.', () => {
                Progress.reset();
                document.getElementById('reset-msg').textContent = 'Progress reset.';
                this.updateRecordButton();
                if (this.isOpen('record-modal')) this.renderRecord();
            });
        });
    }

    // ---------- how to play ----------
    // true = MORE INFO page, false = the controls page
    showHowToInfo(show) {
        document.getElementById('howto-info').classList.toggle('hidden', !show);
        document.getElementById('howto-basics').classList.toggle('hidden', show);
        document.getElementById('btn-howto-more').textContent = show ? 'BACK' : 'MORE INFO';
        document.querySelector('.howto-card').classList.toggle('wide', show);
    }

    openHowTo() {
        this.showHowToInfo(false);
        document.getElementById('settings-modal').style.visibility = 'hidden';
        document.getElementById('howto-modal').classList.remove('hidden');
        document.getElementById('btn-howto-close').focus();
    }

    closeHowTo() {
        document.getElementById('settings-modal').style.visibility = '';
        document.getElementById('howto-modal').classList.add('hidden');
        if (document.activeElement) document.activeElement.blur();
    }

    // ---------- settings ----------
    bindSettingSliders() {
        for (const input of document.querySelectorAll('#settings-modal [data-setting]')) {
            const key = input.dataset.setting;
            input.addEventListener('input', () => {
                Settings.set(key, Number(input.value) / 100);
                this.showSettingValue(input);
            });
            input.addEventListener('change', () => AudioManager.play(Settings.PREVIEW[key]));   // hear it on release
        }
    }

    showSettingValue(input) {
        input.parentElement.querySelector('.setting-val').textContent = input.value + '%';
    }

    openSettings() {
        // Reset Progress is only offered outside a match
        document.querySelector('.setting-reset').classList.toggle('hidden', this.state === 'GAME');
        for (const input of document.querySelectorAll('#settings-modal [data-setting]')) {
            input.value = Math.round(Settings.values[input.dataset.setting] * 100);
            this.showSettingValue(input);
        }
        document.getElementById('reset-msg').textContent = '';
        document.getElementById('settings-modal').classList.remove('hidden');
        document.getElementById('btn-settings-close').focus();
    }

    closeSettings() {
        document.getElementById('settings-modal').classList.add('hidden');
        if (document.activeElement) document.activeElement.blur();
    }

    cycleFaction(teamNum, direction) {
        const n = this.factionsList.length;

        if (teamNum === 1) {
            this.p1FactionIndex = (this.p1FactionIndex + direction + n) % n;
            if (this.p1FactionIndex === this.p2FactionIndex) {
                this.p1FactionIndex = (this.p1FactionIndex + direction + n) % n;
            }
        } else {
            this.p2FactionIndex = (this.p2FactionIndex + direction + n) % n;
            if (this.p2FactionIndex === this.p1FactionIndex) {
                this.p2FactionIndex = (this.p2FactionIndex + direction + n) % n;
            }
        }

        this.updateArcadeFactionDisplays();
        this.updateMenuFactionTheme();
    }

    setHumanSide(side) {
        this.humanSide = side;
        this.gameMode = side === 0 ? 'CPU_VS_CPU' : 'PLAYER_VS_CPU';
        this.updateControlTags();
    }

    updateControlTags() {
        this.updateMatchupLine();
        for (const n of [1, 2]) {
            const tag = document.getElementById(`p${n}-control`);
            const you = this.humanSide === n;
            tag.textContent = you ? 'PLAYER' : 'CPU';
            tag.classList.toggle('you', you);
            const color = you ? FACTION_DATA[this.factionsList[n === 1 ? this.p1FactionIndex : this.p2FactionIndex]].color : '';
            tag.style.color = color;
            tag.style.borderColor = color;
        }
        document.getElementById('btn-setup-launch').textContent = this.humanSide === 0 ? 'WATCH MATCH' : 'LAUNCH MATCH';
    }

    updateArcadeFactionDisplays() {
        const f1 = FACTION_DATA[this.factionsList[this.p1FactionIndex]];
        const f2 = FACTION_DATA[this.factionsList[this.p2FactionIndex]];
        for (const [n, f] of [[1, f1], [2, f2]]) {
            const name = document.getElementById(`p${n}-faction-display`);
            name.textContent = f.name.toUpperCase().replace(' ', '\n');   // two words, two lines
            name.style.color = f.color;
        }
        [this.p1FactionIndex, this.p2FactionIndex].forEach((index, i) => {
            const id = this.factionsList[index];
            this.demos[i].setFaction(id);
            document.getElementById(`p${i + 1}-blurb`).textContent = FACTION_BLURBS[id];
        });
        this.renderComparison(f1, f2);
        this.updateControlTags();
    }

    // One list, each stat named once. 
    renderComparison(f1, f2) {
        const box = document.getElementById('compare-list');
        box.innerHTML = '';
        for (const stat of App.FACTION_STATS) {
            const v1 = stat.get(f1), v2 = stat.get(f2);
            const cell = (value, f, other) => {
                const el = document.createElement('span');
                el.className = 'compare-val';
                el.textContent = value;
                if (value !== other && (value < other) === !!stat.low) {
                    el.style.color = f.color;
                }
                return el;
            };
            const label = document.createElement('span');
            label.textContent = stat.label;
            label.className = 'compare-label';
            box.append(cell(v1, f1, v2), label, cell(v2, f2, v1));
        }
    }

    updateMenuFactionTheme() {
        document.querySelector('.team-home').style.borderColor = FACTION_DATA[this.factionsList[this.p1FactionIndex]].color;
        document.querySelector('.team-away').style.borderColor = FACTION_DATA[this.factionsList[this.p2FactionIndex]].color;
        this.drawMap();   // bases on the preview use the team colors
    }

    // Black or white, whichever reads better on top of a faction color
    static inkFor(hex) {
        const n = parseInt(hex.slice(1), 16);
        const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
        return lum > 110 ? '#000000' : '#ffffff';
    }

    hideResults() {
        this.reveal.finish();
        document.getElementById('game-over-modal').classList.add('hidden');
        document.getElementById('hud-top-center').inert = false;
    }

    // Results screen (the sim calls this through gameManager.onGameOver)
    showGameOver(winningTeam) {
        this.logger.finish('finished', winningTeam);
        const gm = window.gameManager;
        const $ = (id) => document.getElementById(id);
        const spectator = gm.gameMode === 'CPU_VS_CPU';
        const won = winningTeam === 1;
        const f1 = FACTION_DATA[gm.factionMap[1]];
        const f2 = FACTION_DATA[gm.factionMap[2]];
        const winner = won ? f1 : f2;
        AudioManager.play(spectator || won ? 'victory' : 'defeat');

        // Banner: victory is a solid block in the winner's color, defeat is a dashed outline in the enemy's color
        const banner = $('results-banner');
        $('game-over-title').classList.toggle('big', !spectator);
        banner.classList.remove('victory', 'defeat');
        banner.classList.add(spectator || won ? 'victory' : 'defeat');
        banner.style.setProperty('--result-color', winner.color);
        banner.style.setProperty('--result-ink', App.inkFor(winner.color));
        if (spectator) {
            $('game-over-title').textContent = `${winner.name.toUpperCase()} VICTORIOUS`;
            $('game-over-msg').textContent = 'Automated spectator match';
        } else {
            $('game-over-title').textContent = won ? 'VICTORY' : 'DEFEAT';
            $('game-over-msg').textContent = won ? 'System secured' : 'Your fleet was wiped out';
        }

        // Who played, on which map, for how long (game time, the same clock the HUD shows)
        const name1 = $('results-name1'), name2 = $('results-name2');
        name1.textContent = f1.name.toUpperCase();
        name1.style.color = f1.color;
        name2.textContent = f2.name.toUpperCase();
        name2.style.color = f2.color;
        const totalSecs = Math.floor(gm.simTime);
        const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0');
        const secs = String(totalSecs % 60).padStart(2, '0');
        const map = this.registry.getMap(this.selectedSlotNum);
        $('results-map').textContent = 'MAP: ' + (map ? map.name.toUpperCase() : '');
        $('results-time').textContent = `TIME: ${mins}:${secs}`;

        // Match stats come straight from the telemetry the game already keeps
        const t1 = gm.telemetry.summary.team1, t2 = gm.telemetry.summary.team2;
        const rows = [
            ['SHIPS DESTROYED', t1.shipsKilled, t2.shipsKilled],
            ['SHIPS LOST', t1.shipsLost, t2.shipsLost],
            ['PLANETS CAPTURED', t1.planetsCaptured, t2.planetsCaptured],
            ['PLANET UPGRADES', t1.upgrades, t2.upgrades]
        ];
        const stats = $('results-stats');
        stats.innerHTML = '';
        const cell = (text, cls, color) => {
            const c = document.createElement('span');
            c.textContent = text;
            if (cls) c.className = cls;
            if (color) c.style.color = color;
            stats.appendChild(c);
        };
        cell('', 'head');
        cell(spectator ? 'TEAM 1' : 'YOU', 'head', f1.color);
        cell(spectator ? 'TEAM 2' : 'CPU', 'head', f2.color);
        for (const [label, a, b] of rows) { cell(label); cell(String(a)); cell(String(b)); }

        // Matches against the CPU count toward rank and achievements. Spectator games do not.
        const lines = [];
        let earned = [];
        let xp = null;   // XP before and after, for the bar animation
        $('results-xp').classList.add('hidden');
        if (!spectator) {
            const xpBefore = Progress.rank().xp;
            const res = Progress.record(gm.factionMap[1], gm.factionMap[2], gm.mapId, won, gm.simTime, {
                flawless: won && !this.matchFlags.lostPlanet,
                comeback: won && this.matchFlags.comeback,
                noUpgrades: won && t1.upgrades === 0
            });
            this.matchBadges.push(...res.badges);
            const seen = new Set();
            earned = this.matchBadges.filter(b => !seen.has(b.id) && seen.add(b.id));
            if (res.rankUp) lines.push('RANK UP: ' + res.rankUp);
            else if (res.newStar) lines.push('NEW MATCHUP BEATEN: ' + Progress.stars() + '/' + Progress.TOTAL);
            this.hud.refreshRank();
            this.renderXp(res);
            xp = { from: xpBefore, to: res.rank.xp };
        }

        const list = $('results-ach-list');
        list.innerHTML = '';
        for (const b of earned) {
            const item = document.createElement('div');
            item.className = 'results-ach-item';
            const n = document.createElement('span');
            n.textContent = b.name;
            const d = document.createElement('span');
            d.textContent = b.desc;
            item.append(n, d);
            list.appendChild(item);
        }
        list.scrollTop = 0;
        $('results-ach').classList.toggle('hidden', earned.length === 0);

        const extra = $('game-over-extra');
        extra.textContent = lines.join('\n');
        extra.classList.toggle('hidden', lines.length === 0);

        $('hud-top-center').inert = true;   // lock the HUD behind the results
        if (document.activeElement) document.activeElement.blur();
        $('game-over-modal').classList.remove('hidden');
        this.reveal.start(xp);
    }

    // XP breakdown, current rank and the bar toward the next step
    renderXp(res) {
        const $ = (id) => document.getElementById(id);
        const list = $('results-xp-lines');
        list.innerHTML = '';
        const add = (label, amount, cls) => {
            const a = document.createElement('span');
            const b = document.createElement('span');
            a.textContent = label;
            b.textContent = amount;
            if (cls) { a.className = cls; b.className = cls; }
            list.append(a, b);
        };
        for (const [label, amt] of res.xpLines) add(label, '+' + amt);
        add('TOTAL XP', '+' + res.xpGain, 'total');

        const r = res.rank;
        $('results-rank-name').textContent = r.name;
        $('results-rank-next').textContent = r.next ? (r.next.at - r.xp) + ' XP TO ' + r.next.name : 'TOP RANK';
        $('results-xp-fill').style.width = Math.round(r.frac * 100) + '%';
        $('results-xp').classList.remove('hidden');
    }

    clearScreen() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Title screen: the opening "OPEN SPACE WARS / ENTER" screen
    showTitleScreen() {
        this.state = 'MENU';
        this.hideResults();
        window.gameManager.stop();
        this.clearScreen();

        this.hud.hide();
        Viewport.update(this.canvas);
        this.closePauseMenu();
        this.closeSettings();
        this.closeHowTo();
        this.closeRecord();
        this.answerConfirm(false);

        document.getElementById('menu-title').style.display = 'flex';
        this.title.start();
        document.getElementById('menu-match-setup').style.display = 'none';
    }

    // Match setup screen: pick factions, arena and mode
    showMatchSetup() {
        this.state = 'MATCH_SETUP';
        this.title.stop();
        this.hideResults();
        window.gameManager.stop();
        this.clearScreen();

        this.hud.hide();
        Viewport.update(this.canvas);

        document.getElementById('menu-title').style.display = 'none';
        document.getElementById('menu-match-setup').style.display = 'flex';

        this.updateArcadeFactionDisplays();
        this.updateMenuFactionTheme();
        this.renderMapSlots();
        const dataBtn = document.getElementById('btn-export-data');
        dataBtn.classList.toggle('hidden', !window.GAME_CONFIG.DEV_TOOLS);   // DATA export is dev-only
        dataBtn.textContent = 'DATA (' + this.logger.count() + ')';
        this.updateRecordButton();

        if (!Settings.hasSeen('howto')) {   // first visit: show the controls once
            Settings.markSeen('howto');
            this.openHowTo();
        }
    }

    // Your record on the selected map, for the faction you control against the other one
    updateMatchupLine() {
        const line = document.getElementById('matchup-line');
        if (this.humanSide === 0) {
            line.className = 'matchup-line new';
            line.textContent = 'CPU VS CPU   NOT RECORDED';
            return;
        }
        const ids = [this.factionsList[this.p1FactionIndex], this.factionsList[this.p2FactionIndex]];
        if (this.humanSide === 2) ids.reverse();
        const w = Progress.winsOn(ids[0], ids[1], this.selectedSlotNum);
        const l = Progress.lossesOn(ids[0], ids[1], this.selectedSlotNum);
        const state = w > 0 ? 'beaten' : l > 0 ? 'unbeaten' : 'new';
        line.className = 'matchup-line ' + state;
        line.textContent = state === 'new' ? 'NOT PLAYED ON THIS MAP'
            : `${state === 'beaten' ? 'BEATEN' : 'NOT BEATEN'}   WINS ${w}   LOSSES ${l}`;
    }

    cycleMap(direction) {
        const n = this.registry.getAllMaps().length;
        this.selectedSlotNum = (this.selectedSlotNum - 1 + direction + n) % n + 1;
        this.renderMapSlots();
    }

    renderMapSlots() {
        const map = this.registry.getMap(this.selectedSlotNum);
        document.getElementById('map-name').textContent =
            `${this.selectedSlotNum}/${this.registry.getAllMaps().length}  ${map.name.toUpperCase()}`;
        this.drawMap();
    }

    // Draws the selected map's real layout (same scaling as the match) in the two chosen faction colors
    // Draws the selected map's real layout in the two chosen faction colors
    drawMap() {
        this.updateMatchupLine();
        this.drawMapOn(document.getElementById('map-preview'), this.selectedSlotNum);
    }

    drawMapOn(canvas, slot) {
        const cfg = window.GAME_CONFIG;
        const g = canvas.getContext('2d');
        const w = canvas.width, h = canvas.height;
        const s = w / cfg.WORLD_WIDTH;
        const colors = {
            0: NEUTRAL_FACTION.color,
            1: FACTION_DATA[this.factionsList[this.p1FactionIndex]].color,
            2: FACTION_DATA[this.factionsList[this.p2FactionIndex]].color
        };

        g.fillStyle = '#060912';
        g.fillRect(0, 0, w, h);

        // a few dim stars, the same ones every time for each map
        let seed = slot * 7919 + 1337;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < 90; i++) {
            g.fillStyle = `rgba(255,255,255,${0.1 + rand() * 0.25})`;
            g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 2, 2);
        }

        const r = Planet.DEFAULT_TIER_STATS[1].radius * s * App.MAP_PLANET_SCALE;
        for (const p of this.registry.getScaledMap(slot, cfg.WORLD_WIDTH, cfg.WORLD_HEIGHT).planets) {
            g.fillStyle = colors[p.owner];
            g.beginPath();
            g.arc(p.x * s, p.y * s, r, 0, Math.PI * 2);
            g.fill();
            if (p.owner !== 0) {   // ring around each starting base
                g.strokeStyle = colors[p.owner];
                g.lineWidth = 2;
                g.beginPath();
                g.arc(p.x * s, p.y * s, r + 6, 0, Math.PI * 2);
                g.stroke();
            }
        }
    }

    // Random factions and map, always player vs CPU, starts right away
    quickMatch() {
        if (this.humanSide === 0) this.setHumanSide(1);
        const n = this.factionsList.length;
        this.p1FactionIndex = Math.floor(Math.random() * n);
        this.p2FactionIndex = (this.p1FactionIndex + 1 + Math.floor(Math.random() * (n - 1))) % n;
        this.selectedSlotNum = 1 + Math.floor(Math.random() * this.registry.getAllMaps().length);
        this.updateArcadeFactionDisplays();
        this.updateMenuFactionTheme();
        this.renderMapSlots();
        this.launchSelectedMap();
        const name = (i) => FACTION_DATA[this.factionsList[i]].name;
        this.showToast('QUICK MATCH', `YOU: ${name(this.humanSide === 2 ? this.p2FactionIndex : this.p1FactionIndex)}  VS  ${name(this.humanSide === 2 ? this.p1FactionIndex : this.p2FactionIndex)}`);
    }

    launchSelectedMap() {
        const cfg = window.GAME_CONFIG;
        const scaledMap = this.registry.getScaledMap(this.selectedSlotNum, cfg.WORLD_WIDTH, cfg.WORLD_HEIGHT);

        // Playing the right side: you are still team 1 inside the game, so the two bases trade owners
        const right = this.humanSide === 2;
        if (right) scaledMap.planets = scaledMap.planets.map(p => ({ ...p, owner: p.owner ? 3 - p.owner : 0 }));
        const playerFaction = this.factionsList[right ? this.p2FactionIndex : this.p1FactionIndex];
        const enemyFaction = this.factionsList[right ? this.p1FactionIndex : this.p2FactionIndex];

        this.state = 'GAME';
        this.title.stop();
        this.clearScreen();
        this.hideResults();
        document.getElementById('menu-match-setup').style.display = 'none';

        this.hud.show();
        Viewport.update(this.canvas);

        this.matchFlags = { lostPlanet: false, comeback: false };
        this.matchBadges = [];
        window.gameManager.start(scaledMap, playerFaction, enemyFaction, this.gameMode);
        this.hud.refreshRank(this.gameMode === 'PLAYER_VS_CPU');
        this.logger.begin(window.gameManager, scaledMap.name);
    }

    loop(timestamp) {
        const deltaTime = (timestamp - this.lastTime) / 1000 || 0;
        this.lastTime = timestamp;

        if (this.state === 'MATCH_SETUP') {
            for (const demo of this.demos) demo.update(Math.min(deltaTime, 0.05));
        }

        if (this.state === 'GAME') {
            const gm = window.gameManager;
            // Time played: real seconds while a match vs the CPU is running and not paused
            if (gm.isRunning && gm.gameSpeed > 0 && gm.gameMode === 'PLAYER_VS_CPU' && !document.hidden) {
                this.showLadderHits(Progress.addTime(Math.min(deltaTime, 0.25)));
            }
            window.gameManager.update(deltaTime);
            this.hud.update();
            this.logger.tick();
        }

        requestAnimationFrame((ts) => this.loop(ts));
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
} else {
    window.app = new App();
}