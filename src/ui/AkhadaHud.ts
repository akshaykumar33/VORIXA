import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource-variable/space-grotesk';
import { MAX_HP, ROUNDS_TO_WIN, type Fight } from '../fighter/Fight';
import type { Contender } from '../fighter/Roster';
import type { StageDef } from '../rendering/fighter/Stages';

/**
 * Akhada's HUD and menus (ADR-0016), in the DOM over the canvas: health bars with a trailing red
 * chunk that drains after the hit, names and round pips, the timer, super meters, combo counters,
 * the announcer, and the fighter select, pause and results screens.
 */

const CSS = `
.ak { position:absolute; inset:0; pointer-events:none; font-family:'Barlow Condensed','Space Grotesk Variable',system-ui,sans-serif; color:#fff; user-select:none; }
.ak-top { position:absolute; top:18px; left:24px; right:24px; display:grid; grid-template-columns:1fr auto 1fr; gap:18px; align-items:start; }
.ak-side { display:flex; flex-direction:column; gap:6px; }
.ak-side.r { align-items:flex-end; }
.ak-bar { position:relative; width:100%; height:22px; background:rgba(10,6,4,.7); border:2px solid rgba(255,220,170,.85); transform:skewX(-18deg); overflow:hidden; box-shadow:0 0 18px rgba(0,0,0,.6); }
.ak-side.r .ak-bar { transform:skewX(18deg); }
.ak-bar i { position:absolute; top:0; bottom:0; transition:width .08s linear; }
.ak-bar .lag { background:#d8261c; transition:width .6s ease-out .35s; }
.ak-bar .hp { background:linear-gradient(#ffe27a,#f2a51f 55%,#c96c0e); }
.ak-side.l .ak-bar i { left:0; } .ak-side.r .ak-bar i { right:0; }
.ak-bar.low .hp { background:linear-gradient(#ff8a7a,#e8331f 55%,#9e1610); }
.ak-name { font-size:26px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; text-shadow:0 2px 8px #000; display:flex; gap:10px; align-items:baseline; }
.ak-name small { font-size:14px; opacity:.75; letter-spacing:.12em; }
.ak-pips { display:flex; gap:6px; }
.ak-pips b { width:14px; height:14px; border-radius:50%; border:2px solid #ffd27a; background:transparent; }
.ak-pips b.on { background:#ffb21f; box-shadow:0 0 10px #ffb21f; }
.ak-clock { min-width:84px; text-align:center; font-size:56px; font-weight:800; line-height:1; text-shadow:0 0 14px rgba(255,170,60,.7),0 3px 6px #000; padding-top:2px; }
.ak-meter { position:absolute; bottom:22px; width:34%; height:12px; background:rgba(0,0,0,.55); border:2px solid rgba(255,255,255,.6); }
.ak-meter.l { left:24px; } .ak-meter.r { right:24px; }
.ak-meter i { position:absolute; top:0; bottom:0; transition:width .1s; }
.ak-meter.l i { left:0; } .ak-meter.r i { right:0; }
.ak-meter.full { animation:akpulse .5s infinite alternate; }
.ak-meter span { position:absolute; top:-22px; font-size:15px; font-weight:800; letter-spacing:.1em; }
.ak-meter.l span { left:0; } .ak-meter.r span { right:0; }
@keyframes akpulse { from { box-shadow:0 0 4px #fff; } to { box-shadow:0 0 22px #ffd27a; } }
.ak-combo { position:absolute; top:30%; font-size:54px; font-weight:900; font-style:italic; text-shadow:0 0 18px currentColor,0 3px 6px #000; opacity:0; transition:opacity .2s; }
.ak-combo.l { left:5%; } .ak-combo.r { right:5%; }
.ak-combo small { display:block; font-size:22px; letter-spacing:.2em; }
.ak-announce { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; opacity:0; transition:opacity .15s; }
.ak-announce.show { opacity:1; }
.ak-announce h1 { font-size:min(15vw,150px); font-weight:900; font-style:italic; margin:0; letter-spacing:.04em; background:linear-gradient(#fff6c8,#ffb21f 50%,#d2541a); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 6px 0 #4a1405) drop-shadow(0 0 30px rgba(255,140,30,.6)); animation:akslam .35s cubic-bezier(.2,1.6,.4,1); }
.ak-announce p { font-size:30px; font-weight:700; letter-spacing:.3em; margin:6px 0 0; text-shadow:0 2px 6px #000; }
@keyframes akslam { from { transform:scale(2.4); opacity:0; } to { transform:scale(1); opacity:1; } }
.ak-screen { --shade:110 62 24; --clay:0 22px 40px -18px rgb(var(--shade) / .5), 0 4px 10px rgb(var(--shade) / .12), inset 0 -7px 14px rgb(var(--shade) / .13), inset 0 6px 10px rgb(255 255 255 / .95);
  --small:0 8px 14px -6px rgb(var(--shade) / .4), inset 0 -4px 7px rgb(var(--shade) / .14), inset 0 3px 5px rgb(255 255 255 / .95);
  --pressed:0 12px 20px -8px rgb(150 66 8 / .7), inset 0 -5px 9px rgb(72 28 0 / .4), inset 0 4px 6px rgb(255 255 255 / .3);
  position:absolute; inset:0; pointer-events:auto; overflow-y:auto; display:flex; flex-direction:column; align-items:center; color:#44230b;
  padding:max(20px, env(safe-area-inset-top)) 16px max(20px, env(safe-area-inset-bottom)); background:linear-gradient(rgba(253,240,222,.95),rgba(249,226,196,.97)); font-family:'Space Grotesk Variable',system-ui,sans-serif; }
.ak-screen::before, .ak-screen::after { content:''; margin:auto; }
.ak-screen h2 { font:800 clamp(48px,9vw,92px)/1 'Barlow Condensed',system-ui,sans-serif; margin:0; color:#a34706; text-align:center; }
.ak-screen .sub { font-size:17px; margin:4px 0 20px; color:#7a4a22; text-align:center; }
.ak-roster { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; width:min(820px,100%); margin:0 0 18px; }
.ak-screen button { font:inherit; color:inherit; border:0; cursor:pointer; background:#fff8ee; box-shadow:var(--small); transition:transform .12s ease-out; }
.ak-screen button:active { transform:scale(.97); }
.ak-screen button:focus-visible { outline:3px solid #a34706; outline-offset:3px; }
.ak-card { padding:12px 8px; border-radius:20px; text-align:center; }
.ak-card.p1 { box-shadow:0 0 0 3px #a34706,var(--clay); }
.ak-card .nm { font:800 21px/1.1 'Barlow Condensed',system-ui,sans-serif; overflow-wrap:anywhere; }
.ak-card .tt { font-size:13px; color:#7a4a22; min-height:32px; margin-top:2px; }
.ak-card .sw { height:10px; border-radius:6px; margin:8px auto 0; width:60%; box-shadow:inset 0 -3px 4px rgba(0,0,0,.25),inset 0 2px 3px rgba(255,255,255,.4); }
.ak-opts { display:flex; flex-wrap:wrap; justify-content:center; gap:10px; margin-bottom:16px; }
.ak-screen .ak-opt { min-height:44px; padding:8px 16px; border-radius:16px; font-size:16px; font-weight:700; }
.ak-screen .ak-opt.on, .ak-screen .ak-go { background:#a34706; color:#fff; box-shadow:var(--pressed); }
.ak-screen .ak-go, .ak-screen .ak-alt { min-height:52px; padding:10px 30px; border-radius:18px; font-size:19px; font-weight:700; }
.ak-row { display:flex; flex-wrap:wrap; justify-content:center; gap:12px; margin:4px 0 16px; }
.ak-help { font-size:15px; line-height:1.9; text-align:center; max-width:860px; color:#6b421d; }
.ak-help summary { min-height:44px; display:flex; align-items:center; justify-content:center; font-weight:700; cursor:pointer; }
.ak-help kbd { display:inline-block; padding:0 7px; border-radius:7px; background:rgb(var(--shade) / .14); font-family:inherit; }
.ak-arena { display:flex; align-items:center; gap:10px; margin-bottom:16px; font-size:18px; width:min(620px,100%); }
.ak-arena > div { flex:1; min-width:0; text-align:center; padding:12px 16px; border-radius:20px; background:#fff8ee; box-shadow:var(--small); }
.ak-arena small { display:block; font-size:14px; color:#7a4a22; margin-top:4px; }
.ak-arena button { flex:none; width:48px; height:48px; border-radius:16px; font-size:18px; }
.ak-vs { display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:16px 40px; margin:12px 0 22px; }
.ak-vs > div { text-align:center; min-width:240px; padding:18px 24px; border-radius:28px; background:#fff8ee; box-shadow:var(--clay); border-bottom:0; }
.ak-vs b { display:block; font:900 clamp(34px,5vw,60px)/1 'Barlow Condensed',system-ui,sans-serif; color:#44230b; }
.ak-vs i { display:block; height:10px; width:50%; margin:10px auto; border-radius:6px; }
.ak-vs small { display:block; color:#7a4a22; font-size:16px; }
.ak-vs > span { font:900 60px/1 'Barlow Condensed',system-ui,sans-serif; color:#a34706; }
.ak-bio { max-width:640px; text-align:center; font-size:17px; line-height:1.5; min-height:48px; margin-bottom:16px; }
@media (max-width:640px) {
  /* Fighters scroll sideways on a phone, so the arena and Fight stay on the first screen. */
  .ak-roster { display:flex; overflow-x:auto; padding:6px 4px 16px; scroll-snap-type:x proximity; flex:none; }
  .ak-card { flex:0 0 138px; scroll-snap-align:center; }
  .ak-top { left:12px; right:12px; gap:10px; } .ak-name { font-size:18px; } .ak-name small { display:none; } .ak-clock { font-size:38px; min-width:52px; }
}
@media (pointer:coarse) { .ak ~ #touch-pad .top { top:150px; } .ak-help { display:none; } .ak-meter { bottom:auto; top:112px; } }
.ak-loading { position:absolute; bottom:40px; left:50%; transform:translateX(-50%); width:min(320px,80vw); height:14px; border-radius:8px; overflow:hidden; background:#efd9bd; box-shadow:inset 0 3px 6px rgb(110 62 24 / .3); }
.ak-loading i { display:block; height:100%; background:#a34706; width:0; transition:width .2s; }
`;

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export class AkhadaHud {
  private readonly el: HTMLElement;
  private readonly hp: HTMLElement[] = [];
  private readonly lag: HTMLElement[] = [];
  private readonly bars: HTMLElement[] = [];
  private readonly names: HTMLElement[] = [];
  private readonly pips: HTMLElement[] = [];
  private readonly meters: HTMLElement[] = [];
  private readonly meterFill: HTMLElement[] = [];
  private readonly combos: HTMLElement[] = [];
  private readonly clock: HTMLElement;
  private readonly announce: HTMLElement;
  private readonly screen: HTMLElement;
  private comboHold = [0, 0];
  private announceUntil = 0;

  public constructor(parent: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.className = 'ak';
    this.el.innerHTML = `
      <div class="ak-top">
        <div class="ak-side l"><div class="ak-name"></div><div class="ak-bar"><i class="lag"></i><i class="hp"></i></div><div class="ak-pips"></div></div>
        <div class="ak-clock">99</div>
        <div class="ak-side r"><div class="ak-name"></div><div class="ak-bar"><i class="lag"></i><i class="hp"></i></div><div class="ak-pips"></div></div>
      </div>
      <div class="ak-meter l"><span>SUPER</span><i></i></div><div class="ak-meter r"><span>SUPER</span><i></i></div>
      <div class="ak-combo l"></div><div class="ak-combo r"></div>
      <div class="ak-announce"><h1></h1><p></p></div>
      <div class="ak-screen"></div>`;
    parent.appendChild(this.el);
    this.el.querySelectorAll<HTMLElement>('.ak-side').forEach((side) => {
      this.names.push(side.querySelector('.ak-name')!);
      this.bars.push(side.querySelector('.ak-bar')!);
      this.hp.push(side.querySelector('.hp')!);
      this.lag.push(side.querySelector('.lag')!);
      this.pips.push(side.querySelector('.ak-pips')!);
    });
    this.el.querySelectorAll<HTMLElement>('.ak-meter').forEach((m) => {
      this.meters.push(m);
      this.meterFill.push(m.querySelector('i')!);
    });
    this.el.querySelectorAll<HTMLElement>('.ak-combo').forEach((c) => this.combos.push(c));
    this.clock = this.el.querySelector('.ak-clock')!;
    this.announce = this.el.querySelector('.ak-announce')!;
    this.screen = this.el.querySelector('.ak-screen')!;
    // Every menu button names the keys it stands for, so mouse, touch and keyboard share one path.
    this.screen.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('[data-keys]');
      if (!button) return;
      for (const code of button.dataset.keys!.split(' ').filter(Boolean)) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      }
    });
  }

  public setFighters(a: Contender, b: Contender): void {
    [a, b].forEach((c, i) => {
      this.names[i].innerHTML = i === 0 ? `${c.name}<small>${c.title}</small>` : `<small>${c.title}</small>${c.name}`;
      this.names[i].style.color = '#fff';
      this.meterFill[i].style.background = `linear-gradient(90deg, ${hex(c.colour)}, #fff)`;
      this.combos[i].style.color = hex(c.colour);
    });
  }

  public update(fight: Fight, dt: number): void {
    fight.fighters.forEach((f, i) => {
      const share = `${(Math.max(0, f.hp) / MAX_HP) * 100}%`;
      this.hp[i].style.width = share;
      this.lag[i].style.width = share;
      this.bars[i].classList.toggle('low', f.hp < MAX_HP * 0.25);
      this.meterFill[i].style.width = `${f.meter}%`;
      this.meters[i].classList.toggle('full', f.meter >= 100);
      const pips = Array.from({ length: ROUNDS_TO_WIN }, (_, k) => `<b class="${k < f.wins ? 'on' : ''}"></b>`).join('');
      if (this.pips[i].innerHTML !== pips) this.pips[i].innerHTML = pips;
      // The combo counter belongs to the attacker: it shows the hits the other one has taken.
      const taken = fight.fighters[1 - i].comboTaken;
      if (taken >= 2) {
        this.combos[i].innerHTML = `${taken} HITS<small>COMBO</small>`;
        this.comboHold[i] = 1.2;
      }
      this.comboHold[i] = Math.max(0, this.comboHold[i] - dt);
      this.combos[i].style.opacity = this.comboHold[i] > 0 ? '1' : '0';
    });
    this.clock.textContent = String(Math.ceil(fight.clock));
    if (this.announceUntil && performance.now() > this.announceUntil) {
      this.announce.classList.remove('show');
      this.announceUntil = 0;
    }
  }

  /** The big call: ROUND 1, FIGHT!, K.O. With a line under it (here, Hindi). */
  public call(text: string, sub = '', seconds = 1.4): void {
    const h = this.announce.querySelector('h1')!;
    h.textContent = text;
    // Restart the slam animation.
    h.style.animation = 'none';
    void h.offsetWidth;
    h.style.animation = '';
    this.announce.querySelector('p')!.textContent = sub;
    this.announce.classList.add('show');
    this.announceUntil = performance.now() + seconds * 1000;
  }

  public hideScreen(): void {
    this.screen.style.display = 'none';
    this.screen.innerHTML = '';
  }

  public loading(share: number): void {
    this.screen.style.display = 'flex';
    if (!this.screen.querySelector('.ak-loading')) this.screen.innerHTML = `<h2>Akhada</h2><div class="sub">Opening the ghats of Kashi</div><div class="ak-loading"><i></i></div>`;
    (this.screen.querySelector('.ak-loading i') as HTMLElement).style.width = `${share * 100}%`;
  }

  public select(roster: Contender[], pick: number, modes: string[], mode: number, arena: StageDef): void {
    this.screen.style.display = 'flex';
    const c = roster[pick];
    // Pressing a card is pressing left or right that many times.
    const steps = (from: number, to: number, back: string, on: string) => Array(Math.abs(to - from)).fill(to < from ? back : on).join(' ');
    const along = this.screen.querySelector('.ak-roster')?.scrollLeft ?? 0;
    const down = this.screen.scrollTop;
    const helpOpen = this.screen.querySelector('details')?.open ?? false;
    this.screen.innerHTML = `
      <h2>Akhada</h2><div class="sub">Asuras of the epics, अखाड़ा</div>
      <div class="ak-roster" role="group" aria-label="Fighters">${roster.map((r, i) => `<button type="button" class="ak-card ${i === pick ? 'p1' : ''}" aria-pressed="${i === pick}" data-keys="${steps(pick, i, 'KeyA', 'KeyD')}"><div class="nm">${r.name}</div><div class="tt">${r.title}</div><div class="sw" style="background:${hex(r.colour)}"></div></button>`).join('')}</div>
      <div class="ak-bio"><b>${c.name}</b>, ${c.source}<br>${c.bio}</div>
      <div class="ak-arena"><button type="button" data-keys="KeyQ" aria-label="Previous arena">◀</button><div><b>${arena.name}</b>, ${arena.state}<small>${arena.legend}</small></div><button type="button" data-keys="KeyE" aria-label="Next arena">▶</button></div>
      <div class="ak-opts" role="group" aria-label="Mode">${modes.map((m, i) => `<button type="button" class="ak-opt ${i === mode ? 'on' : ''}" aria-pressed="${i === mode}" data-keys="${steps(mode, i, 'KeyW', 'KeyS')}">${m}</button>`).join('')}</div>
      <div class="ak-row"><button type="button" class="ak-go" data-keys="Enter">Fight</button></div>
      <details class="ak-help" ${helpOpen ? 'open' : ''}><summary>Moves and keys</summary>
        <kbd>W A S D</kbd> move, jump, crouch · <kbd>U</kbd> <kbd>I</kbd> punch · <kbd>J</kbd> <kbd>K</kbd> kick · hold back to block<br>
        ↓↘→ + punch: blast (<kbd>O</kbd>) · ↓↙← + kick: dash strike (<kbd>L</kbd>) · ↓↘→↓↘→ + punch with a full bar: super (<kbd>;</kbd>)<br>
        ↓↙← + punch: their signature (<kbd>P</kbd>) · →→ dash · ←← back-dash · <kbd>U</kbd>+<kbd>J</kbd> up close: throw<br>
        Player 2: arrows · numpad <kbd>4</kbd> <kbd>5</kbd> punch, <kbd>1</kbd> <kbd>2</kbd> kick, <kbd>6</kbd> blast, <kbd>3</kbd> dash, <kbd>0</kbd> super, <kbd>7</kbd> signature · gamepads work too
      </details>`;
    // The menu is redrawn on every choice; keep it where the player left it.
    this.screen.scrollTop = down;
    const row = this.screen.querySelector<HTMLElement>('.ak-roster')!;
    const card = row.children[pick] as HTMLElement;
    row.scrollLeft = along;
    if (card.offsetLeft < along || card.offsetLeft + card.offsetWidth > along + row.clientWidth) row.scrollLeft = card.offsetLeft - 24;
  }

  /** Before an arcade fight: who, where, which fight of how many, and the rival's taunt. */
  public versus(me: Contender, rival: Contender, round: number, total: number, arena: StageDef): void {
    this.screen.style.display = 'flex';
    this.screen.innerHTML = `
      <div class="sub">Fight ${round} of ${total}: ${arena.name}, ${arena.state}</div>
      <div class="ak-vs">
        <div><b>${me.name}</b><i style="background:${hex(me.colour)}"></i><small>${me.title}</small></div>
        <span>VS</span>
        <div><b>${rival.name}</b><i style="background:${hex(rival.colour)}"></i><small>${rival.title}</small></div>
      </div>
      <div class="ak-bio">“${rival.taunt}”<br><small>${rival.name} · ${rival.source}</small></div>
      <div class="ak-row"><button type="button" class="ak-go" data-keys="Enter">Fight</button><button type="button" class="ak-alt" data-keys="Backspace">Quit the ladder</button></div>`;
  }

  /** The ladder won. */
  public ending(me: Contender): void {
    this.screen.style.display = 'flex';
    this.screen.innerHTML = `<h2>${me.name}</h2><div class="sub">Master of the Akhada, अखाड़े का स्वामी</div>
      <div class="ak-bio">Kashi to Kurukshetra, the shore of the Setu to the golden fort: every rival of the epics has
      fallen to ${me.name}, ${me.title.toLowerCase()}. The diyas burn on the ghats tonight in their name.</div>
      <div class="ak-row"><button type="button" class="ak-go" data-keys="Enter">Choose a fighter</button></div>`;
  }

  public paused(): void {
    this.screen.style.display = 'flex';
    this.screen.innerHTML = `<h2>Paused</h2><div class="ak-row"><button type="button" class="ak-go" data-keys="Enter">Fight on</button><button type="button" class="ak-alt" data-keys="Backspace">Choose a fighter</button></div>`;
  }

  public results(winner: Contender, loserName: string, next = 'ENTER rematch'): void {
    this.screen.style.display = 'flex';
    this.screen.innerHTML = `<h2>${winner.name} wins</h2><div class="sub">${winner.title}. ${loserName} falls.</div>
      <div class="ak-row"><button type="button" class="ak-go" data-keys="Enter">${next.charAt(6).toUpperCase()}${next.slice(7)}</button><button type="button" class="ak-alt" data-keys="Backspace">Choose a fighter</button></div>`;
  }
}
