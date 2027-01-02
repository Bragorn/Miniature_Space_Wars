// Achievement badges: a square frame with an icon for the type, and the level as a Roman numeral.
// Badges.html(family) takes one entry from Progress.families(). All icons sit on a 24 x 24 grid.
const Badges = (() => {
    const p = d => `<path d="${d}"/>`;
    const c = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
    const ICONS = {
        kills:      c(12, 12, 5) + p('M12 4V9M12 15V20M4 12H9M15 12H20'),
        lost:       p('M11 5L6 18L11 15M13 5L18 18L13 15M12 7L10.5 10L13 12L11.5 15'),
        captures:   p('M7 20V5H18L15 8.5L18 12H7'),
        upgrades:   p('M12 5L18 11H14.5V19H9.5V11H6Z'),
        wins:       p('M8 5H16V10Q16 14 12 14Q8 14 8 10ZM8 7H5Q5 11 8 11M16 7H19Q19 11 16 11M12 14V18M8 19H16'),
        streak:     p('M12 4Q18 11 17 15Q16 20 12 20Q8 20 7 15Q7 12 9 10Q9 13 11 13Q10 9 12 4Z'),
        time:       c(12, 12, 8) + p('M12 7V12H16'),
        faction:    p('M12 4L18 19L12 15L6 19Z'),
        medal:      p('M8 4L11 10M16 4L13 10') + c(12, 15, 5)
    };

    // a tiny picture of the map's planet layout
    const mapIcon = id => GAME_MAPS[id - 1].planets
        .map(q => `<circle cx="${(4 + q.nx * 16).toFixed(1)}" cy="${(5 + q.ny * 14).toFixed(1)}" r="1.2" fill="currentColor"/>`).join('');

    const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

    return {
        html(fam) {
            const icon = fam.id.startsWith('faction_') ? ICONS.faction
                : fam.id.startsWith('map_') ? mapIcon(Number(fam.id.slice(4)))
                : ICONS[fam.id] || ICONS.medal;
            const level = fam.total > 1 && fam.done > 0 ? ROMAN[fam.done - 1] : '';
            return `<span class="badge${fam.done ? '' : ' locked'}"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">` +
                `<rect x="0.5" y="0.5" width="23" height="23"/>${icon}</svg><b>${level}</b></span>`;
        }
    };
})();
