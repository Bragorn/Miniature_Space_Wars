class App {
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

        this.factionsList = [];
        this.p1FactionIndex = 0;
        this.p2FactionIndex = 1;
        this.gameMode = 'PLAYER_VS_CPU';

        this.registry = new MapRegistry();
        this.logger = new MatchLogger();
        this.hud = new HUD(window.gameManager);
        window.gameManager.onGameOver = (winningTeam) => this.showGameOver(winningTeam);
        this.initFactions();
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
        $('btn-new-match').addEventListener('click', () => {
            $('game-over-modal').classList.add('hidden');
            this.showMatchSetup();
        });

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

        // In-Game ESC Exit Menu Bindings
        $('btn-esc-menu').addEventListener('click', () => this.openExitModal());
        $('btn-exit-yes').addEventListener('click', () => {
            this.logger.finish('abandoned');
            this.closeExitModal();
            this.showMatchSetup();
        });
        $('btn-exit-no').addEventListener('click', () => this.resumeFromExitModal());
    }

    // Keyboard: 1/2/3 = speed, Space = pause / play, Esc = menu (Esc again = back to the game),
    // backtick = dev panel (only when DEV_TOOLS is on)
    onKeyDown(e) {
        const cfg = window.GAME_CONFIG;
        const gm = window.gameManager;

        if (e.key === '`') {
            if (cfg.DEV_TOOLS) this.hud.toggleDevPanel();
            return;
        }
        if (this.state !== 'GAME' || e.repeat) return;

        const exitOpen = !document.getElementById('exit-confirm-modal').classList.contains('hidden');
        if (e.key === 'Escape') {
            e.preventDefault();
            if (exitOpen) this.resumeFromExitModal();
            else if (gm.isRunning) this.openExitModal();
            return;
        }
        if (exitOpen || !gm.isRunning) return;

        if (e.key === ' ') {
            e.preventDefault();
            gm.togglePause();
        } else if (e.key === '1' || e.key === '2' || e.key === '3') {
            gm.setSpeed(Number(e.key));
        }
    }

    resumeFromExitModal() {
        this.closeExitModal();
        window.gameManager.setSpeed(this.speedBeforeExit);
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
    }

    openExitModal() {
        const modal = document.getElementById('exit-confirm-modal');
        if (!modal.classList.contains('hidden')) return; // already open

        this.speedBeforeExit = window.gameManager.gameSpeed;
        window.gameManager.setSpeed(0); // Auto-pause

        document.getElementById('hud-top-center').inert = true; // lock the HUD
        modal.classList.remove('hidden');
        document.getElementById('btn-exit-no').focus();         // safe default for Enter/Space
    }

    // Game-over popup (the sim calls this through gameManager.onGameOver)
    showGameOver(winningTeam) {
        this.logger.finish('finished', winningTeam);
        const gm = window.gameManager;
        const modal = document.getElementById('game-over-modal');
        const title = document.getElementById('game-over-title');
        const msg = document.getElementById('game-over-msg');

        const winner = FACTION_DATA[gm.factionMap[winningTeam]];
        const totalSecs = Math.floor(gm.gameTime);
        const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0');
        const secs = String(totalSecs % 60).padStart(2, '0');

        if (gm.gameMode === 'CPU_VS_CPU') {
            title.textContent = `${winner.name.toUpperCase()} VICTORIOUS`;
            msg.textContent = `Automated spectator match ended in ${mins}:${secs}.`;
        } else {
            const isVictory = (winningTeam === 1);
            title.textContent = isVictory ? 'VICTORY' : 'DEFEAT';
            msg.textContent = isVictory
                ? `System secured in ${mins}:${secs}!`
                : `Fleet wiped out after ${mins}:${secs}.`;
        }
        title.style.color = winner.color;

        modal.classList.remove('hidden');
    }

    closeExitModal() {
        document.getElementById('exit-confirm-modal').classList.add('hidden');
        document.getElementById('hud-top-center').inert = false; // unlock the HUD
    }

    clearScreen() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Title screen: the opening "OPEN SPACE WARS / ENTER" screen
    showTitleScreen() {
        this.state = 'MENU';
        window.gameManager.stop();
        this.clearScreen();

        this.hud.hide();
        Viewport.update(this.canvas);
        document.getElementById('exit-confirm-modal').classList.add('hidden');

        document.getElementById('menu-title').style.display = 'block';
        document.getElementById('menu-match-setup').style.display = 'none';
    }

    // Match setup screen: pick factions, arena and mode
    showMatchSetup() {
        this.state = 'MATCH_SETUP';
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

                btn.append(canvas, name);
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

    launchSelectedMap() {
        const cfg = window.GAME_CONFIG;
        const scaledMap = this.registry.getScaledMap(this.selectedSlotNum, cfg.WORLD_WIDTH, cfg.WORLD_HEIGHT);

        const playerFaction = this.factionsList[this.p1FactionIndex];
        const enemyFaction = this.factionsList[this.p2FactionIndex];

        this.state = 'GAME';
        this.clearScreen();
        document.getElementById('game-over-modal').classList.add('hidden');
        document.getElementById('menu-match-setup').style.display = 'none';

        this.hud.show();
        Viewport.update(this.canvas);

        window.gameManager.start(scaledMap, playerFaction, enemyFaction, this.gameMode);
        this.logger.begin(window.gameManager, scaledMap.name);
    }

    loop(timestamp) {
        const deltaTime = (timestamp - this.lastTime) / 1000 || 0;
        this.lastTime = timestamp;

        if (this.state === 'GAME') {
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