// Plays the results screen out one piece at a time. App.showGameOver fills the whole screen first,
// so this only hides things and brings them back. finish() (the SKIP button) shows everything at once.
class ResultsReveal {
    constructor() {
        this.run = 0;            // changes whenever a sequence is cancelled
        this.saved = new Map();  // element -> its final text
        this.hidden = [];
        this.rankUp = null;
        document.getElementById('btn-results-skip').addEventListener('click', () => this.finish());
    }

    // xp = { from, to } for a match against the CPU, or null when watching
    async start(xp) {
        this.finish();
        const run = ++this.run;
        const $ = (id) => document.getElementById(id);
        const all = (q) => [...document.querySelectorAll(q)];
        const stats = all('#results-stats > span');
        const rows = [];
        for (let i = 3; i < stats.length; i += 3) rows.push(stats.slice(i, i + 3));
        const xpCells = all('#results-xp-lines > span');
        const achievements = all('#results-ach-list > div');

        // hide everything first (hidden things keep their space, so the box never changes size)
        const later = [$('game-over-msg'), ...all('.results-versus, .results-meta'), ...stats,
            ...all('#results-xp > *'), ...all('#results-ach > h3'), ...achievements, $('game-over-extra')];
        for (const el of later) this.hide(el);
        $('btn-results-skip').style.visibility = '';
        $('game-over-title').classList.add('blink');

        const alive = () => run === this.run;
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)).then(() => {
            if (!alive()) throw new Error('skipped');
        });

        try {
            await wait(900);
            for (const el of [$('game-over-msg'), ...all('.results-versus, .results-meta')]) { this.show(el); AudioManager.play('type_tick'); await wait(250); }
            stats.slice(0, 3).forEach(el => this.show(el));

            for (const [label, a, b] of rows) {
                await this.type(label, wait);
                await Promise.all([this.roll(a, wait), this.roll(b, wait)]);
                await wait(80);
            }

            if (xp) {
                await wait(500);
                const [title, lines, rankLine, bar] = all('#results-xp > *');
                await this.type(title, wait);
                this.show(lines);
                xpCells.forEach(el => this.hide(el));
                for (let i = 0; i < xpCells.length; i += 2) {
                    await this.type(xpCells[i], wait);
                    await this.roll(xpCells[i + 1], wait);
                    await wait(80);
                }
                await wait(500);
                await this.fillBar(xp, rankLine, bar, wait, alive);
            }

            await wait(500);
            this.show($('game-over-extra'));
            if (achievements.length) {   // no typing (or sound) for a hidden heading
                for (const el of all('#results-ach > h3')) await this.type(el, wait);
            }
            for (const el of achievements) {
                this.show(el);
                el.classList.add('pop');
                const list = el.parentElement;   // keep the newest one in view
                list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
                AudioManager.play('achievement');
                await wait(350);
            }
            this.finish();
        } catch (e) {
            if (e.message !== 'skipped') { this.finish(); throw e; }
        }
    }

    hide(el) {
        el.style.visibility = 'hidden';
        this.hidden.push(el);
    }

    show(el) {
        el.style.visibility = '';
    }

    // Typewriter. Keeps a blank character so an empty line does not collapse.
    async type(el, wait) {
        const full = el.textContent;
        this.saved.set(el, el.innerHTML);
        el.textContent = '\u00a0';
        this.show(el);
        for (let i = 1; i <= full.length; i++) {
            el.textContent = full.slice(0, i);
            if (full[i - 1] !== ' ') AudioManager.play('type_tick');
            await wait(30);
        }
        el.innerHTML = this.saved.get(el);
    }

    // Counts up from 0. Bigger numbers take a little longer, never more than 1.4 seconds.
    async roll(el, wait) {
        const full = el.textContent;
        const prefix = full.startsWith('+') ? '+' : '';
        const value = Number(full.replace('+', ''));
        this.saved.set(el, full);
        this.show(el);
        if (!value) return;
        const ms = Math.min(1400, 500 + 300 * Math.log10(value));
        const started = performance.now();
        let t = 0, last = 0;
        while (t < 1) {
            t = Math.min(1, (performance.now() - started) / ms);
            const shown = Math.round(value * t);
            el.textContent = prefix + shown;
            if (shown !== last) AudioManager.play('xp_tick');   // only when the number moves
            last = shown;
            await wait(30);
        }
    }

    // The XP bar climbs from the old total to the new one, stopping to celebrate each new rank
    async fillBar(xp, rankLine, bar, wait, alive) {
        const name = document.getElementById('results-rank-name');
        const next = document.getElementById('results-rank-next');
        const fill = document.getElementById('results-xp-fill');
        this.saved.set(name, name.textContent);
        this.saved.set(next, next.textContent);
        this.rankUp = { fill, width: fill.style.width };
        const emblem = document.getElementById('results-emblem');
        this.saved.set(emblem, emblem.innerHTML);

        const table = Progress.levelTable();
        const levelAt = (v) => table.filter(s => v >= s.at).length - 1;
        const paint = (v, level) => {
            const cur = table[level], up = table[level + 1];
            name.textContent = cur.name;
            emblem.innerHTML = RankEmblems.level(level, 36);
            next.textContent = up ? Math.ceil(up.at - v) + ' XP TO ' + up.name : 'TOP RANK';
            fill.style.width = (up ? Math.min(1, (v - cur.at) / (up.at - cur.at)) * 100 : 100) + '%';
        };

        // types a rank name out (the final text is already saved above, so SKIP still works)
        const spell = async (text) => {
            for (let i = 1; i <= text.length; i++) {
                name.textContent = text.slice(0, i);
                if (text[i - 1] !== ' ') AudioManager.play('type_tick');
                await wait(60);
            }
        };

        let level = levelAt(xp.from), value = xp.from;
        name.textContent = '\u00a0';
        next.textContent = '';
        this.show(rankLine);
        emblem.innerHTML = RankEmblems.level(level, 36);
        await spell(table[level].name);
        // type the "XP TO ..." line too; the unseen rest holds its space so the text does not slide
        paint(value, level);
        const line = next.textContent;
        const rest = document.createElement('span');
        rest.style.visibility = 'hidden';
        for (let i = 0; i <= line.length; i++) {
            rest.textContent = line.slice(i);
            next.replaceChildren(line.slice(0, i), rest);
            if (i && line[i - 1] !== ' ') AudioManager.play('type_tick');
            await wait(30);
        }
        next.textContent = line;
        this.show(bar);
        await wait(500);

        const speed = (xp.to - xp.from) / Math.min(3000, 1500 + (xp.to - xp.from) * 6);   // XP per ms
        let last = performance.now();
        while (value < xp.to) {
            await wait(16);
            const now = performance.now();
            const ceiling = table[level + 1] ? table[level + 1].at : Infinity;
            value = Math.min(xp.to, ceiling, value + (now - last) * speed);
            last = now;
            AudioManager.play('xp_tick');
            if (value >= ceiling) {
                fill.style.width = '100%';
                bar.classList.add('blink');
                AudioManager.play('rank_up');
                level++;
                next.textContent = 'NEW RANK UNLOCKED';
                emblem.innerHTML = RankEmblems.level(level, 36);
                await spell(table[level].name);
                rankLine.classList.add('blink');
                await wait(1400);
                bar.classList.remove('blink');
                rankLine.classList.remove('blink');
                last = performance.now();
            }
            if (alive()) paint(value, level);
        }
    }

    // Show the finished screen right away
    finish() {
        this.run++;
        for (const [el, html] of this.saved) el.innerHTML = html;
        this.saved.clear();
        for (const el of this.hidden) el.style.visibility = '';
        this.hidden = [];
        if (this.rankUp) this.rankUp.fill.style.width = this.rankUp.width;
        this.rankUp = null;
        for (const el of document.querySelectorAll('#game-over-modal .blink, #game-over-modal .pop')) el.classList.remove('blink', 'pop');
        document.getElementById('btn-results-skip').style.visibility = 'hidden';
    }
}
