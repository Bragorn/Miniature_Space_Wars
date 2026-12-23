// Local progress, saved in the browser. Spectator games never count.
//
// What is saved:
//   w / l   wins and losses per faction pair (any map). Rank is worked out from these.
//   wm / lm wins and losses per "yourFaction|enemy|mapId" (the 300 matchups)
//   maps    maps you have won on
//   stats   lifetime counters (kills, ships lost, captures, upgrades, wins, matches, seconds played, streaks)
//   extra   one-time badges handed out during a match
//   seen    badges the player has already looked at on the Record screen (the rest show as NEW)
// Every badge is worked out from that data, so there is nothing else to keep in sync.
const Progress = {
    KEY: 'osw_progress_v1',
    QUICK_SECONDS: 240,   // "Quick Strike" badge: win in under this many seconds of game time
    SAVE_DELAY: 2000,     // ms: counters that change often (kills, time) are saved a moment after the last change
    SHORT: { REMNANTS: 'REM', MOUNTAINBORN: 'MTN', VESPID: 'VSP', PROTOCOL: 'PRO', STATIC: 'STA', CROWN: 'CRN' },
    // Ranks: each rank name has TIERS_PER_RANK stripes (PILOT I, PILOT II ...). Total steps = ranks x stripes.
    RANKS: [
        { name: 'RECRUIT' }, { name: 'PILOT' }, { name: 'LIEUTENANT' },
        { name: 'CAPTAIN' }, { name: 'COMMANDER' }, { name: 'ADMIRAL' }
    ],
    TIERS_PER_RANK: 3,        // 2 = 12 steps, 3 = 18 steps, 1 = just the 6 names
    XP_STEP_BASE: 100,        // XP for the first promotion
    XP_STEP_GROWTH: 75,       // each later promotion costs this much more than the one before
    // XP per match against the CPU. Set any bonus to 0 to switch it off.
    XP: { finish: 25, win: 75, newMatchup: 100, flawless: 20, comeback: 20, quick: 20 },

    BREAKER_KILLS: 500,   // "Shipbreaker" badge: enemy ships destroyed in one match

    // One-time badges handed out during or at the end of a match (Progress.award or the opts of record)
    EXTRA: [
        { id: 'full_power', name: 'FULL POWER',  desc: 'Upgrade a planet to level 3' },
        { id: 'breaker',    name: 'SHIPBREAKER', desc: 'Destroy 500 enemy ships in one match' },
        { id: 'flawless',   name: 'FLAWLESS',    desc: 'Win without losing a planet' },
        { id: 'comeback',   name: 'COMEBACK',    desc: 'Win after being down to one planet' },
        { id: 'no_upgrades', name: 'NO FRILLS',  desc: 'Win without upgrading any planet' }
    ],

    STAT_KEYS: ['kills', 'lost', 'captures', 'upgrades', 'wins', 'matches', 'secs', 'streak', 'bestStreak', 'xp'],

    // Ladders: one badge family each, one badge per step. stat = which counter fills it.
    LADDERS: [
        { id: 'kills',    label: 'KILLS',       stat: 'kills',      first: 'FIRST KILL',
          steps: [1, 10, 100, 1000, 10000, 100000, 1000000],
          desc: n => `Destroy ${Progress.fmt(n)} enemy ship${n === 1 ? '' : 's'}` },
        { id: 'lost',     label: 'LOSSES',      stat: 'lost',       first: 'FIRST LOSS',
          steps: [1, 10, 100, 1000, 10000, 100000, 1000000],
          desc: n => `Lose ${Progress.fmt(n)} of your ships` },
        { id: 'captures', label: 'CAPTURES',    stat: 'captures',   first: 'FIRST CAPTURE',
          steps: [1, 10, 100, 1000, 10000],
          desc: n => `Capture ${Progress.fmt(n)} planet${n === 1 ? '' : 's'}` },
        { id: 'upgrades', label: 'UPGRADES',    stat: 'upgrades',   first: 'FIRST UPGRADE',
          steps: [1, 10, 100, 1000],
          desc: n => `Upgrade planets ${Progress.fmt(n)} time${n === 1 ? '' : 's'}` },
        { id: 'wins',     label: 'WINS',        stat: 'wins',       first: 'FIRST VICTORY',
          steps: [1, 10, 50, 100, 300],
          desc: n => `Win ${Progress.fmt(n)} match${n === 1 ? '' : 'es'} against the CPU` },
        { id: 'time',     label: 'TIME PLAYED', stat: 'secs',
          steps: [3600, 36000, 180000, 360000, 1800000],
          tag: n => (n / 3600) + 'H',
          desc: n => `Play ${n / 3600} hour${n === 3600 ? '' : 's'} (pauses not counted)` },
        { id: 'streak',   label: 'WIN STREAK',  stat: 'bestStreak',
          steps: [3, 5, 10],
          desc: n => `Win ${n} matches in a row` }
    ],

    data: null,
    _list: null,
    _levels: null,
    _timer: null,

    fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); },
    blankStats() { const s = {}; for (const k of this.STAT_KEYS) s[k] = 0; return s; },
    blank() { return { w: {}, l: {}, maps: {}, wm: {}, lm: {}, fastest: null, extra: {}, seen: {}, stats: this.blankStats() }; },
    factionIds() { return Object.keys(FACTION_DATA); },
    get TOTAL() { const n = this.factionIds().length; return n * (n - 1); },
    wmKey(mine, enemy, mapId) { return mine + '|' + enemy + '|' + mapId; },

    // ---------- save / load ----------
    load() {
        let raw = null;
        try { raw = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { raw = null; }
        const d = this.blank();
        if (raw && typeof raw === 'object') {
            const ids = this.factionIds();
            const mapCount = GAME_MAPS.length;
            for (const key of ['w', 'l']) {
                for (const f of ids) for (const e of ids) {
                    const n = raw[key] && raw[key][f] && raw[key][f][e];
                    if (f !== e && typeof n === 'number' && n > 0) (d[key][f] = d[key][f] || {})[e] = Math.max(1, Math.floor(n));
                }
            }
            // per-map results: only keep entries that match a real faction pair and map
            for (const key of ['wm', 'lm']) {
                const src = raw[key];
                if (!src || typeof src !== 'object') continue;
                for (const f of ids) for (const e of ids) {
                    if (f === e) continue;
                    for (let m = 1; m <= mapCount; m++) {
                        const k = this.wmKey(f, e, m);
                        const n = src[k];
                        if (typeof n === 'number' && n > 0) d[key][k] = Math.max(1, Math.floor(n));
                    }
                }
            }
            for (let i = 1; i <= mapCount; i++) if (raw.maps && raw.maps[i]) d.maps[i] = true;
            if (typeof raw.fastest === 'number' && raw.fastest > 0) d.fastest = raw.fastest;
            for (const b of this.EXTRA) if (raw.extra && raw.extra[b.id]) d.extra[b.id] = true;

            const st = raw.stats || {};
            for (const k of this.STAT_KEYS) {
                const v = st[k];
                if (typeof v === 'number' && Number.isFinite(v) && v > 0) d.stats[k] = v;
            }

            // Older saves have no counters, but the win/loss tables still say how many matches were played
            let sumW = 0, sumL = 0;
            for (const f in d.w) for (const e in d.w[f]) sumW += d.w[f][e];
            for (const f in d.l) for (const e in d.l[f]) sumL += d.l[f][e];
            d.stats.wins = Math.max(d.stats.wins, sumW);
            d.stats.matches = Math.max(d.stats.matches, sumW + sumL);
        }
        this.data = d;

        // NEW markers: anything already earned when this save was made counts as seen
        const earnedNow = this.earned();
        if (raw && typeof raw === 'object') {
            if (raw.seen && typeof raw.seen === 'object') {
                for (const id in raw.seen) if (raw.seen[id] && earnedNow[id]) d.seen[id] = true;
            } else {
                for (const id in earnedNow) if (earnedNow[id]) d.seen[id] = true;
            }
        }
    },

    save() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { /* full or blocked */ }
    },

    // Something changed that happens often: save a moment later instead of on every kill
    touch() {
        if (!this._timer) this._timer = setTimeout(() => { this._timer = null; this.save(); }, this.SAVE_DELAY);
    },

    // Save right now if a save is waiting (tab hidden, page closing)
    flush() {
        if (this._timer) this.save();
    },

    reset() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this.data = this.blank();
        try { localStorage.removeItem(this.KEY); } catch (e) { /* ignore */ }
    },

    // ---------- reading ----------
    count(key, mine, enemy) { return ((this.data[key][mine] || {})[enemy]) || 0; },
    winsOn(mine, enemy, mapId) { return this.data.wm[this.wmKey(mine, enemy, mapId)] || 0; },
    lossesOn(mine, enemy, mapId) { return this.data.lm[this.wmKey(mine, enemy, mapId)] || 0; },

    // matchups you have won at least once, out of TOTAL
    stars() {
        let n = 0;
        for (const f of this.factionIds()) for (const e of this.factionIds()) if (f !== e && this.count('w', f, e) > 0) n++;
        return n;
    },

    mastered(f) { return this.factionIds().every(e => e === f || this.count('w', f, e) > 0); },
    mapsWon() { return Object.keys(this.data.maps).length; },

    // Beat all 5 enemies as this faction on every map (50 wins)
    legend(f) {
        const ids = this.factionIds();
        return ids.every(e => e === f || GAME_MAPS.every((m, i) => this.winsOn(f, e, i + 1) > 0));
    },

    // How many of a faction's 50 map matchups are won
    legendProgress(f) {
        let n = 0;
        for (const e of this.factionIds()) {
            if (e === f) continue;
            for (let i = 1; i <= GAME_MAPS.length; i++) if (this.winsOn(f, e, i) > 0) n++;
        }
        return n;
    },

    // On one map, some single faction has beaten all 5 enemies
    mapClear(mapId) {
        const ids = this.factionIds();
        return ids.some(f => ids.every(e => e === f || this.winsOn(f, e, mapId) > 0));
    },

    // On one map, every one of the 30 matchups is won
    mapConquest(mapId) {
        const ids = this.factionIds();
        return ids.every(f => ids.every(e => e === f || this.winsOn(f, e, mapId) > 0));
    },

    // All 300 matchups
    champion() { return this.factionIds().every(f => this.legend(f)); },

    // Every promotion step, with the total XP needed to reach it
    levelTable() {
        if (this._levels) return this._levels;
        const roman = ['I', 'II', 'III', 'IV', 'V'];
        const per = Math.max(1, this.TIERS_PER_RANK);
        const out = [];
        let at = 0;
        for (let r = 0; r < this.RANKS.length; r++) {
            for (let t = 0; t < per; t++) {
                if (out.length > 0) at += this.XP_STEP_BASE + this.XP_STEP_GROWTH * (out.length - 1);
                out.push({ index: out.length, rankIndex: r, at,
                    name: this.RANKS[r].name + (per > 1 ? ' ' + roman[t] : '') });
            }
        }
        this._levels = out;
        return out;
    },

    rank() {
        const xp = this.data.stats.xp || 0;
        const table = this.levelTable();
        let i = 0;
        while (i + 1 < table.length && xp >= table[i + 1].at) i++;
        const cur = table[i], next = table[i + 1] || null;
        return {
            name: cur.name, index: cur.rankIndex, level: i, xp, stars: this.stars(), next,
            frac: next ? (xp - cur.at) / (next.at - cur.at) : 1
        };
    },

    // ---------- badges ----------
    // Each entry: { id, family, step, name, desc, test }. Badges of one family are the pips of one tile.
    ladderEntry(L, i) {
        const n = L.steps[i];
        const tag = L.tag ? L.tag(n) : this.fmt(n);
        return {
            id: L.id + '_' + n,
            family: L.id,
            step: i + 1,
            name: (i === 0 && L.first) ? L.first : `${L.label}: ${tag}`,
            desc: L.desc(n),
            test: () => (this.data.stats[L.stat] || 0) >= n
        };
    },

    badgeList() {
        if (this._list) return this._list;
        const list = [];

        for (const L of this.LADDERS) L.steps.forEach((n, i) => list.push(this.ladderEntry(L, i)));

        for (const f of this.factionIds()) {
            const name = FACTION_DATA[f].name;
            list.push({ id: 'master_' + f, family: 'faction_' + f, step: 1, name: name.toUpperCase() + ' MASTER',
                desc: 'Beat every other faction as ' + name, test: () => this.mastered(f) });
            list.push({ id: 'legend_' + f, family: 'faction_' + f, step: 2, name: name.toUpperCase() + ' LEGEND',
                desc: 'Beat every other faction on all ' + GAME_MAPS.length + ' maps as ' + name, test: () => this.legend(f) });
        }

        GAME_MAPS.forEach((map, i) => {
            const id = i + 1, name = map.name.toUpperCase();
            list.push({ id: 'clear_' + id, family: 'map_' + id, step: 1, name: name + ': CLEAR',
                desc: 'On ' + map.name + ', beat all 5 enemy factions with one faction', test: () => this.mapClear(id) });
            list.push({ id: 'conquest_' + id, family: 'map_' + id, step: 2, name: name + ': CONQUEST',
                desc: 'On ' + map.name + ', win every faction matchup', test: () => this.mapConquest(id) });
        });

        list.push({ id: 'champion', family: 'champion', step: 1, name: 'CHAMPION',
            desc: 'Earn every LEGEND badge (all ' + (this.TOTAL * GAME_MAPS.length) + ' matchups won)', test: () => this.champion() });

        list.push({ id: 'all_maps', family: 'all_maps', step: 1, name: 'EXPLORER', desc: 'Win on every map', test: () => this.mapsWon() >= GAME_MAPS.length });
        list.push({ id: 'quick', family: 'quick', step: 1, name: 'QUICK STRIKE', desc: 'Win in under 4 minutes of game time',
            test: () => this.data.fastest !== null && this.data.fastest < this.QUICK_SECONDS });
        for (const b of this.EXTRA) list.push({ id: b.id, family: b.id, step: 1, name: b.name, desc: b.desc, test: () => !!this.data.extra[b.id] });

        this._list = list;
        return list;
    },

    earned() {
        const out = {};
        for (const b of this.badgeList()) out[b.id] = !!b.test();
        return out;
    },

    badgeCount() { return this.badgeList().filter(b => b.test()).length; },
    badgeTotal() { return this.badgeList().length; },

    // rows = the faction you played, columns = the enemy.
    // Each cell: { state: 'win' | 'loss' | 'none' | 'self', w: wins, l: losses }
    grid() {
        const ids = this.factionIds();
        return ids.map(f => ({
            faction: f,
            cells: ids.map(e => {
                if (f === e) return { state: 'self', w: 0, l: 0 };
                const w = this.count('w', f, e), l = this.count('l', f, e);
                return { state: w > 0 ? 'win' : l > 0 ? 'loss' : 'none', w, l };
            })
        }));
    },

    // ---------- achievements screen ----------
    // Which badges were earned but not yet looked at on the Record screen
    newIds() {
        const e = this.earned();
        return Object.keys(e).filter(id => e[id] && !this.data.seen[id]);
    },
    unseenCount() { return this.newIds().length; },
    markAllSeen() {
        const ids = this.newIds();
        if (ids.length === 0) return;
        for (const id of ids) this.data.seen[id] = true;
        this.save();
    },

    // Screen groups. Ladders are picked by id, the rest by the start of the family id.
    CATEGORIES: [
        { id: 'combat',   label: 'COMBAT',   ladders: ['kills', 'lost', 'captures', 'upgrades'] },
        { id: 'career',   label: 'CAREER',   ladders: ['wins', 'time', 'streak'] },
        { id: 'factions', label: 'FACTIONS', prefix: 'faction_' },
        { id: 'maps',     label: 'MAPS',     prefix: 'map_' },
        { id: 'special',  label: 'SPECIAL' }
    ],

    beatenCount(f) { return this.factionIds().filter(e => e !== f && this.count('w', f, e) > 0).length; },
    mapBest(mapId) {
        const ids = this.factionIds();
        return Math.max(...ids.map(f => ids.filter(e => e !== f && this.winsOn(f, e, mapId) > 0).length));
    },
    mapCells(mapId) {
        const ids = this.factionIds();
        let n = 0;
        for (const f of ids) for (const e of ids) if (f !== e && this.winsOn(f, e, mapId) > 0) n++;
        return n;
    },

    // Short "x/y" text for the next step of a family ('' when finished or nothing to count)
    familyProgress(fam, done, total) {
        if (done >= total) return '';
        const L = this.LADDERS.find(l => l.id === fam);
        if (L) {
            const v = this.data.stats[L.stat] || 0;
            const target = L.steps[done];
            if (L.id === 'time') return (v / 3600).toFixed(1) + '/' + L.tag(target);
            return this.fmt(Math.floor(v)) + '/' + this.fmt(target);
        }
        if (fam.startsWith('faction_')) {
            const f = fam.slice(8);
            return done === 0 ? this.beatenCount(f) + '/' + (this.factionIds().length - 1) : this.legendProgress(f) + '/' + ((this.factionIds().length - 1) * GAME_MAPS.length);
        }
        if (fam.startsWith('map_')) {
            const id = Number(fam.slice(4));
            return done === 0 ? this.mapBest(id) + '/' + (this.factionIds().length - 1) : this.mapCells(id) + '/' + this.TOTAL;
        }
        if (fam === 'champion') return this.factionIds().reduce((n, f) => n + this.legendProgress(f), 0) + '/' + (this.TOTAL * GAME_MAPS.length);
        if (fam === 'all_maps') return this.mapsWon() + '/' + GAME_MAPS.length;
        return '';
    },

    familyTitle(fam, steps) {
        const L = this.LADDERS.find(l => l.id === fam);
        if (L) return L.label;
        if (fam.startsWith('faction_')) return FACTION_DATA[fam.slice(8)].name.toUpperCase();
        if (fam.startsWith('map_')) return GAME_MAPS[Number(fam.slice(4)) - 1].name.toUpperCase();
        return steps[0].name;
    },

    // Everything the achievements screen needs:
    // [{ id, label, earned, total, items: [{ id, title, steps: [{id, name, desc, earned, isNew}], done, total, complete, hasNew, next, progress }] }]
    families() {
        const earned = this.earned();
        const byFamily = new Map();
        for (const b of this.badgeList()) {
            if (!byFamily.has(b.family)) byFamily.set(b.family, []);
            byFamily.get(b.family).push(b);
        }
        const cats = this.CATEGORIES.map(c => ({ id: c.id, label: c.label, earned: 0, total: 0, items: [] }));
        const catIndex = (fam) => {
            let i = this.CATEGORIES.findIndex(c => (c.ladders && c.ladders.includes(fam)) || (c.prefix && fam.startsWith(c.prefix)));
            return i >= 0 ? i : this.CATEGORIES.length - 1;
        };
        for (const [fam, list] of byFamily) {
            const steps = list.map(b => ({ id: b.id, name: b.name, desc: b.desc, earned: !!earned[b.id], isNew: !!earned[b.id] && !this.data.seen[b.id] }));
            const done = steps.filter(x => x.earned).length;
            const cat = cats[catIndex(fam)];
            cat.items.push({
                id: fam, title: this.familyTitle(fam, list), steps, done, total: steps.length,
                complete: done === steps.length,
                hasNew: steps.some(x => x.isNew),
                next: steps.find(x => !x.earned) || null,
                progress: this.familyProgress(fam, done, steps.length)
            });
            cat.earned += done;
            cat.total += steps.length;
        }
        return cats;
    },

    // ---------- counting during a match ----------
    // Adds to a lifetime counter. Returns the ladder badges this pushed over a step (to show as pop-ups).
    bump(stat, n = 1) {
        const s = this.data.stats;
        const before = s[stat] || 0;
        const after = before + n;
        s[stat] = after;
        const hits = [];
        for (const L of this.LADDERS) {
            if (L.stat !== stat) continue;
            for (let i = 0; i < L.steps.length; i++) {
                if (before < L.steps[i] && after >= L.steps[i]) hits.push(this.ladderEntry(L, i));
            }
        }
        this.touch();
        return hits;
    },

    // Seconds of unpaused play (call every frame while a match is running)
    addTime(secs) { return this.bump('secs', secs); },

    // Awards an in-match badge. Returns the badge the first time, otherwise null.
    award(id) {
        const b = this.EXTRA.find(x => x.id === id);
        if (!b || this.data.extra[id]) return null;
        this.data.extra[id] = true;
        this.save();
        return b;
    },

    // Quit a match from the pause menu: no result, but the win streak is broken
    abandon() {
        this.data.stats.streak = 0;
        this.touch();
    },

    // ---------- recording a finished match against the CPU ----------
    // opts: { flawless, comeback, noUpgrades } (only count when you won)
    // Returns what is new: { badges: [badge...], rankUp: 'NAME' | null, newStar: true | false }
    record(mine, enemy, mapId, won, secs, opts = {}) {
        const none = { badges: [], rankUp: null, newStar: false, xpLines: [], xpGain: 0, rank: this.rank() };
        if (!FACTION_DATA[mine] || !FACTION_DATA[enemy] || mine === enemy) return none;

        const beforeEarned = this.earned(), beforeRank = this.rank();
        const d = this.data, s = d.stats;
        const key = won ? 'w' : 'l';
        (d[key][mine] = d[key][mine] || {})[enemy] = this.count(key, mine, enemy) + 1;
        s.matches++;

        const mapOk = mapId >= 1 && mapId <= GAME_MAPS.length;
        const k = this.wmKey(mine, enemy, mapId);
        let newMatchup = false;
        if (won) {
            newMatchup = this.count('w', mine, enemy) === 1;   // first ever win for this pair
            s.wins++;
            s.streak++;
            if (s.streak > s.bestStreak) s.bestStreak = s.streak;
            if (mapOk) { d.maps[mapId] = true; d.wm[k] = (d.wm[k] || 0) + 1; }
            if (typeof secs === 'number' && (d.fastest === null || secs < d.fastest)) d.fastest = secs;
            if (opts.flawless) d.extra.flawless = true;
            if (opts.comeback) d.extra.comeback = true;
            if (opts.noUpgrades) d.extra.no_upgrades = true;
        } else {
            s.streak = 0;
            if (mapOk) d.lm[k] = (d.lm[k] || 0) + 1;
        }

        // Experience: the same for every faction
        const X = this.XP;
        const all = [['MATCH FINISHED', X.finish]];
        if (won) {
            all.push(['VICTORY', X.win]);
            if (newMatchup) all.push(['NEW MATCHUP', X.newMatchup]);
            if (opts.flawless) all.push(['FLAWLESS', X.flawless]);
            if (opts.comeback) all.push(['COMEBACK', X.comeback]);
            if (typeof secs === 'number' && secs < this.QUICK_SECONDS) all.push(['QUICK STRIKE', X.quick]);
        }
        const xpLines = all.filter(l => l[1] > 0);
        const xpGain = xpLines.reduce((n, l) => n + l[1], 0);
        s.xp = (s.xp || 0) + xpGain;
        this.save();

        const afterEarned = this.earned(), afterRank = this.rank();
        return {
            badges: this.badgeList().filter(b => afterEarned[b.id] && !beforeEarned[b.id]),
            rankUp: afterRank.name !== beforeRank.name ? afterRank.name : null,
            newStar: afterRank.stars > beforeRank.stars,
            xpLines, xpGain, rank: afterRank
        };
    }
};
Progress.data = Progress.blank();
