import '@fontsource/barlow-condensed/latin-600-italic.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';

/**
 * The look of every screen: soft light clay. Panels are pale, rounded and lit from above, with a
 * condensed display face for numbers and titles and a neutral grotesque for reading.
 *
 * Text that floats over the game stays white with a shadow. Anything standing on a panel gets its
 * colours from the "Surfaces" rule, which redefines the same tokens for a light ground.
 *
 * The screens were first built in a sticker-and-ink cartoon style, and their layout rules are
 * still theirs. This sheet restyles surfaces only (type, colour, borders, shadows) and is scoped
 * under `body.rush #rush-hud`, which outranks every `#rush-hud …` rule, so it wins regardless of
 * the order the screens inject their styles. The comic strips keep their comic style on purpose.
 */
const CSS = /* css */ `
body.rush #rush-hud {
  --t-text: #f3f4f7; --t-muted: rgba(243,244,247,0.66); --t-faint: rgba(243,244,247,0.14);
  --t-glass: rgba(13,15,23,0.6); --t-glass-strong: rgba(13,15,23,0.82); --t-hair: rgba(255,255,255,0.12);
  --t-accent: #ff5a36; --t-accent-2: #ff8a3d; --t-gold: #ffc23d; --t-ok: #3ddc84; --t-bad: #ff6b7a;
  --shade: 48 58 110; --t-ink: #1f2547; --t-clay: #f0f3fc;
  --t-shadow: 0 22px 40px -18px rgb(var(--shade) / 0.55), 0 4px 10px rgb(var(--shade) / 0.14), inset 0 -7px 14px rgb(var(--shade) / 0.13), inset 0 6px 10px rgb(255 255 255 / 0.95);
  --t-small: 0 8px 14px -6px rgb(var(--shade) / 0.4), inset 0 -4px 7px rgb(var(--shade) / 0.14), inset 0 3px 5px rgb(255 255 255 / 0.95);
  --t-pressed: 0 12px 20px -8px rgb(194 58 24 / 0.65), inset 0 -5px 9px rgb(84 18 6 / 0.4), inset 0 4px 6px rgb(255 255 255 / 0.32);
  --t-dent: inset 0 3px 6px rgb(var(--shade) / 0.3), inset 0 -2px 4px rgb(255 255 255 / 0.8);
  --t-display: 'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif;
  --t-body: 'Space Grotesk Variable', 'Segoe UI', system-ui, sans-serif;
  font-family: var(--t-display); font-style: normal; font-weight: 600; letter-spacing: 0.01em; color: var(--t-text);
}
body.rush #rush-hud * { -webkit-text-stroke: 0 !important; }
body.rush #rush-hud .toon { text-shadow: 0 2px 14px rgba(4,6,14,0.5), 0 1px 2px rgba(4,6,14,0.6); }

/* Reading text: upright, never condensed. */
body.rush #rush-hud p, body.rush #rush-hud small, body.rush #rush-hud .tagline, body.rush #rush-hud li,
body.rush #rush-hud .hints, body.rush #rush-hud .goalline, body.rush #rush-hud .secretline, body.rush #rush-hud .why,
body.rush #rush-hud .medal-hint, body.rush #rush-hud .share-note, body.rush #rush-hud .motto {
  font-family: var(--t-body); font-style: normal; font-weight: 500; letter-spacing: 0;
}

/* Surfaces: one clay recipe for every panel and card, with the tokens turned to dark-on-light. */
body.rush #rush-hud .card:not(.title), body.rush #rush-hud .control, body.rush #rush-hud .stat,
body.rush #rush-hud .lesson, body.rush #rush-hud .map .guardian, body.rush #rush-hud .map .info,
body.rush #rush-hud .item-card, body.rush #rush-hud .lanes, body.rush #rush-hud .item .slot,
body.rush #rush-hud .btn, body.rush #rush-hud .chip, body.rush #rush-hud .school-link, body.rush #rush-hud .garage button,
body.rush #rush-hud .plate, body.rush #rush-hud .objective, body.rush #rush-hud .fail, body.rush #rush-hud .panel,
body.rush #rush-hud .radio, body.rush #rush-hud .feed div, body.rush #rush-hud .map .node,
body.rush #rush-hud .muted, body.rush #rush-hud .goal {
  --t-text: var(--t-ink); --t-muted: #535c85; --t-faint: rgb(var(--shade) / 0.14); --t-hair: transparent;
  --t-glass: #f8faff; --t-glass-strong: var(--t-clay);
  --t-accent: #b93513; --t-accent-2: #b93513; --t-gold: #845400; --t-ok: #1b7441; --t-bad: #ae232d;
  background: var(--t-clay); color: var(--t-text); border: 0; box-shadow: var(--t-small); text-shadow: none;
}
body.rush #rush-hud .card:not(.title), body.rush #rush-hud .fail, body.rush #rush-hud .lesson, body.rush #rush-hud .map .info,
body.rush #rush-hud .panel, body.rush #rush-hud .radio { border-radius: 30px; box-shadow: var(--t-shadow); }
body.rush #rush-hud .card:not(.title) .toon { text-shadow: none; }
body.rush #rush-hud .card .control, body.rush #rush-hud .stat, body.rush #rush-hud .item-card, body.rush #rush-hud .item .slot,
body.rush #rush-hud .control, body.rush #rush-hud .plate, body.rush #rush-hud .objective, body.rush #rush-hud .map .guardian { border-radius: 20px; }
body.rush #rush-hud .card .control, body.rush #rush-hud .stat, body.rush #rush-hud .item-card { background: var(--t-glass); }
body.rush #rush-hud .item .slot.empty { opacity: 0.55; }
body.rush #rush-hud .item-card.equipped { box-shadow: 0 0 0 3px var(--t-ok), var(--t-small); }
body.rush #rush-hud h1, body.rush #rush-hud h2, body.rush #rush-hud h3, body.rush #rush-hud b { font-weight: 800; }
body.rush #rush-hud .control h3, body.rush #rush-hud .garagecard h3 {
  font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; font-size: 14px; color: var(--t-muted);
}
body.rush #rush-hud .control p, body.rush #rush-hud .item-card p { color: var(--t-text); opacity: 0.85; }
body.rush #rush-hud .stat small { color: var(--t-muted); opacity: 1; text-transform: uppercase; letter-spacing: 0.08em; }

/* Title and headline type. */
body.rush #rush-hud .logo { color: var(--t-text); font-weight: 800; letter-spacing: -0.01em; text-transform: uppercase; }
body.rush #rush-hud .logo span { color: var(--t-accent); }
body.rush #rush-hud .title .logo { font-size: clamp(48px, min(11vw, 13vh), 112px); line-height: 0.86; }
body.rush #rush-hud .title .tagline { font-family: var(--t-body); font-weight: 500; text-shadow: 0 1px 10px rgba(4,6,14,0.6); }
body.rush #rush-hud .score { font-weight: 800; font-size: clamp(40px, 6.5vw, 64px); font-variant-numeric: tabular-nums; }
body.rush #rush-hud .sub { font-variant-numeric: tabular-nums; }
body.rush #rush-hud .banner b { color: var(--t-gold); font-weight: 800; text-transform: uppercase; letter-spacing: 0.01em; }
body.rush #rush-hud .banner small { color: var(--t-text); text-transform: uppercase; letter-spacing: 0.2em; font-size: 14px; }
body.rush #rush-hud .combo { color: var(--t-gold); font-weight: 800; }
body.rush #rush-hud .record { color: var(--t-gold); }
body.rush #rush-hud .coin-icon, body.rush #rush-hud .garagecard .bank i {
  background: radial-gradient(circle at 35% 30%, #fff1b8, #ffc23d 55%, #d18a00); box-shadow: 0 1px 3px rgba(0,0,0,0.4);
}
body.rush #rush-hud .garagecard .bank { color: var(--t-gold); }

/* Buttons: pale clay at rest, coral when primary; every state drawn. */
body.rush #rush-hud .btn, body.rush #rush-hud .chip, body.rush #rush-hud .school-link, body.rush #rush-hud .garage button {
  font-family: var(--t-body); font-style: normal; font-weight: 700; letter-spacing: 0; background: var(--t-glass);
  transition: background 0.16s ease-out, transform 0.12s ease-out;
}
body.rush #rush-hud .btn { border-radius: 18px; min-height: 48px; font-size: 17px; }
body.rush #rush-hud .garage button { width: 48px; height: 48px; }
body.rush #rush-hud button.chip { min-height: 44px; }
@media (hover: hover) {
  body.rush #rush-hud .btn:hover, body.rush #rush-hud .chip:hover, body.rush #rush-hud .school-link:hover, body.rush #rush-hud .garage button:hover { background: #fff; transform: none; }
}
body.rush #rush-hud .btn:active, body.rush #rush-hud .chip:active, body.rush #rush-hud .school-link:active, body.rush #rush-hud .garage button:active {
  transform: scale(0.97); box-shadow: var(--t-small);
}
body.rush #rush-hud .btn.primary, body.rush #rush-hud .btn.primary:hover { background: #c23a18; color: #fff; box-shadow: var(--t-pressed); }
body.rush #rush-hud .btn[disabled] { opacity: 0.45; cursor: not-allowed; }
body.rush #rush-hud .btn:focus-visible, body.rush #rush-hud .chip:focus-visible, body.rush #rush-hud .school-link:focus-visible,
body.rush #rush-hud .garage button:focus-visible, body.rush #rush-hud .map .node:focus-visible {
  outline: 3px solid #c23a18; outline-offset: 3px;
}
body.rush #rush-hud .menu .btn { min-width: 270px; font-size: 18px; padding: 11px 22px; }
body.rush #rush-hud kbd, body.rush #rush-hud .key {
  font-family: var(--t-body); font-style: normal; font-weight: 600; font-size: 11px; letter-spacing: 0.04em;
  padding: 3px 7px; border-radius: 8px; background: rgb(var(--shade) / 0.12); color: inherit;
  border: 0; box-shadow: none;
}
body.rush #rush-hud .btn.primary kbd { background: rgba(70,14,2,0.42); }
body.rush #rush-hud .nitro .key, body.rush #rush-hud .item .key { background: var(--t-clay); color: var(--t-ink); }
/* Keys mean nothing on a phone. */
@media (pointer: coarse) {
  /* Clear of the touch pad. */
  body.rush.racing #rush-hud .devices, body.rush.playing #rush-hud .devices { bottom: 118px; }
  body.rush #rush-hud .nitro { bottom: 212px; }
  body.rush.racing #rush-hud .item { top: 72px; }
  body.rush #rush-hud .radio { bottom: 330px; }
  body.rush #rush-hud kbd, body.rush #rush-hud .key, body.rush #rush-hud .map .hints { display: none; } }
body.rush #rush-hud .muted, body.rush #rush-hud .goal { font-family: var(--t-body); font-style: normal; font-weight: 600; }
body.rush #rush-hud .goal.ok { background: #cdf0dc; }
body.rush #rush-hud .goal.bad { background: #fbd9dc; }

/* Meters: thin, rounded, no rings. */
body.rush #rush-hud .nitro .track, body.rush #rush-hud .stagebar .track, body.rush #rush-hud .bossbar .hp,
body.rush #rush-hud .lesson .bar {
  height: 14px; border-radius: 8px; background: #dfe4f3; box-shadow: var(--t-dent);
}
body.rush #rush-hud .nitro .fill { border-radius: 8px; background: #3f7be0; box-shadow: inset 0 -3px 4px rgb(16 40 110 / 0.35), inset 0 3px 4px rgb(255 255 255 / 0.4); }
body.rush #rush-hud .nitro.active .fill { background: #f08a2c; }
body.rush #rush-hud .nitro .label { color: var(--t-text); letter-spacing: 0.14em; font-size: 14px; }
body.rush #rush-hud .stagebar .track b, body.rush #rush-hud .lanes b { box-shadow: 0 0 0 2px #fff, 0 0 10px rgba(255,79,216,0.7); }
body.rush #rush-hud .lanes i { background: var(--t-faint); }
body.rush #rush-hud .item-card .lv span { background: var(--t-faint); box-shadow: none; }
body.rush #rush-hud .item-card .lv span.on { background: var(--t-ok); }
body.rush #rush-hud .item-card .why { color: var(--t-muted); }
body.rush #rush-hud .lesson .problem { color: var(--t-bad); }
body.rush #rush-hud .star path { stroke: rgb(var(--shade) / 0.35); fill: rgba(255,255,255,0.55); }
body.rush #rush-hud .star.on path { fill: #ffc23d; stroke: #a86a00; }

/* Aim: a fine reticle, not a sticker. */
body.rush #rush-hud .crosshair { border: 2px solid rgba(255,255,255,0.9); box-shadow: 0 0 0 1px rgba(4,6,14,0.45), 0 0 12px rgba(4,6,14,0.3); }
body.rush #rush-hud .crosshair::after { width: 4px; height: 4px; margin: -2px 0 0 -2px; box-shadow: 0 0 0 1px rgba(4,6,14,0.5); }
body.rush #rush-hud .crosshair.locked { border-color: #ff4fd8; }

/* World map. */
body.rush #rush-hud .map .node { font-family: var(--t-display); }
body.rush #rush-hud .map .node.boss { background: #c23a18; color: #fff; box-shadow: var(--t-pressed); }
body.rush #rush-hud .map .node.secret { background: #6a45c4; color: #fff; }
body.rush #rush-hud .map .node.locked { background: #cfd5e8; color: #535c85; }
body.rush #rush-hud .map .tab[aria-current="true"] { background: #c23a18; color: #fff; box-shadow: var(--t-pressed); }
body.rush #rush-hud .map .guardian .face { box-shadow: 0 0 0 2px rgba(255,255,255,0.3); }
body.rush #rush-hud .map .guardian b { font-family: var(--t-display); font-weight: 800; }
body.rush #rush-hud .map .motto { color: var(--t-muted); }
body.rush #rush-hud .worlds span { box-shadow: none; border: 0; font-family: var(--t-body); font-style: normal; font-weight: 600; }
body.rush #rush-hud .medal { box-shadow: 0 0 0 2px rgba(255,255,255,0.35), 0 10px 26px rgba(0,0,0,0.4); }
`;

let installed = false;

/** Adds the theme once; safe to call from every screen that wants it. */
export function installRushTheme(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const style = document.createElement('style');
  style.dataset.rush = 'theme';
  style.textContent = CSS;
  document.head.appendChild(style);
}
