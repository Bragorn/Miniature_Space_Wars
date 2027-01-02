// Rank emblems drawn as SVG. RankEmblems.svg(rank 0-5, tier 0-2, size in px)
// One emblem that builds up: planet, orbit, wings, full wings, peak, three moons. Squares below = tier.
const RankEmblems = (() => {
    const W = '#FFFFFF';
    const stroke = `fill="none" stroke="${W}" stroke-width="1" vector-effect="non-scaling-stroke"`;
    const line = d => `<path d="${d}" ${stroke}/>`;
    const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${W}"/>`;
    const disc = r => dot(12, 11, r);
    const orbit = disc(2.5) + `<circle cx="12" cy="11" r="5.5" ${stroke}/>`;
    const wing = line('M0.5 11H6.5M17.5 11H23.5');
    const wings = line('M0.5 7H8M2 11H6.5M4 15H8M16 7H23.5M17.5 11H22M16 15H20');
    const peak = line('M7 4L12 1L17 4');
    const moons = dot(12, 1, 1.7) + dot(6.5, 2.8, 1.3) + dot(17.5, 2.8, 1.3);

    const RANK = [disc(4), orbit, orbit + wing, orbit + wings, orbit + wings + peak, orbit + wings + moons];
    const pips = tier => [[12], [10, 14], [8, 12, 16]][tier]
        .map(x => `<rect x="${x - 1.25}" y="20" width="2.5" height="2.5" fill="${W}"/>`).join('');

    return {
        // level = Progress.rank().level: 0..17, three steps per rank
        level(level, size) { return this.svg(Math.floor(level / 3), level % 3, size); },
        svg: (rank, tier, size = 48) =>
            `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 -2 24 26">${RANK[rank]}${pips(tier)}</svg>`
    };
})();
