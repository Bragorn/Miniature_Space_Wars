// Local progress, saved in the browser: which matchups you have won or lost against the CPU,
// which maps you have won on, and your fastest win. Rank and badges are worked out from that,
// so there is nothing else to save or keep in sync. Spectator games never count.
const Progress = {
    KEY: 'osw_progress_v1',
    QUICK_SECONDS: 240,   // "Quick Strike" badge: win in under this many seconds of game time
    SHORT: { REMNANTS: 'REM', MOUNTAINBORN: 'MTN', VESPID: 'VSP', PROTOCOL: 'PRO', STATIC: 'STA', CROWN: 'CRN' },
    RANKS: [
        { at: 0,  name: 'RECRUIT' },
        { at: 5,  name: 'PILOT' },
        { at: 10, name: 'LIEUTENANT' },
        { at: 15, name: 'CAPTAIN' },
        { at: 22, name: 'COMMANDER' },
        { at: 30, name: 'ADMIRAL' }
    ],
    BREAKER_KILLS: 150,   // "Shipbreaker" badge: enemy ships destroyed in one match
    // Badges earned during a match (the game calls Progress.award(id) the moment they happen)
    EXTRA: [
        { id: 'first_capture', name: 'FIRST CAPTURE', desc: 'Claim a neutral planet' },
        { id: 'full_power',    name: 'FULL POWER',    desc: 'Upgrade a planet to level 3' },
        { id: 'breaker',       name: 'SHIPBREAKER',   desc: 'Destroy 150 enemy ships in one match' }
    ],
    data: null,   // { w: {mine: {enemy: wins}}, l: {mine: {enemy: losses}}, maps: {mapId: true}, fastest: seconds | null, extra: {badgeId: true} }

    blank() { return { w: {}, l: {}, maps: {}, fastest: null, extra: {} }; },
    factionIds() { return Object.keys(FACTION_DATA); },
    get TOTAL() { const n = this.factionIds().length; return n * (n - 1); },

    // ---------- save / load ----------
    load() {
        let raw = null;
        try { raw = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { raw = null; }
        const d = this.blank();
        if (raw && typeof raw === 'object') {
            const ids = this.factionIds();
            for (const key of ['w', 'l']) {
                for (const f of ids) for (const e of ids) {
                    const n = raw[key] && raw[key][f] && raw[key][f][e];
                    if (f !== e && typeof n === 'number' && n > 0) (d[key][f] = d[key][f] || {})[e] = Math.max(1, Math.floor(n));
                }
            }
            for (let i = 1; i <= GAME_MAPS.length; i++) if (raw.maps && raw.maps[i]) d.maps[i] = true;
            if (typeof raw.fastest === 'number' && raw.fastest > 0) d.fastest = raw.fastest;
            for (const b of this.EXTRA) if (raw.extra && raw.extra[b.id]) d.extra[b.id] = true;
        }
        this.data = d;
    },

    save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { /* full or blocked */ }
    },

    reset() {
        this.data = this.blank();
        try { localStorage.removeItem(this.KEY); } catch (e) { /* ignore */ }
    },

    // ---------- reading ----------
    count(key, mine, enemy) { return ((this.data[key][mine] || {})[enemy]) || 0; },

    // matchups you have won at least once, out of TOTAL
    stars() {
        let n = 0;
        for (const f of this.factionIds()) for (const e of this.factionIds()) if (f !== e && this.count('w', f, e) > 0) n++;
        return n;
    },

    mastered(f) { return this.factionIds().every(e => e === f || this.count('w', f, e) > 0); },
    mapsWon() { return Object.keys(this.data.maps).length; },

    rank() {
        const stars = this.stars();
        let cur = this.RANKS[0], next = null;
        for (let i = 0; i < this.RANKS.length; i++) {
            if (stars >= this.RANKS[i].at) { cur = this.RANKS[i]; next = this.RANKS[i + 1] || null; }
        }
        return { name: cur.name, index: this.RANKS.indexOf(cur), stars, next };
    },

    badgeList() {
        const list = [{ id: 'first_win', name: 'FIRST VICTORY', desc: 'Win a match', test: () => this.stars() > 0 }];
        for (const f of this.factionIds()) {
            const name = FACTION_DATA[f].name;
            list.push({ id: 'master_' + f, name: name.toUpperCase() + ' MASTER', desc: 'Beat every other faction as ' + name, test: () => this.mastered(f) });
        }
        list.push({ id: 'all_maps', name: 'EXPLORER', desc: 'Win on every map', test: () => this.mapsWon() >= GAME_MAPS.length });
        list.push({ id: 'quick', name: 'QUICK STRIKE', desc: 'Win in under 4 minutes of game time', test: () => this.data.fastest !== null && this.data.fastest < this.QUICK_SECONDS });
        for (const b of this.EXTRA) list.push({ id: b.id, name: b.name, desc: b.desc, test: () => !!this.data.extra[b.id] });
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

    // Awards an in-match badge. Returns the badge the first time, otherwise null.
    award(id) {
        const b = this.EXTRA.find(x => x.id === id);
        if (!b || this.data.extra[id]) return null;
        this.data.extra[id] = true;
        this.save();
        return b;
    },

    // ---------- recording a finished match against the CPU ----------
    // Returns what is new: { badges: [badge...], rankUp: 'NAME' | null, newStar: true | false }
    record(mine, enemy, mapId, won, secs) {
        const none = { badges: [], rankUp: null, newStar: false };
        if (!FACTION_DATA[mine] || !FACTION_DATA[enemy] || mine === enemy) return none;

        const beforeEarned = this.earned(), beforeRank = this.rank();
        const key = won ? 'w' : 'l';
        (this.data[key][mine] = this.data[key][mine] || {})[enemy] = this.count(key, mine, enemy) + 1;
        if (won) {
            this.data.maps[mapId] = true;
            if (typeof secs === 'number' && (this.data.fastest === null || secs < this.data.fastest)) this.data.fastest = secs;
        }
        this.save();

        const afterEarned = this.earned(), afterRank = this.rank();
        return {
            badges: this.badgeList().filter(b => afterEarned[b.id] && !beforeEarned[b.id]),
            rankUp: afterRank.name !== beforeRank.name ? afterRank.name : null,
            newStar: afterRank.stars > beforeRank.stars
        };
    }
};
Progress.data = Progress.blank();
