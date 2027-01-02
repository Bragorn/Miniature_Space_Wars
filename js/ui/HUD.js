// In-game HUD: a small floating tab with the clock and the speed / pause / menu buttons,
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
            rankName: $('hud-rank-name')
        };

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

    // Small profile card with your rank name. visible = true/false to show or hide it, omit to just refresh.
    refreshRank(visible) {
        const el = this.el;
        if (visible !== undefined) el.rankBox.classList.toggle('hidden', !visible);
        this.setText(el.rankName, Progress.rank().name);
        document.getElementById('hud-emblem').innerHTML = RankEmblems.level(Progress.rank().level, 24);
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
    }
}
