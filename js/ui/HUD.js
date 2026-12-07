// In-game HUD: a small floating tab with the clock and the speed / pause / menu buttons,
// plus the backtick dev panel (only when GAME_CONFIG.DEV_TOOLS is on).
// It reads game state and shows it. It never changes the game, except through the speed buttons.
class HUD {
    constructor(gameManager) {
        this.gm = gameManager;
        this.lastSpeed = null;

        const $ = (id) => document.getElementById(id);
        this.el = {
            bar: $('hud-top-center'),
            timer: $('game-timer'),
            playPause: $('btn-play-pause'),
            speed1: $('btn-speed-1'),
            speed2: $('btn-speed-2'),
            speed3: $('btn-speed-3'),
            rankBox: $('hud-rank'),
            rankName: $('hud-rank-name'),
            rankPips: $('hud-rank-pips'),
            rankBadges: $('hud-rank-badges'),
            devPanel: $('dev-panel'),
            devT1: $('dev-t1'),
            devT2: $('dev-t2')
        };

        this.pips = [];
        for (let i = 0; i < Progress.RANKS.length; i++) {
            const pip = document.createElement('i');
            this.el.rankPips.appendChild(pip);
            this.pips.push(pip);
        }
        this.bindButtons();
    }

    bindButtons() {
        const gm = this.gm;
        const el = this.el;
        // Buttons give up focus after a click, so the Space key can't "press" them a second time
        const on = (btn, fn) => btn.addEventListener('click', () => { fn(); btn.blur(); });
        on(el.playPause, () => gm.togglePause());
        on(el.speed1, () => gm.setSpeed(1));
        on(el.speed2, () => gm.setSpeed(2));
        on(el.speed3, () => gm.setSpeed(3));
    }

    // Only touch the page when the text actually changed
    setText(el, text) {
        if (el.textContent !== text) el.textContent = text;
    }

    show() {
        this.lastSpeed = null; // force the speed buttons to refresh
        this.el.bar.classList.remove('hidden');
    }

    hide() {
        this.el.bar.classList.add('hidden');
    }

    // Rank box next to the buttons: rank name, one pip per rank reached, badges earned.
    // visible = true/false to show or hide it (hidden in spectator games), omit to just refresh.
    refreshRank(visible) {
        const el = this.el;
        if (visible !== undefined) el.rankBox.classList.toggle('hidden', !visible);
        const r = Progress.rank();
        this.setText(el.rankName, r.name);
        this.setText(el.rankBadges, Progress.badgeCount() + '/' + Progress.badgeTotal());
        this.pips.forEach((pip, i) => pip.classList.toggle('on', i <= r.index));
    }

    toggleDevPanel() {
        this.el.devPanel.classList.toggle('hidden');
    }

    // Called every frame while a match is running
    update() {
        const gm = this.gm;
        const el = this.el;

        // Clock: game time, so it runs faster at 2X / 3X and stops when paused (the Quick Strike badge uses the same time)
        const totalSecs = Math.floor(gm.simTime);
        const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0');
        const secs = String(totalSecs % 60).padStart(2, '0');
        this.setText(el.timer, `${mins}:${secs}`);

        // Speed buttons (only when the speed changes)
        if (gm.gameSpeed !== this.lastSpeed) {
            this.lastSpeed = gm.gameSpeed;
            const paused = (gm.gameSpeed === 0);
            el.playPause.textContent = paused ? 'Play' : 'Pause';
            el.playPause.classList.toggle('active', paused);
            el.speed1.classList.toggle('active', !paused && gm.gameSpeed === 1);
            el.speed2.classList.toggle('active', !paused && gm.gameSpeed === 2);
            el.speed3.classList.toggle('active', !paused && gm.gameSpeed === 3);
        }

        this.updateDevPanel();
    }

    updateDevPanel() {
        const gm = this.gm;
        if (this.el.devPanel.classList.contains('hidden')) return;

        const durationMins = Math.max(0.05, gm.simTime / 60);
        const fill = (el, teamId, ai) => {
            const t = gm.telemetry.summary['team' + teamId];
            const planets = gm.planets.filter(p => p.owner === teamId).length;
            el.innerHTML =
                `<div>AI: ${ai ? ai.currentState : 'HUMAN_PLAYER'}</div>` +
                `<div>PLANETS: ${planets}  SHIPS: ${gm.frameStats.teamShips[teamId] || 0}</div>` +
                `<div>SPAWNED: ${t.shipsSpawned}  SPM: ${(t.shipsSpawned / durationMins).toFixed(1)}</div>` +
                `<div>KILLS: ${t.shipsKilled}  LOST: ${t.shipsLost}</div>` +
                `<div>DMG OUT: ${Math.round(t.damageDealt)}  IN: ${Math.round(t.damageReceived)}</div>` +
                `<div>CAPTURES: ${t.planetsCaptured}  UPGRADES: ${t.upgrades}</div>`;
        };

        fill(this.el.devT1, 1, gm.aiController1);
        fill(this.el.devT2, 2, gm.aiController2);
    }
}
