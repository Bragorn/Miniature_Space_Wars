class App {
    // Faction card stats. All values come from FACTION_DATA and the level 1 planet stats, nothing is changed.
    // The bar length compares a faction to the other five (longest = the highest value in the game).
    static FACTION_STATS = [
        { label: 'DURABILITY',   get: f => f.hp / f.laserDamage,
          text: v => { const n = Number(v.toFixed(1)); return n + (n === 1 ? ' HIT' : ' HITS'); } },
        { label: 'PRODUCTION',   get: f => 60 / (Planet.DEFAULT_TIER_STATS[1].spawnInterval * f.spawnIntervalMult),
          text: v => Math.round(v) + '/MIN' },
        { label: 'CAPTURE COST', get: f => f.neutralCaptureCost,
          text: v => v + ' SHIPS' },
        { label: 'PLANET HP',    get: f => Math.max(1, Math.round(Planet.DEFAULT_TIER_STATS[1].maxHP * f.planetHpMult)),
          text: v => v + ' HP' },
        { label: 'UPGRADE COST', get: f => Math.round(Planet.DEFAULT_TIER_STATS[1].upgradeCost * f.upgradeCostMult),
          text: v => v + ' SHIPS' }
    ];

    static THUMB_W = 320;              // map thumbnail drawing size (shown smaller; 16:9 like the arena)
    static THUMB_H = 180;
    static THUMB_PLANET_SCALE = 1.4;   // planets drawn a bit larger than true size so they read at thumbnail size

    constructor() {
        this.canvas = document.getElementById('game');
        this.ctx = this.canvas.getContext('2d');

        this.state = 'MENU';
        this.selectedSlotNum = 1;
        this.lastTime = performance.now();
        this.speedBeforeExit = 1;
        this.matchFlags = { lostPlanet: false, comeback: false };   // tracked per match for the Flawless / Comeback achievements
        this.mapProg = new Map();   // map slot -> the progress tag on its picture
        this.matchBadges = [];   // achievements earned during the current match (shown on the results screen)

        this.factionsList = [];
        this.p1FactionIndex = 0;
        this.p2FactionIndex = 1;
        this.gameMode = 'PLAYER_VS_CPU';

        this.registry = new MapRegistry();
        this.logger = new MatchLogger();
        this.hud = new HUD(window.gameManager);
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
        $('btn-results-menu').addEventListener('click', () => this.showTitleScreen());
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

        // Arcade Mode Toggle Button
        $('btn-toggle-gamemode').addEventListener('click', () => {
            this.gameMode = (this.gameMode === 'PLAYER_VS_CPU') ? 'CPU_VS_CPU' : 'PLAYER_VS_CPU';

            if (this.gameMode === 'CPU_VS_CPU') {
                $('btn-toggle-gamemode').textContent = 'SPECTATOR (CPU VS CPU)';
                $('p1-header-label').textContent = 'CPU 1 (TEAM 1)';
                $('p2-header-label').textContent = 'CPU 2 (TEAM 2)';
            } else {
                $('btn-toggle-gamemode').textContent = 'PLAYER VS CPU';
                $('p1-header-label').textContent = 'PLAYER 1';
                $('p2-header-label').textContent = 'CPU ENEMY';
            }
        });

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
        $('btn-pause-howto').addEventListener('click', () => this.openHowTo());
        $('btn-setup-settings').addEventListener('click', () => this.openSettings());
        $('btn-setup-howto').addEventListener('click', () => this.openHowTo());
        $('btn-howto-close').addEventListener('click', () => this.closeHowTo());
        $('howto-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) this.closeHowTo(); });
        $('btn-setup-record').addEventListener('click', () => this.openRecord());
        $('btn-record-close').addEventListener('click', () => this.closeRecord());
        $('record-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) this.closeRecord(); });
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
            if (this.isOpen('record-modal')) { e.preventDefault(); this.closeRecord(); return; }
            if (this.isOpen('settings-modal')) { e.preventDefault(); this.closeSettings(); return; }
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

    // The RECORD button on the setup screen says NEW while there are achievements nobody has looked at yet
    updateRecordButton() {
        document.getElementById('btn-setup-record').textContent = Progress.unseenCount() > 0 ? 'CAREER (NEW)' : 'CAREER';
    }

    renderRecord() {
        const rank = Progress.rank();
        document.getElementById('record-rank').textContent = `RANK: ${rank.name}   XP: ${rank.xp}   MATCHUPS BEATEN: ${rank.stars}/${Progress.TOTAL}`;
        document.getElementById('record-next').textContent = rank.next
            ? `Next rank: ${rank.next.name} at ${rank.next.at} XP (${rank.next.at - rank.xp} to go)`
            : 'Highest rank reached';

        const table = document.getElementById('record-grid');
        table.innerHTML = '';
        const head = table.insertRow();
        head.insertCell();
        for (const e of Progress.factionIds()) {
            const c = head.insertCell();
            c.textContent = Progress.SHORT[e];
            c.style.color = FACTION_DATA[e].color;
        }
        for (const row of Progress.grid()) {
            const tr = table.insertRow();
            const h = tr.insertCell();
            h.textContent = Progress.SHORT[row.faction];
            h.style.color = FACTION_DATA[row.faction].color;
            for (const cell of row.cells) {
                const td = tr.insertCell();
                td.className = 'rc ' + cell.state;
                td.textContent = cell.state === 'self' ? '-' : cell.state === 'none' ? '.' : cell.w + '-' + cell.l;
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
        head.appendChild(el('ach-name', fam.title));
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
        this.confirmYes = onYes;
        document.getElementById('confirm-text').textContent = text;
        document.getElementById('confirm-modal').classList.remove('hidden');
        document.getElementById('btn-confirm-no').focus();   // safe default for Enter/Space
    }

    answerConfirm(yes) {
        const fn = this.confirmYes;
        this.confirmYes = null;
        document.getElementById('confirm-modal').classList.add('hidden');
        if (yes && fn) fn();
        else if (document.activeElement) document.activeElement.blur();
    }

    // Two questions in a row: nothing is erased unless both are answered Yes
    askResetProgress() {
        this.askConfirm('Reset ALL progress? Your record, achievements and rank will be erased.', () => {
            this.askConfirm('Are you sure? This cannot be undone.', () => {
                Progress.reset();
                document.getElementById('reset-msg').textContent = 'Progress reset.';
                this.updateMapProgress();
                this.updateRecordButton();
            });
        });
    }

    // ---------- how to play ----------
    openHowTo() {
        document.getElementById('howto-modal').classList.remove('hidden');
        document.getElementById('btn-howto-close').focus();
    }

    closeHowTo() {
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

    updateArcadeFactionDisplays() {
        const f1 = FACTION_DATA[this.factionsList[this.p1FactionIndex]];
        const f2 = FACTION_DATA[this.factionsList[this.p2FactionIndex]];

        document.getElementById('p1-faction-display').textContent = f1.name.toUpperCase();
        document.getElementById('p2-faction-display').textContent = f2.name.toUpperCase();
        document.getElementById('p1-faction-display').style.color = f1.color;
        document.getElementById('p2-faction-display').style.color = f2.color;
        this.renderFactionInfo('p1-faction-info', f1);
        this.renderFactionInfo('p2-faction-info', f2);
    }

    // Tagline plus five stat bars for one faction card
    renderFactionInfo(boxId, f) {
        const box = document.getElementById(boxId);
        box.innerHTML = '';
        box.title = 'Bars compare this faction to the other five';

        const tag = document.createElement('div');
        tag.className = 'faction-tagline';
        tag.textContent = f.tagline;
        box.appendChild(tag);

        const all = Object.values(FACTION_DATA);
        for (const stat of App.FACTION_STATS) {
            const max = Math.max(...all.map(stat.get));
            const v = stat.get(f);

            const row = document.createElement('div');
            row.className = 'stat-row';
            const label = document.createElement('span');
            label.textContent = stat.label;
            const bar = document.createElement('div');
            bar.className = 'stat-bar';
            const fill = document.createElement('div');
            fill.className = 'stat-fill';
            fill.style.width = Math.max(6, Math.round(100 * v / max)) + '%';
            fill.style.background = f.color;
            bar.appendChild(fill);
            const val = document.createElement('span');
            val.className = 'stat-val';
            val.textContent = stat.text(v);
            row.append(label, bar, val);
            box.appendChild(row);
        }
    }

    updateMenuFactionTheme() {
        const f1 = FACTION_DATA[this.factionsList[this.p1FactionIndex]];
        const f2 = FACTION_DATA[this.factionsList[this.p2FactionIndex]];

        const teamHome = document.querySelector('.team-home');
        teamHome.style.borderColor = f1.color;
        teamHome.querySelector('.team-header').style.color = f1.color;

        const teamAway = document.querySelector('.team-away');
        teamAway.style.borderColor = f2.color;
        teamAway.querySelector('.team-header').style.color = f2.color;

        this.drawMapThumbs();   // bases on the thumbnails use the team colors
        this.updateMapProgress();
    }

    // Black or white, whichever reads better on top of a faction color
    static inkFor(hex) {
        const n = parseInt(hex.slice(1), 16);
        const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
        return lum > 110 ? '#000000' : '#ffffff';
    }

    hideResults() {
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
        $('results-xp').classList.add('hidden');
        if (!spectator) {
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
        }

        const list = $('results-ach-list');
        list.innerHTML = '';
        const MAX_SHOWN = 6;
        for (const b of earned.slice(0, MAX_SHOWN)) {
            const item = document.createElement('div');
            item.className = 'results-ach-item';
            const n = document.createElement('span');
            n.textContent = b.name;
            const d = document.createElement('span');
            d.textContent = b.desc;
            item.append(n, d);
            list.appendChild(item);
        }
        if (earned.length > MAX_SHOWN) {
            const more = document.createElement('div');
            more.className = 'results-ach-more';
            more.textContent = `+${earned.length - MAX_SHOWN} MORE (SEE CAREER)`;
            list.appendChild(more);
        }
        $('results-ach').classList.toggle('hidden', earned.length === 0);

        const extra = $('game-over-extra');
        extra.textContent = lines.join('\n');
        extra.classList.toggle('hidden', lines.length === 0);

        $('hud-top-center').inert = true;   // lock the HUD behind the results
        if (document.activeElement) document.activeElement.blur();
        $('game-over-modal').classList.remove('hidden');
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
        if (res.rankUp) AudioManager.play('rank_up');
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

        document.getElementById('menu-title').style.display = 'block';
        document.getElementById('menu-match-setup').style.display = 'none';
    }

    // Match setup screen: pick factions, arena and mode
    showMatchSetup() {
        this.state = 'MATCH_SETUP';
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

    // Map picker: one thumbnail per map, built once. Later calls only move the highlight.
    // (Rebuilding them under the mouse made the hover sound fire on every click.)
    renderMapSlots() {
        const container = document.getElementById('slot-buttons');
        const maps = this.registry.getAllMaps();

        if (container.children.length === 0) {
            maps.forEach((map, idx) => {
                const slotNum = idx + 1;
                const btn = document.createElement('button');
                btn.className = 'map-thumb';
                btn.dataset.slot = slotNum;
                btn.title = map.name;

                const canvas = document.createElement('canvas');
                canvas.width = App.THUMB_W;
                canvas.height = App.THUMB_H;

                const name = document.createElement('span');
                name.className = 'map-thumb-name';
                name.textContent = map.name;

                const prog = document.createElement('span');
                prog.className = 'map-thumb-prog';
                this.mapProg.set(slotNum, prog);

                btn.append(canvas, name, prog);
                btn.onclick = () => {
                    this.selectedSlotNum = slotNum;
                    this.renderMapSlots();
                };
                container.appendChild(btn);
            });
        }

        for (const btn of container.children) {
            btn.classList.toggle('selected', Number(btn.dataset.slot) === this.selectedSlotNum);
        }
        document.getElementById('map-description').textContent = maps[this.selectedSlotNum - 1].description;
        this.drawMapThumbs();
        this.updateMapProgress();
    }

    // Progress on each map (from the saved results): a tag on every picture, and a line for the selected map
    updateMapProgress() {
        if (this.mapProg.size === 0) return;
        const total = Progress.TOTAL;
        for (const [slot, tag] of this.mapProg) {
            const n = Progress.mapCells(slot);
            const conquered = Progress.mapConquest(slot);
            tag.textContent = (!conquered && Progress.mapClear(slot) ? 'CLEAR ' : '') + n + '/' + total;
            tag.classList.toggle('done', conquered);
        }

        const id = this.selectedSlotNum;
        const f1 = this.factionsList[this.p1FactionIndex];
        const f2 = this.factionsList[this.p2FactionIndex];
        const others = this.factionsList.filter(e => e !== f1);
        const beaten = others.filter(e => Progress.winsOn(f1, e, id) > 0).length;
        const w = Progress.winsOn(f1, f2, id), l = Progress.lossesOn(f1, f2, id);
        const parts = [
            `${Progress.mapCells(id)}/${total} MATCHUPS WON`,
            `AS ${Progress.SHORT[f1]}: ${beaten}/${others.length} BEATEN`,
            w + l === 0 ? 'THIS MATCHUP: NOT PLAYED' : `THIS MATCHUP: ${w}-${l}`
        ];
        if (Progress.mapConquest(id)) parts.push('CONQUERED');
        else if (Progress.mapClear(id)) parts.push('CLEARED');
        document.getElementById('map-progress').textContent = parts.join('   ');
    }

    // Draws every map's real layout (same scaling as the match) in the two chosen faction colors
    drawMapThumbs() {
        const container = document.getElementById('slot-buttons');
        if (container.children.length === 0) return;

        const cfg = window.GAME_CONFIG;
        const colors = {
            0: NEUTRAL_FACTION.color,
            1: FACTION_DATA[this.factionsList[this.p1FactionIndex]].color,
            2: FACTION_DATA[this.factionsList[this.p2FactionIndex]].color
        };
        const planetR = Planet.DEFAULT_TIER_STATS[1].radius;

        for (const btn of container.children) {
            const slot = Number(btn.dataset.slot);
            const canvas = btn.querySelector('canvas');
            const g = canvas.getContext('2d');
            const w = canvas.width, h = canvas.height;
            const s = w / cfg.WORLD_WIDTH;

            g.fillStyle = '#060912';
            g.fillRect(0, 0, w, h);

            // a few dim stars, the same ones every time for each map
            let seed = slot * 7919 + 1337;
            const rand = () => {
                seed = (seed * 1664525 + 1013904223) >>> 0;
                return seed / 4294967296;
            };
            for (let i = 0; i < 40; i++) {
                g.fillStyle = `rgba(255,255,255,${0.1 + rand() * 0.25})`;
                g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 2, 2);
            }

            const planets = this.registry.getScaledMap(slot, cfg.WORLD_WIDTH, cfg.WORLD_HEIGHT).planets;
            for (const p of planets) {
                const x = p.x * s, y = p.y * s, r = planetR * s * App.THUMB_PLANET_SCALE;
                g.fillStyle = colors[p.owner];
                g.beginPath();
                g.arc(x, y, r, 0, Math.PI * 2);
                g.fill();
                if (p.owner !== 0) {   // ring around each starting base
                    g.strokeStyle = colors[p.owner];
                    g.lineWidth = 2;
                    g.beginPath();
                    g.arc(x, y, r + 4, 0, Math.PI * 2);
                    g.stroke();
                }
            }
        }
    }

    // Random factions and map, always player vs CPU, starts right away
    quickMatch() {
        if (this.gameMode !== 'PLAYER_VS_CPU') document.getElementById('btn-toggle-gamemode').click();
        const n = this.factionsList.length;
        this.p1FactionIndex = Math.floor(Math.random() * n);
        this.p2FactionIndex = (this.p1FactionIndex + 1 + Math.floor(Math.random() * (n - 1))) % n;
        this.selectedSlotNum = 1 + Math.floor(Math.random() * this.registry.getAllMaps().length);
        this.updateArcadeFactionDisplays();
        this.updateMenuFactionTheme();
        this.renderMapSlots();
        this.launchSelectedMap();
        const name = (i) => FACTION_DATA[this.factionsList[i]].name;
        this.showToast('QUICK MATCH', `YOU: ${name(this.p1FactionIndex)}  VS  ${name(this.p2FactionIndex)}`);
    }

    launchSelectedMap() {
        const cfg = window.GAME_CONFIG;
        const scaledMap = this.registry.getScaledMap(this.selectedSlotNum, cfg.WORLD_WIDTH, cfg.WORLD_HEIGHT);

        const playerFaction = this.factionsList[this.p1FactionIndex];
        const enemyFaction = this.factionsList[this.p2FactionIndex];

        this.state = 'GAME';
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