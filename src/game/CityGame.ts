import * as THREE from 'three';
import { InputEngine } from '../input/InputEngine';
import { InputAction } from '../input/ActionTypes';
import { CityAudio } from '../audio/CityAudio';
import { buildDistrict, type District } from '../city/CityLayout';
import { HeroMotor, type HeroIntent } from '../city/HeroMotor';
import { Arsenal, LOADOUT, WEAPONS, type WeaponId } from '../city/Weapons';
import { Combat, HERO_MAX_ARMOR } from '../city/Combat';
import { Vehicle, VEHICLE_SPECS, separate, coverBox, type DriveIntent } from '../city/Vehicle';
import { CityLife } from '../city/CityLife';
import { CHAPTER_ONE, JobRunner, COIN_REACH, type Job, type Panel } from '../city/Jobs';
import { CityJobUI, type Blip, type StoryPanel } from '../ui/CityJobUI';
import { Chaos, CAR_BLAST, EXPLOSIVES, FIRE_DPS, type Blast, type Explosive } from '../city/Chaos';
import { Outposts, buildOutposts } from '../city/Outposts';
import { Radio, type RadioCue } from '../city/Radio';
import { buildLadders, ladderAt, type Ladder } from '../city/Rooftops';
import { GLIDE_MIN_HEIGHT, type HeroFx } from '../city/HeroMotor';
import { CityRadio } from '../ui/CityRadio';
import { openWilds, waterDepth, type Wilds } from '../city/Wilds';
import { Wildlife, type Animal } from '../city/Wildlife';
import type { Box } from '../city/CityLayout';
import type { Citizen } from '../city/CityLife';

const CHAPTER_KEY = 'vorixa.city.chapter';
const CASH_KEY = 'vorixa.city.cash';
const OUTPOSTS_KEY = 'vorixa.city.outposts';

function loadLiberated(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(OUTPOSTS_KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function loadNumber(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

/** A readable accent for a speaker's panel: their own, or the brightest colour in their palette. */
function accentOf(def: CharacterDef): string {
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  if (def.accent !== undefined) return hex(def.accent);
  let best = 0x3fd8ff;
  let bestLight = -1;
  for (const [name, colour] of Object.entries(def.palette)) {
    if (/skin|hair|black|white|eye/i.test(name)) continue;
    const r = (colour >> 16) & 255;
    const g = (colour >> 8) & 255;
    const b = colour & 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma > bestLight) {
      bestLight = chroma;
      best = colour;
    }
  }
  return hex(best);
}
import { CityRenderer } from '../rendering/city/CityRenderer';
import { installTouchPad, isTouch } from '../ui/TouchPad';
import { CityHUD, type SlotInfo, type CrewEntry } from '../ui/CityHUD';
import { CANTOR, CREW, PERKS, perkEffects, unlocked, type CharacterDef, type PerkEffects } from '../city/Crew';

const PROGRESS_KEY = 'vorixa.city.progress';
const CREW_KEY = 'vorixa.city.crew';

function loadProgress(): { waves: number; crew: string } {
  try {
    const waves = Number(localStorage.getItem(PROGRESS_KEY)) || 0;
    return { waves, crew: localStorage.getItem(CREW_KEY) ?? 'vex' };
  } catch {
    return { waves: 0, crew: 'vex' };
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: progress lasts the session.
  }
}

/**
 * Runs VORIXA City (ADR-0014): the hero on foot in the downtown district (phase 1) with
 * Counter-Strike-style gunplay against a crew holding the district (phase 2).
 *
 * The mouse is captured with pointer lock while playing; Esc releases it and brings back the card.
 * The hero, the guns and the fight step together at a fixed 120 Hz.
 */

const TICK = 1 / 120;
const MAX_FRAME = 0.1;
const MOUSE_SENSITIVITY = 0.0022;
const PITCH_LIMIT = 1.25;
const NEXT_WAVE_DELAY = 6;

export class CityGame {
  private readonly input = new InputEngine();
  private readonly audio = new CityAudio();
  private stride = 0;
  private lastStars = 0;
  private readonly district: District = buildDistrict(4);
  private readonly hero: HeroMotor;
  private readonly arsenal = new Arsenal(0x5eed);
  private readonly combat: Combat;
  private readonly hud: CityHUD;
  private readonly intent: HeroIntent = {
    forward: 0,
    right: 0,
    cameraYaw: 0,
    sprint: false,
    walk: false,
    jumpPressed: false,
    faceCamera: false
  };
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private lastTime = -1;
  private accumulator = 0;
  private playing = false;
  private started = false;
  private down = false;
  private downFor = 0;
  private nextWaveIn = -1;
  private readonly wavePoints: [number, number][];
  private readonly vehicles: Vehicle[];
  private readonly life: CityLife;
  private policeTimer = 0;
  private readonly jobUI: CityJobUI;
  private chapter = loadNumber(CHAPTER_KEY);
  private cash = loadNumber(CASH_KEY);
  private runner: JobRunner | null = null;
  /** What happens when the storyboard on screen is closed. */
  private afterStory: (() => void) | null = null;
  private briefingDue = true;
  private jobCar: Vehicle | null = null;
  private coins: { x: number; y: number; z: number; taken: boolean }[] = [];
  private driving: Vehicle | null = null;
  private readonly drive: DriveIntent = { throttle: 0, steer: 0, handbrake: false };
  private mouseMovedAt = -99;
  private clock = 0;
  private wavesCleared: number;
  private crew: CharacterDef;
  private perks: PerkEffects = perkEffects(undefined);
  private browsing = 0;
  private timeScale = 1;
  private waveIndex = 0;
  /** Barrels, propane, burning cars and the fires they leave (the Far Cry layer). */
  private readonly chaos = new Chaos();
  private readonly outposts: Outposts;
  /** Each standing explosive's solid box in the colliders, taken out when it goes. */
  private readonly explosiveBoxes = new Map<number, Box>();
  /** Wrecked cars burning down to their blast: seconds left. */
  private readonly carFuses = new Map<Vehicle, number>();
  private readonly blown = new Set<Vehicle>();
  /** Cantor, on the hero's frequency. */
  private readonly radio = new Radio();
  private readonly radioUI: CityRadio;
  private saidHello = false;
  /** Outposts Cantor has already warned the hero off. */
  private readonly approached = new Set<string>();
  /** When recent blasts went off, to notice a chain reaction. */
  private readonly blasts: number[] = [];
  private quietKills = 0;
  private readonly ladders: Ladder[];
  private climbedOnce = false;
  /** The wild country north of the city, and what lives there. */
  private readonly wilds: Wilds;
  private readonly wildlife: Wildlife;
  private lastHowl = -99;
  private saidWilds = false;

  public constructor(
    private readonly renderer: CityRenderer,
    private readonly canvas: HTMLCanvasElement,
    container: HTMLElement
  ) {
    // North of the last road the city opens onto the wild country (before anything is built on the
    // district: it takes down the northern skyline and gives the ground its hills).
    this.wilds = openWilds(this.district);
    const ground = this.wilds.ground;
    // The Choir's outposts close their roads: their barricades are part of the city's solids.
    this.outposts = new Outposts(buildOutposts(this.district.pitch), loadLiberated());
    this.district.colliders.push(...this.outposts.solids);
    this.hero = new HeroMotor(this.district.colliders, this.district.bounds, ground);
    this.combat = new Combat(this.district.colliders, this.district.bounds, ground, true);
    this.wildlife = new Wildlife(this.wilds, this.district.colliders, this.district.bounds);
    this.life = new CityLife(this.district, 28);
    // Nobody parks inside an outpost.
    const parking = this.district.parking.filter((p) => this.outposts.defs.every((o) => Math.hypot(p.x - o.x, p.z - o.z) > 13));
    this.vehicles = parking.map((p, n) =>
      new Vehicle(n + 1, VEHICLE_SPECS[p.model], this.district.colliders, this.district.bounds).place(p.x, p.z, p.heading)
    );
    this.outposts.populate(this.combat, this.chaos);
    for (const e of this.chaos.explosives) {
      const box = Chaos.box(e);
      this.explosiveBoxes.set(e.id, box);
      this.district.colliders.push(box);
    }
    this.renderer.chaos = this.chaos;
    this.renderer.outposts = this.outposts;
    this.renderer.wilds = this.wilds;
    this.renderer.wildlife = this.wildlife;
    this.ladders = buildLadders(this.district);
    const s = this.district.spawn;
    this.hero.place(s.x, s.z, s.yaw + Math.PI);
    this.renderer.yaw = s.yaw;
    const P = this.district.pitch;
    // Each wave holds a different intersection, working out from the start.
    this.wavePoints = [[P, 0], [P, P], [2 * P, P], [2 * P, 2 * P], [P, 2 * P], [0, P]];

    const progress = loadProgress();
    this.wavesCleared = progress.waves;
    this.crew = unlocked(this.progress).find((c) => c.id === progress.crew) ?? CREW[0];
    this.renderer.heroDef = this.crew;
    this.applyPerks();

    this.hud = new CityHUD(container);
    this.hud.onOpenSafehouse = () => this.openSafehouse();
    this.hud.onBrowse = (i) => this.browse(i);
    this.hud.onPick = () => this.pick();
    this.hud.onCloseSafehouse = () => this.closeSafehouse();
    this.jobUI = new CityJobUI(container.querySelector<HTMLElement>('#rush-hud.city') ?? container);
    this.radioUI = new CityRadio(container.querySelector<HTMLElement>('#rush-hud.city') ?? container);
    this.jobUI.onContinue = () => this.continueStory();
    this.jobUI.onRetry = () => this.retryJob();
    this.jobUI.setCash(this.cash);
    installTouchPad(container, {
      move: 'stick',
      visible: () => this.playing && !this.down,
      // A thumb travels far less than a mouse for the same turn.
      onLook: (dx, dy) => this.input.addLook(dx * 2.4, dy * 2.4),
      top: [{ label: 'Pause', press: () => this.release() }],
      buttons: [
        { label: 'Fire', code: 'KeyJ', primary: true },
        { label: 'Aim', code: 'KeyQ' },
        { label: 'Jump', code: 'Space' },
        { label: 'Run', code: 'ShiftLeft' },
        { label: 'Load', code: 'KeyR' },
        { label: 'Swap', press: () => window.dispatchEvent(new WheelEvent('wheel', { deltaY: 1 })) },
        { label: 'Car', code: 'KeyF' },
        { label: 'Act', code: 'KeyE' }
      ]
    });
    this.hud.onPlay = () => this.capture();
    this.hud.onRespawn = () => this.respawn();
    this.hud.onBack = () => {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'rush');
      window.location.href = url.toString();
    };
    canvas.addEventListener('click', () => {
      if (this.renderer.ready && !this.playing && !this.down && !this.hud.safehouseOpen) this.capture();
    });
    document.addEventListener('pointerlockchange', () => {
      this.playing = document.pointerLockElement === this.canvas;
      if (!this.hud.safehouseOpen) this.hud.showCard(!this.playing && !this.down, this.started);
    });
    window.addEventListener('keydown', (e) => {
      if (this.jobUI.storyOpen) {
        if (e.code === 'Space' || e.code === 'Enter') this.continueStory();
        return;
      }
      if (this.jobUI.failOpen) {
        if (e.code === 'KeyR' || e.code === 'Enter') this.retryJob();
        return;
      }
      if (this.hud.safehouseOpen) {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.browse((this.browsing + 1) % CREW.length);
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.browse((this.browsing - 1 + CREW.length) % CREW.length);
        else if (e.code === 'Enter') this.pick();
        else if (e.code === 'Escape' || e.code === 'KeyH') this.closeSafehouse();
        return;
      }
      if (e.code === 'KeyH' && this.renderer.ready && !this.driving && !this.down) {
        this.openSafehouse();
        return;
      }
      if (e.code === 'KeyF' && this.playing && !this.down) this.toggleCar();
      if (e.code === 'KeyE' && this.playing && !this.down && !this.driving) this.action();
      const slot = Number(e.code.replace('Digit', '')) - 1;
      if (e.code.startsWith('Digit') && slot >= 0 && slot < LOADOUT.length) this.select(LOADOUT[slot]);
    });
    window.addEventListener('wheel', (e) => {
      if (!this.playing) return;
      const i = LOADOUT.indexOf(this.arsenal.current);
      this.select(LOADOUT[(i + (e.deltaY > 0 ? 1 : -1) + LOADOUT.length) % LOADOUT.length]);
    });
    // Development only: a handle for play-testing from the console, where pointer lock may be refused.
    if (import.meta.env.DEV) (window as unknown as { vorixa: CityGame }).vorixa = this;
    const unlock = () => void this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    this.renderer
      .load(this.district, (share) => this.hud.progress(share))
      .then(() => {
        this.hud.loaded();
        this.renderer.combatView?.setWeapon(this.arsenal.current);
        this.renderer.setOutposts(this.outposts.defs, `#${(CREW[0].accent ?? 0x8a6cf0).toString(16).padStart(6, '0')}`);
        this.renderer.chaosView.setExplosives(this.chaos);
        this.renderer.setLadders(this.ladders, `#${(this.crew.accent ?? 0x8a6cf0).toString(16).padStart(6, '0')}`);
        void this.renderer.portrait(CANTOR).then((url) => this.radioUI.setPortrait(url)).catch(() => {});
        this.applyLook();
        // The chapter first; once it is done, the turf war never stops.
        if (!this.currentJob) {
          this.briefingDue = false;
          this.startWave();
        }
      })
      .catch((error: unknown) => {
        console.error('[city] could not load', error);
        this.hud.failed('Could not load the city');
      });
  }

  public start(): void {
    requestAnimationFrame((t) => this.frame(t));
  }

  private capture(): void {
    if (!this.renderer.ready) return;
    if (this.briefingDue && this.currentJob) {
      this.briefingDue = false;
      void this.openBriefing(this.currentJob);
      return;
    }
    if (this.jobUI.storyOpen || this.jobUI.failOpen) return;
    this.started = true;
    // A finger has no pointer to lock, and iPhones do not offer it at all.
    if (isTouch() || !('requestPointerLock' in this.canvas)) {
      this.playing = true;
      this.hud.showCard(false);
      return;
    }
    // Some browsers refuse pointer lock (and say so by rejecting); the game still works.
    Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
  }

  /** Hands the pointer back so a menu can be used. Without a lock there is no event to wait for. */
  private letGo(): void {
    void document.exitPointerLock?.();
    if (isTouch()) this.playing = false;
  }

  /** The touch pad's pause: what letting go of the mouse does on a desktop. */
  private release(): void {
    this.playing = false;
    this.hud.showCard(true, true);
  }

  private select(id: WeaponId): void {
    const a = this.arsenal;
    if (a.ammo[id].mag + a.ammo[id].reserve <= 0 && id !== a.current) return;
    a.select(id);
    this.renderer.combatView?.setWeapon(id);
  }

  // ─── The story: jobs and storyboards ─────────────────────────────────────────────────────

  private get currentJob(): Job | null {
    return CHAPTER_ONE[this.chapter] ?? null;
  }

  private async panelsFor(lines: readonly Panel[]): Promise<StoryPanel[]> {
    const out: StoryPanel[] = [];
    for (const p of lines) {
      if (p.speaker === 'choir') {
        // The Choir speaks with Cantor's voice, and his face.
        const portrait = await this.renderer.portrait(CANTOR).catch(() => null);
        out.push({ name: CANTOR.name, alias: 'The Choir', line: p.line, portrait, accent: '#b01828', villain: true });
        continue;
      }
      const def = CREW.find((c) => c.id === p.speaker) ?? CREW[0];
      const portrait = await this.renderer.portrait(def).catch(() => null);
      out.push({ name: def.name, alias: def.alias, line: p.line, portrait, accent: accentOf(def), villain: false });
    }
    return out;
  }

  private async openStory(kicker: string, title: string, lines: readonly Panel[], after: () => void): Promise<void> {
    this.letGo();
    this.playing = false;
    this.hud.showCard(false);
    this.afterStory = after;
    this.jobUI.showStory(kicker, title, await this.panelsFor(lines));
  }

  private openBriefing(job: Job): Promise<void> {
    return this.openStory(`Chapter 1 · Job ${this.chapter + 1} of ${CHAPTER_ONE.length}`, job.title, job.briefing, () => this.startJob(job));
  }

  private continueStory(): void {
    if (this.jobUI.reveal()) return;
    this.jobUI.closeStory();
    const after = this.afterStory;
    this.afterStory = null;
    after?.();
    this.capture();
  }

  private startJob(job: Job): void {
    this.runner = new JobRunner(job);
    this.runner.start();
    this.handleJobEvents();
    this.hud.banner(job.title, job.steps[0].text);
  }

  private retryJob(): void {
    this.jobUI.showFail(false);
    this.combat.clearChoir();
    this.combat.standDownPolice();
    this.life.heat = 0;
    this.coins = [];
    this.renderer.jobView.setCoins([]);
    if (this.jobCar && this.jobCar !== this.driving) {
      this.vehicles.splice(this.vehicles.indexOf(this.jobCar), 1);
      this.jobCar = null;
    }
    if (this.down) {
      this.downFor = 99;
      this.respawn();
    }
    const job = this.currentJob;
    if (job) this.startJob(job);
    this.capture();
  }

  private failJob(reason: string): void {
    if (!this.runner) return;
    this.runner = null;
    this.renderer.jobView.setTarget(null);
    this.jobUI.setObjective(null);
    this.letGo();
    this.jobUI.showFail(true, 'Job failed', reason);
    this.audio.cue('fail');
  }

  private completeJob(cash: number): void {
    const job = this.currentJob!;
    this.runner = null;
    this.cash += cash;
    save(CASH_KEY, String(this.cash));
    this.jobUI.setCash(this.cash);
    this.chapter++;
    save(CHAPTER_KEY, String(this.chapter));
    this.renderer.jobView.setTarget(null);
    this.jobUI.setObjective(null);
    this.coins = [];
    this.renderer.jobView.setCoins([]);
    const paid = '+$' + cash.toLocaleString('en-US');
    this.hud.banner('Job complete', job.title + ' · ' + paid);
    this.audio.cue('complete');
    void this.openStory(job.title + ' · complete', paid, job.outro, () => {
      const next = this.currentJob;
      if (next) void this.openBriefing(next);
      else {
        this.hud.banner('Chapter 1 complete', 'Downtown is yours. The Choir keeps coming: turf war');
        this.startWave();
      }
    });
  }

  private handleJobEvents(): void {
    const r = this.runner;
    if (!r) return;
    for (const e of [...r.events]) {
      switch (e.type) {
        case 'placeCar': {
          // Clear the kerb, then park the target car.
          for (let i = this.vehicles.length - 1; i >= 0; i--) {
            const v = this.vehicles[i];
            if (v !== this.driving && Math.hypot(v.x - e.x, v.z - e.z) < 6) this.vehicles.splice(i, 1);
          }
          const car = new Vehicle(1000 + this.chapter, VEHICLE_SPECS[e.model], this.district.colliders, this.district.bounds).place(e.x, e.z, e.heading);
          car.speedScale = this.perks.carSpeed;
          car.damageScale = this.perks.carDamage;
          this.vehicles.push(car);
          this.jobCar = car;
          break;
        }
        case 'spawnCrew':
          this.combat.spawnWave(e.x, e.z, e.count);
          break;
        case 'setHeat':
          this.life.heat = e.stars;
          this.life.raiseHeat(0);
          break;
        case 'placeCoins':
          this.coins = e.coins.map((c) => ({ ...c, taken: false }));
          this.renderer.jobView.setCoins(this.coins);
          break;
        case 'spawnBoss':
          this.cantor('bossArrive');
          this.combat.spawn('boss', e.x, e.z, Math.atan2(this.hero.x - e.x, this.hero.z - e.z));
          this.combat.spawnWave(e.x, e.z, e.guards);
          this.hud.banner('Cantor', 'Plated. Aim for the head');
          break;
        case 'step':
          if (e.index > 0) {
            this.hud.feed(`Objective: ${e.text}`);
            this.audio.cue('objective');
          }
          break;
        case 'complete':
          this.completeJob(e.cash);
          return;
        case 'failed':
          this.failJob(e.reason);
          return;
      }
    }
  }

  private stepJob(dt: number): void {
    const r = this.runner;
    if (!r) return;
    // Stars: collected by touching them (from the middle of the hero).
    for (const c of this.coins) {
      if (c.taken) continue;
      if (Math.hypot(this.hero.x - c.x, this.hero.y + 1 - c.y, this.hero.z - c.z) < COIN_REACH + 0.25) {
        c.taken = true;
        this.renderer.jobView.setCoins(this.coins);
        this.hud.feed(`★ ${this.coins.filter((k) => k.taken).length} / ${this.coins.length}`, true);
        this.audio.cue('star');
      }
    }
    r.update(
      {
        heroX: this.hero.x,
        heroZ: this.hero.z,
        driving: this.driving?.spec.model ?? null,
        inJobCar: !!this.jobCar && this.driving === this.jobCar,
        choirAlive: this.combat.alive,
        stars: this.life.stars,
        coinsTaken: this.coins.filter((c) => c.taken).length,
        bossAlive: this.combat.bossAlive
      },
      dt
    );
    this.handleJobEvents();
    const s = r.current;
    if (!s || !this.runner) return;
    const t = r.target;
    this.renderer.jobView.setTarget(t);
    let meta = '';
    if (t) meta = `${Math.round(Math.hypot(t.x - this.hero.x, t.z - this.hero.z))} m`;
    if (s.kind === 'clear' || s.kind === 'boss') meta = `${this.combat.alive} left${this.combat.bossAlive ? ` · Cantor ${Math.max(0, Math.round(this.combat.boss!.hp))} HP` : ''}`;
    if (s.kind === 'escape') meta = this.combat.policeWatching ? 'They can see you: break line of sight' : 'Out of sight: stay hidden';
    if (s.kind === 'collect') meta = `${this.coins.filter((c) => c.taken).length} / ${this.coins.length} stars`;
    this.jobUI.setObjective(`Job ${this.chapter + 1} · ${r.job.title}`, s.text, meta, r.timeLeft);
  }

  private drawRadar(): void {
    const blips: Blip[] = [];
    for (const e of this.combat.enemies) {
      if (e.state === 'dead') continue;
      blips.push({ x: e.motor.x, z: e.motor.z, kind: e.kind === 'police' ? 'police' : e.kind === 'boss' ? 'boss' : 'enemy' });
    }
    for (const c of this.coins) if (!c.taken) blips.push({ x: c.x, z: c.z, kind: 'coin' });
    for (const an of this.wildlife.animals) {
      if (an.state === 'dead' || Math.hypot(an.motor.x - this.hero.x, an.motor.z - this.hero.z) > 70) continue;
      blips.push({ x: an.motor.x, z: an.motor.z, kind: an.kind === 'wolf' ? 'wolf' : 'animal' });
    }
    for (const o of this.outposts.defs) blips.push({ x: o.x, z: o.z, kind: this.outposts.stateOf(o.id) === 'liberated' ? 'ours' : 'outpost' });
    const t = this.runner?.target;
    if (t) blips.push({ x: t.x, z: t.z, kind: 'objective' });
    this.jobUI.drawRadar(this.hero.x, this.hero.z, this.renderer.yaw, { pitch: this.district.pitch, count: this.district.roadsX }, blips);
  }

  // ─── The Safehouse: choose who to play ────────────────────────────────────────────────────

  private crewEntries(): CrewEntry[] {
    const open = new Set(unlocked(this.progress).map((c) => c.id));
    return CREW.map((c) => ({
      name: c.name,
      alias: c.alias,
      role: c.role,
      bio: c.bio,
      perkName: c.perk ? PERKS[c.perk].name : '',
      perkText: c.perk ? PERKS[c.perk].text : '',
      unlocked: open.has(c.id),
      lockText: `clear ${c.unlockAt} wave${c.unlockAt === 1 ? '' : 's'}`,
      current: c.id === this.crew.id
    }));
  }

  private openSafehouse(): void {
    if (!this.renderer.ready) return;
    this.browsing = CREW.findIndex((c) => c.id === this.crew.id);
    this.letGo();
    this.playing = false;
    this.renderer.showroomOpen = true;
    this.hud.showSafehouse(true);
    this.browse(this.browsing);
  }

  private browse(index: number): void {
    this.browsing = index;
    this.hud.setSafehouse(this.crewEntries(), index);
    void this.renderer.showroom.show(CREW[index]);
  }

  private pick(): void {
    const def = CREW[this.browsing];
    if (!unlocked(this.progress).some((c) => c.id === def.id)) return;
    if (def.id !== this.crew.id) {
      this.crew = def;
      save(CREW_KEY, def.id);
      void this.renderer.setHero(def);
      this.applyPerks();
      this.hud.feed(`Playing as ${def.name} · ${def.perk ? PERKS[def.perk].name : ''}`);
    }
    this.closeSafehouse();
    this.capture();
  }

  private closeSafehouse(): void {
    this.renderer.showroomOpen = false;
    this.hud.showSafehouse(false);
    this.hud.showCard(!this.playing, this.started);
  }

  /** The first-person arms wear the current crew member's skin and sleeves. */
  private applyLook(): void {
    const { arms, palette } = this.crew;
    if (arms) {
      this.renderer.combatView?.setArmColours(arms.skin, arms.sleeve);
      return;
    }
    const sleeve = Object.entries(palette).find(([name]) => !/skin|hair|eye|brow|moustache|gold|earring/i.test(name));
    this.renderer.combatView?.setArmColours(palette.Skin ?? 0xd8a67c, sleeve ? sleeve[1] : 0x3a3f4a);
  }

  /** The current crew member's perk, applied to the guns, the fight and the cars. */
  private applyPerks(): void {
    this.applyLook();
    const e = perkEffects(this.crew.perk);
    this.perks = e;
    this.arsenal.reloadScale = e.reloadTime;
    const c = this.combat;
    c.armorMax = e.armorMax;
    c.armor = Math.min(c.armor, e.armorMax);
    if (e.armorMax > 50) c.armor = e.armorMax;
    c.regenCap = e.regenCap;
    c.headshotScale = e.headshot;
    c.closeScale = e.closeDamage;
    c.spotScale = e.spotDelay;
    for (const v of this.vehicles) {
      v.speedScale = e.carSpeed;
      v.damageScale = e.carDamage;
    }
    if (e.bonusAmmo) for (const id of LOADOUT) this.arsenal.addAmmo(id, WEAPONS[id].magazine);
  }

  /** Nearest car within reach of the hero, or null. */
  private carNearHero(): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = 3.2;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.hero.x, v.z - this.hero.z);
      if (d < bestD) {
        best = v;
        bestD = d;
      }
    }
    return best;
  }

  /** F: get into the nearest car, or out of this one (on the driver's side, or the other if blocked). */
  private toggleCar(): void {
    const r = this.renderer;
    if (this.driving) {
      const car = this.driving;
      if (Math.abs(car.forwardSpeed) > 6) return;
      const rx = Math.cos(car.heading);
      const rz = -Math.sin(car.heading);
      for (const side of [-1, 1]) {
        const x = car.x + rx * side * 1.7;
        const z = car.z + rz * side * 1.7;
        const blocked = this.district.colliders.some((b) => b.height > 0.4 && x > b.minX - 0.4 && x < b.maxX + 0.4 && z > b.minZ - 0.4 && z < b.maxZ + 0.4);
        if (blocked) continue;
        this.hero.place(x, z, car.heading);
        break;
      }
      car.occupied = false;
      this.driving = null;
      r.driving = null;
      this.hud.feed('On foot');
      return;
    }
    const car = this.carNearHero();
    if (!car || car.health <= 0) return;
    car.occupied = true;
    this.driving = car;
    r.driving = car;
    // Look down the road the car is facing.
    r.yaw = car.heading + Math.PI;
    r.pitch = -0.08;
    this.hud.feed(`${car.spec.model.replace(/(\d)/, ' $1')} · F to get out`);
  }

  private startWave(): void {
    const [x, z] = this.wavePoints[this.waveIndex % this.wavePoints.length];
    this.waveIndex++;
    this.combat.spawnWave(x, z, 3 + this.waveIndex * 2);
    this.cantor('wave');
    this.hud.banner(`Wave ${this.combat.wave}`, `${this.combat.alive} armed, holding the intersection ahead`);
  }

  private respawn(): void {
    if (!this.down || this.downFor < 1) return;
    this.down = false;
    const s = this.district.spawn;
    this.hero.place(s.x, s.z, s.yaw + Math.PI);
    this.renderer.yaw = s.yaw;
    this.renderer.pitch = -0.12;
    this.combat.reviveHero();
    this.renderer.heroEvent('stow');
    // Waking up in hospital wipes the slate, as in GTA.
    this.life.heat = 0;
    // A fresh pistol magazine at least: nobody respawns empty-handed.
    const pistol = this.arsenal.ammo.pistol;
    pistol.mag = WEAPONS.pistol.magazine;
    pistol.reserve = Math.max(pistol.reserve, WEAPONS.pistol.reserve);
    for (const e of this.combat.enemies) if (e.state !== 'dead') e.state = 'idle';
    this.hud.showDown(false);
    const job = this.currentJob;
    if (job && !this.runner) {
      this.combat.clearChoir();
      this.coins = [];
      this.renderer.jobView.setCoins([]);
      this.startJob(job);
    }
    this.capture();
  }

  private frame(nowMs: number): void {
    const now = nowMs / 1000;
    const dt = this.lastTime < 0 ? 0 : Math.max(0, Math.min(now - this.lastTime, MAX_FRAME));
    this.lastTime = now;
    const r = this.renderer;
    const i = this.input;
    const active = this.playing && !this.down;

    this.clock += dt;
    if (i.getAxis(InputAction.LOOK_X) !== 0 || i.getAxis(InputAction.LOOK_Y) !== 0) this.mouseMovedAt = this.clock;
    if (active) {
      r.yaw -= i.getAxis(InputAction.LOOK_X) * MOUSE_SENSITIVITY;
      r.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, r.pitch - i.getAxis(InputAction.LOOK_Y) * MOUSE_SENSITIVITY));
      if (i.isJustPressed(InputAction.VIEW_TOGGLE)) r.view = r.view === 'third' ? 'first' : 'third';
      if (i.isJustPressed(InputAction.RESTART)) this.arsenal.reload();
      if (i.isJustPressed(InputAction.MUTE_TOGGLE)) this.hud.feed(this.audio.toggleMute() ? 'Sound off (M)' : 'Sound on (M)');
    } else if (this.down && i.isJustPressed(InputAction.RESTART)) this.respawn();
    r.aiming = active && i.isPressed(InputAction.ITEM);
    r.aimFov = WEAPONS[this.arsenal.current].aimFov;

    // Driving: WASD drive the car, Space is the handbrake, and the camera settles behind the car
    // unless the mouse has just looked around.
    const car = this.driving;
    const drive = this.drive;
    drive.throttle = car && active ? (i.isPressed(InputAction.MOVE_FORWARD) ? 1 : 0) - (i.isPressed(InputAction.MOVE_BACKWARD) ? 1 : 0) : 0;
    drive.steer = car && active ? (i.isPressed(InputAction.STRAFE_RIGHT) ? 1 : 0) - (i.isPressed(InputAction.STRAFE_LEFT) ? 1 : 0) : 0;
    drive.handbrake = !!car && active && i.isPressed(InputAction.JUMP);
    if (car && this.clock - this.mouseMovedAt > 1.2) {
      const behind = car.heading + Math.PI;
      const d = Math.atan2(Math.sin(behind - r.yaw), Math.cos(behind - r.yaw));
      r.yaw += d * (1 - Math.exp(-3 * dt));
      r.pitch += (-0.1 - r.pitch) * (1 - Math.exp(-3 * dt));
    }

    const intent = this.intent;
    intent.forward = active && !car ? (i.isPressed(InputAction.MOVE_FORWARD) ? 1 : 0) - (i.isPressed(InputAction.MOVE_BACKWARD) ? 1 : 0) : 0;
    intent.right = active && !car ? (i.isPressed(InputAction.STRAFE_RIGHT) ? 1 : 0) - (i.isPressed(InputAction.STRAFE_LEFT) ? 1 : 0) : 0;
    intent.cameraYaw = r.yaw;
    intent.sprint = active && !car && i.isPressed(InputAction.DASH) && !r.aiming;
    intent.jumpPressed = active && !car && i.isJustPressed(InputAction.JUMP);
    intent.faceCamera = r.aiming || r.view === 'first' || r.sinceFired < 0.6;
    const trigger = active && !car && this.hero.mode !== 'climb' && (i.isPressed(InputAction.FIRE) || i.isJustPressed(InputAction.FIRE));

    const slow = r.aiming && this.perks.bulletTimeWhenAiming ? 0.45 : 1;
    this.timeScale += (slow - this.timeScale) * (1 - Math.exp(-10 * dt));
    if (car && this.perks.carRepair && car.health > 0) car.health = Math.min(100, car.health + 2 * dt);
    this.accumulator += dt * this.timeScale;
    while (this.accumulator >= TICK) {
      this.stepCars();
      this.hero.step(intent, TICK);
      if (car) {
        // The hero rides along: enemies aim at the car, and its speed makes it hard to hit.
        this.hero.x = car.x;
        this.hero.z = car.z;
        this.hero.vx = car.vx;
        this.hero.vz = car.vz;
        this.hero.facing = car.heading;
      }
      for (const fx of this.hero.fx) {
        r.heroEvent(fx);
        this.onHeroFx(fx);
      }
      this.hero.updraft = this.hero.mode === 'glide' ? this.chaos.updraft(this.hero.x, this.hero.z, this.hero.height) : 0;
      intent.jumpPressed = false;
      this.stepGuns(trigger);
      this.stepCombat();
      this.stepWilds();
      this.stepChaos();
      this.stepOutposts();
      this.stepLife();
      this.accumulator -= TICK;
    }

    if (this.down) this.downFor += dt;
    if (this.nextWaveIn > 0) {
      this.nextWaveIn -= dt;
      if (this.nextWaveIn <= 0) this.startWave();
    }

    // HUD.
    const a = this.arsenal;
    const w = a.def;
    const ammo = a.ammo[a.current];
    const slots: SlotInfo[] = LOADOUT.map((id, n) => ({ key: String(n + 1), name: WEAPONS[id].name, owned: a.ammo[id].mag + a.ammo[id].reserve > 0 }));
    this.hud.setWeapon(w.name, ammo.mag, ammo.reserve, a.reloading > 0, slots, LOADOUT.indexOf(a.current));
    this.hud.setVitals(this.combat.hp, (this.combat.armor / Math.max(HERO_MAX_ARMOR, this.combat.armorMax)) * 50);
    this.hud.setEnemies(this.combat.alive);
    this.hud.setView(r.view === 'first');
    const moving = Math.min(1, this.hero.speed / 4.6);
    const spread = w.spread * (r.aiming ? w.aimSpread : 1) + w.moveSpread * moving + (this.hero.grounded ? 0 : 0.05);
    this.hud.setCrosshair(active, spread, r.camera.fov);
    r.combatView?.reloading(a.reloadProgress);
    r.reloadProgress = a.reloadProgress;
    if (r.combatView) r.combatView.holstered = !!this.driving;

    this.stepSound(dt, car, drive.throttle);
    this.hud.setVehicle(car ? { speed: Math.abs(car.forwardSpeed), health: car.health } : null, !car && active && !!this.carNearHero());
    this.hud.setHeat(this.life.stars);
    this.showOutposts(active && !car);
    // Cantor: quiet while paused or reading a storyboard; he says hello once the hero is out.
    const fill = { crew: this.crew.name.split(' ')[0] };
    if (active && !this.saidHello && this.clock > 8) {
      this.saidHello = true;
      this.cantor('hello');
    }
    const idle = this.radio.step(active ? dt : 0, fill);
    if (idle) this.onAir(idle.text, idle.seconds);
    this.radioUI.update(dt);
    // The objective panel shows even while paused; the job only advances in play.
    this.stepJob(active ? dt : 0);
    this.drawRadar();
    r.render(this.hero, dt, this.combat, this.vehicles, this.life);
    i.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Listener, engine, tyres, siren, footsteps and the heat alarm, once a frame. */
  private stepSound(dt: number, car: Vehicle | null, throttle: number): void {
    const a = this.audio;
    a.setListener(this.hero.x, this.hero.z, this.renderer.yaw);
    a.setWind(this.hero.mode === 'glide' ? Math.min(1, this.hero.speed / 17) : 0);
    a.setEngine(car ? { speedT: Math.abs(car.forwardSpeed) / (car.spec.maxSpeed * car.speedScale), throttle: Math.abs(throttle), slip: car.slip } : null);
    let nearest: { x: number; z: number } | null = null;
    let best = Infinity;
    for (const e of this.combat.enemies) {
      if (e.kind !== 'police' || e.state === 'dead') continue;
      const d = Math.hypot(e.motor.x - this.hero.x, e.motor.z - this.hero.z);
      if (d < best) {
        best = d;
        nearest = { x: e.motor.x, z: e.motor.z };
      }
    }
    a.setSiren(nearest, dt);
    // Footsteps, one per stride.
    if (!car && this.hero.grounded && this.hero.speed > 0.6) {
      this.stride += this.hero.speed * dt;
      const length = this.hero.speed > 5 ? 1.7 : 1.1;
      if (this.stride > length) {
        this.stride = 0;
        a.footstep(this.hero.x, this.hero.z, this.hero.speed > 5);
      }
    }
    if (this.life.stars > this.lastStars) {
      a.cue('heat');
      if (this.life.stars >= 3) this.cantor('heat');
    }
    this.lastStars = this.life.stars;
  }

  private stepCars(): void {
    for (const v of this.vehicles) {
      v.step(v === this.driving ? this.drive : { throttle: 0, steer: 0, handbrake: true }, TICK);
      for (const fx of v.fx) {
        if (fx.type === 'crash') {
          this.renderer.vehicleView?.crash(fx.x, fx.z, fx.impact);
          if (v === this.driving) {
            this.renderer.punchPitch += Math.min(0.08, fx.impact * 0.004);
            this.audio.crash(fx.x, fx.z, fx.impact);
          }
        } else if (fx.type === 'wrecked') this.setCarAlight(v);
      }
    }
    for (let a = 0; a < this.vehicles.length; a++) {
      for (let b = a + 1; b < this.vehicles.length; b++) {
        const va = this.vehicles[a];
        const vb = this.vehicles[b];
        if (Math.abs(va.x - vb.x) > 6 || Math.abs(va.z - vb.z) > 6) continue;
        const impact = separate(va, vb);
        if (impact > 4 && (va === this.driving || vb === this.driving)) {
          this.audio.crash(va.x, va.z, impact);
          this.renderer.vehicleView?.crash((va.x + vb.x) / 2, (va.z + vb.z) / 2, impact);
        }
      }
    }
    // Cars are cover: bullets stop at them, both ways (not the one being driven).
    const cover = this.combat.cover;
    cover.length = 0;
    for (const v of this.vehicles) {
      if (v === this.driving) continue;
      cover.push(coverBox(v, { minX: 0, maxX: 0, minZ: 0, maxZ: 0, height: 0 }));
    }
    const car = this.driving;
    if (car) {
      const [ax, az, bx, bz] = car.circles();
      const speed = Math.abs(car.forwardSpeed);
      const hits =
        this.combat.runOver(ax, az, car.spec.radius, speed) +
        this.combat.runOver(bx, bz, car.spec.radius, speed) +
        this.life.runOver(ax, az, car.spec.radius, speed) +
        this.life.runOver(bx, bz, car.spec.radius, speed);
      if (hits > 0) this.renderer.punchPitch += 0.03;
    }
  }

  /** Citizens walk and panic; HEAT brings the police, and cooling it sends them home. */
  private stepLife(): void {
    const life = this.life;
    life.step(TICK, this.combat.policeWatching);
    for (const fx of life.fx) {
      if (fx.type === 'citizenDown') {
        this.hud.feed(fx.byCar ? 'Pedestrian hit · HEAT rises' : 'Civilian down · HEAT rises');
        this.renderer.combatView?.impact(fx.citizen.x, 1, fx.citizen.z, true);
      }
    }
    const wanted = Math.min(8, life.stars * 2);
    if (life.stars === 0) {
      if (this.combat.policeOnScene > 0) {
        this.combat.standDownPolice();
        this.hud.feed('Heat is off');
      }
      return;
    }
    this.policeTimer -= TICK;
    if (this.policeTimer > 0 || this.combat.policeOnScene >= wanted) return;
    this.policeTimer = 2.5;
    // Police arrive down the nearest road, from behind the camera's view where possible.
    const P = this.district.pitch;
    const b = this.district.bounds;
    const behind = this.renderer.yaw;
    let x = this.hero.x + Math.sin(behind) * 34;
    let z = this.hero.z + Math.cos(behind) * 34;
    x = Math.max(b.minX + 2, Math.min(b.maxX - 2, x));
    z = Math.max(b.minZ + 2, Math.min(b.maxZ - 2, z));
    // Snap onto the nearest road centre line.
    const rx = Math.round(x / P) * P;
    const rz = Math.round(z / P) * P;
    if (Math.abs(x - rx) < Math.abs(z - rz)) x = rx;
    else z = rz;
    this.combat.spawn('police', x, z, Math.atan2(this.hero.x - x, this.hero.z - z));
    if (this.combat.policeOnScene === 1) this.hud.banner('Police', `${life.stars} star${life.stars === 1 ? '' : 's'} of heat · lose them, or hold them off`);
  }

  private stepGuns(trigger: boolean): void {
    const r = this.renderer;
    const a = this.arsenal;
    const result = a.step(TICK, trigger, r.aiming, Math.min(1, this.hero.speed / 4.6), !this.hero.grounded);
    for (const ev of a.events) {
      if (ev === 'dry') this.audio.dryClick();
      if (ev === 'reloadStart') this.audio.reload('start', a.current);
      if (ev === 'reloadEnd') this.audio.reload('end', a.current);
    }
    if (!result) return;
    const cam = r.camera.position;
    // Third person traces from the camera but ignores anything between it and the hero.
    const minDistance = r.view === 'third' ? Math.hypot(cam.x - this.hero.x, cam.z - this.hero.z) + 0.4 : 0;
    // What else a bullet can meet before any fighter or wall: fuel, an alarm, a bystander.
    type Blocker = { kind: 'fuel'; e: Explosive } | { kind: 'alarm'; id: string } | { kind: 'citizen'; c: Citizen } | { kind: 'animal'; a: Animal; head: boolean };
    const blockers: (Blocker | null)[] = [];
    const block = (dx: number, dy: number, dz: number): number => {
      let best = Infinity;
      let what: Blocker | null = null;
      const fuel = this.chaos.trace(cam.x, cam.y, cam.z, dx, dy, dz, 400);
      if (fuel.explosive && fuel.t >= minDistance && fuel.t < best) {
        best = fuel.t;
        what = { kind: 'fuel', e: fuel.explosive };
      }
      const alarm = this.outposts.traceAlarm(cam.x, cam.y, cam.z, dx, dy, dz, 400);
      if (alarm.id && alarm.t >= minDistance && alarm.t < best) {
        best = alarm.t;
        what = { kind: 'alarm', id: alarm.id };
      }
      const who = this.life.trace(cam.x, cam.y, cam.z, dx, dy, dz);
      if (who.citizen && who.distance >= minDistance && who.distance < best) {
        best = who.distance;
        what = { kind: 'citizen', c: who.citizen };
      }
      const beast = this.wildlife.trace(cam.x, cam.y, cam.z, dx, dy, dz, 400);
      if (beast.animal && beast.t >= minDistance && beast.t < best) {
        best = beast.t;
        what = { kind: 'animal', a: beast.animal, head: beast.head };
      }
      blockers.push(what);
      return best;
    };
    const hits = this.combat.fire(a.current, result.shots, cam.x, cam.y, cam.z, r.yaw, r.pitch, minDistance, block);
    hits.forEach((h, n) => {
      const what = blockers[n];
      if (h.kind === 'world') {
        this.shootCar(h.x, h.y, h.z, WEAPONS[a.current].damage);
        return;
      }
      if (h.kind !== 'none' || !what) return;
      hits[n] = { ...h, kind: 'world' };
      if (what.kind === 'fuel') {
        this.chaos.damage(what.e, WEAPONS[a.current].damage);
        r.combatView?.impact(h.x, h.y, h.z, false);
      } else if (what.kind === 'alarm') {
        this.outposts.breakAlarm(what.id);
        r.combatView?.impact(h.x, h.y, h.z, false);
      } else if (what.kind === 'animal') {
        this.wildlife.hurt(what.a, WEAPONS[a.current].damage * (what.head ? 2 : 1), this.hero.x, this.hero.z, true);
        r.combatView?.impact(h.x, h.y, h.z, true);
        this.hud.hitMarker(what.a.state === 'dead');
      } else {
        this.life.hurt(what.c, false);
        r.combatView?.impact(h.x, h.y, h.z, true);
      }
    });
    this.life.gunshot(this.hero.x, this.hero.z);
    this.combat.noise(this.hero.x, this.hero.z, WEAPONS[a.current].loudness);
    this.wildlife.noise(this.hero.x, this.hero.z, WEAPONS[a.current].loudness * 1.4);
    r.punchPitch += result.kickPitch;
    r.punchYaw += result.kickYaw;
    r.sinceFired = 0;
    this.audio.gunshot(a.current, this.hero.x, this.hero.z, true);
    for (const h of hits) if (h.kind === 'world') this.audio.impact(h.x, h.z, false);
    const view = r.combatView;
    if (view) {
      view.muzzle(r.view === 'first', this.from);
      for (const h of hits.slice(0, 3)) {
        this.to.set(h.x, h.y, h.z);
        view.heroFired(result.kickPitch, this.from, this.to, r.view === 'first');
      }
    }
  }

  /** Progress toward recruiting the crew: waves cleared and outposts taken back. */
  private get progress(): number {
    return this.wavesCleared + (this.outposts?.liberatedCount ?? 0);
  }

  /** E: a silent takedown of the guard in reach, or else the ladder the hero stands at. */
  private action(): void {
    if (this.hero.mode !== 'foot') return;
    if (this.combat.takedownTarget(this.hero)) return this.takedown();
    const ladder = ladderAt(this.ladders, this.hero.x, this.hero.z, this.hero.y);
    if (ladder) this.hero.climb(ladder.x, ladder.z, ladder.roofX, ladder.roofY, ladder.roofZ, ladder.facing + Math.PI);
  }

  /** A silent takedown of the guard in reach, if there is one. */
  private takedown(): void {
    const e = this.combat.takedown(this.hero);
    if (!e) return;
    this.hero.facing = Math.atan2(e.motor.x - this.hero.x, e.motor.z - this.hero.z);
    this.renderer.takedown();
    this.audio.impact(e.motor.x, e.motor.z, true);
  }

  /** Cantor says something about `cue`, if he has something to say. */
  private cantor(cue: RadioCue, outpost?: string): void {
    const line = this.radio.cue(cue, { outpost, crew: this.crew.name.split(' ')[0] });
    if (line) this.onAir(line.text, line.seconds);
  }

  private onAir(text: string, seconds: number): void {
    this.radioUI.say(text, seconds);
    this.audio.radio(seconds);
  }

  /** The hero's moves: the glider opening and closing, the roof reached, and hard landings. */
  private onHeroFx(fx: HeroFx): void {
    if (fx === 'glide') {
      this.audio.glider(true);
      this.cantor('glider');
    } else if (fx === 'stow') this.audio.glider(false);
    else if (fx === 'climbed' && !this.climbedOnce) {
      this.climbedOnce = true;
      this.hud.banner('On the roof', 'Jump off, then press Space in the air to open the glider');
    } else if (fx === 'land' && this.hero.landSpeed > 13) {
      // A fall from a roof without the glider: about a storey is fine, a building is not.
      this.combat.hurtHero((this.hero.landSpeed - 13) * 7, this.hero.x, this.hero.z);
      this.renderer.punchPitch -= 0.08;
    }
  }

  /** A bullet that hit the world may have hit a car: cars shot enough catch fire, then blow. */
  private shootCar(x: number, y: number, z: number, damage: number): void {
    if (y > 1.8) return;
    for (const v of this.vehicles) {
      if (v === this.driving) continue;
      const b = coverBox(v, { minX: 0, maxX: 0, minZ: 0, maxZ: 0, height: 0 });
      if (x < b.minX - 0.15 || x > b.maxX + 0.15 || z < b.minZ - 0.15 || z > b.maxZ + 0.15) continue;
      this.damageCar(v, damage * 0.3);
      return;
    }
  }

  private damageCar(v: Vehicle, amount: number): void {
    if (this.blown.has(v) || v.health <= 0) return;
    v.health = Math.max(0, v.health - amount * v.damageScale);
    if (v.health <= 0) this.setCarAlight(v);
  }

  /** A wrecked car burns for a few seconds, then goes up. */
  private setCarAlight(v: Vehicle): void {
    if (this.blown.has(v) || this.carFuses.has(v)) return;
    this.carFuses.set(v, 3);
    this.chaos.ignite(v.x, v.z, 1.4, 3.2);
    this.hud.feed(v === this.driving ? 'The car is on fire · get out! F' : 'Car on fire');
  }

  /** The chaos, stepped with the fight: blasts land on everyone and everything in reach. */
  private stepChaos(): void {
    const chaos = this.chaos;
    chaos.step(TICK);
    for (const fx of chaos.fx) {
      if (fx.type === 'lit' && fx.explosive.kind === 'propane') this.audio.hiss(fx.explosive.x, fx.explosive.z, EXPLOSIVES.propane.fuse);
      else if (fx.type === 'blast') this.explode(fx.blast);
    }
    this.combat.scorch((x, z) => chaos.burning(x, z), FIRE_DPS, TICK);
    this.wildlife.scorch((x, z) => chaos.burning(x, z), FIRE_DPS, TICK);
    for (const v of this.vehicles) if (chaos.burning(v.x, v.z)) this.damageCar(v, 16 * TICK);
    for (const [v, left] of this.carFuses) {
      if (left - TICK > 0) {
        this.carFuses.set(v, left - TICK);
        continue;
      }
      this.carFuses.delete(v);
      this.blown.add(v);
      v.health = 0;
      chaos.blast(v.x, v.z, CAR_BLAST.radius, CAR_BLAST.power, 'car', CAR_BLAST.fire);
    }
    // Fuel that has gone up is no longer solid.
    for (const e of chaos.explosives) {
      const box = this.explosiveBoxes.get(e.id);
      if (!box || e.alive) continue;
      this.explosiveBoxes.delete(e.id);
      const i = this.district.colliders.indexOf(box);
      if (i >= 0) this.district.colliders.splice(i, 1);
    }
  }

  private explode(b: Blast): void {
    this.combat.blast(b.x, b.z, b.radius, b.power);
    this.life.blast(b.x, b.z, b.radius);
    this.outposts.blast(b.x, b.z, b.radius);
    this.wildlife.blast(b.x, b.z, b.radius, b.power);
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - b.x, v.z - b.z);
      if (d >= b.radius) continue;
      const k = 1 - d / b.radius;
      this.damageCar(v, b.power * k * 0.9);
      // Thrown aside.
      const push = 10 * k;
      v.vx += ((v.x - b.x) / Math.max(0.1, d)) * push;
      v.vz += ((v.z - b.z) / Math.max(0.1, d)) * push;
    }
    this.renderer.chaosView.blast(b);
    this.audio.explosion(b.x, b.z);
    if (this.hero.mode === 'glide') {
      const d = Math.hypot(this.hero.x - b.x, this.hero.z - b.z);
      if (d < b.radius * 2.5) this.hero.vy += 10 * (1 - d / (b.radius * 2.5));
    }
    this.blasts.push(this.clock);
    while (this.blasts.length && this.clock - this.blasts[0] > 2.5) this.blasts.shift();
    if (this.blasts.length >= 3) this.cantor('chain');
  }

  /** The wild country: its animals, the lake, and Cantor noticing the hero has left the city. */
  private stepWilds(): void {
    const w = this.wildlife;
    const h = this.hero;
    h.wading = h.mode === 'foot' && waterDepth(this.wilds, h.x, h.z) > 0.35;
    w.step(TICK, h, this.combat, this.combat.hp > 0 && !this.down);
    for (const fx of w.fx) {
      if (fx.type === 'bite') {
        this.audio.bite(fx.x, fx.z);
      } else if (fx.type === 'howl' && this.clock - this.lastHowl > 12) {
        this.lastHowl = this.clock;
        this.audio.howl(fx.animal.motor.x, fx.animal.motor.z);
      } else if (fx.type === 'killed' && Math.hypot(fx.animal.motor.x - h.x, fx.animal.motor.z - h.z) < 80) {
        this.hud.feed(`${fx.animal.kind[0].toUpperCase()}${fx.animal.kind.slice(1)} down · walk over it for the pelt`);
      } else if (fx.type === 'pelt') {
        this.cash += fx.cash;
        save(CASH_KEY, String(this.cash));
        this.jobUI.setCash(this.cash);
        this.hud.feed(`${fx.animal.kind[0].toUpperCase()}${fx.animal.kind.slice(1)} pelt · +$${fx.cash}`);
        this.audio.cue('pickup');
      }
    }
    const inWild = h.z > this.wilds.z0 + 2;
    this.hud.setPlace(inWild ? 'The Wilds' : 'Downtown');
    if (!this.saidWilds && h.z > this.wilds.z0 + 25) {
      this.saidWilds = true;
      this.cantor('wilds');
    }
  }

  /** The outposts, stepped with the fight. */
  private stepOutposts(): void {
    const o = this.outposts;
    o.step(TICK, this.combat);
    for (const ev of o.events) {
      const name = ev.outpost.name;
      switch (ev.type) {
        case 'spotted':
          this.hud.banner('Spotted', `${name} · they are going for the alarm · shoot it out`);
          this.audio.cue('heat');
          this.cantor('spotted', name);
          break;
        case 'alarm':
          this.hud.banner('Alarm', `${name} is calling for backup`);
          this.audio.alarm(ev.outpost.alarm.x, ev.outpost.alarm.z);
          this.cantor('alarm', name);
          break;
        case 'alarmDown':
          this.hud.feed('Alarm destroyed');
          this.audio.impact(ev.outpost.alarm.x, ev.outpost.alarm.z, false);
          this.cantor('alarmDown', name);
          break;
        case 'reinforcements':
          this.hud.feed(`${ev.count} Choir reinforcements incoming`);
          break;
        case 'liberated': {
          const before = unlocked(this.progress - 1).length;
          this.cash += ev.cash;
          save(CASH_KEY, String(this.cash));
          this.jobUI.setCash(this.cash);
          save(OUTPOSTS_KEY, JSON.stringify(o.liberatedIds));
          const bonuses = [ev.undetected ? 'Undetected' : '', ev.quiet ? 'No alarm' : ''].filter(Boolean).join(' · ');
          this.hud.banner('Outpost liberated', `${name} · +$${ev.cash.toLocaleString('en-US')}${bonuses ? ' · ' + bonuses : ''}`);
          this.audio.cue('complete');
          this.cantor('liberated', name);
          const joined = unlocked(this.progress).slice(before);
          if (joined.length) this.hud.feed(`${joined[0].name} joins the crew · press H at the Safehouse`);
          break;
        }
      }
    }
  }

  /** The outposts on the HUD: the count, a countdown or a ringing alarm nearby, and the takedown prompt. */
  private showOutposts(onFoot: boolean): void {
    const o = this.outposts;
    this.hud.setOutposts(o.liberatedCount, o.defs.length);
    let text: string | null = null;
    let ringing = false;
    let best = Infinity;
    for (const d of o.defs) {
      const dist = Math.hypot(d.x - this.hero.x, d.z - this.hero.z);
      if (dist < 70 && o.stateOf(d.id) === 'held' && !this.approached.has(d.id)) {
        this.approached.add(d.id);
        this.cantor('approach', d.name);
      }
      if (dist > 90 || dist > best) continue;
      const left = o.alarmCountdown(d.id);
      const state = o.stateOf(d.id);
      if (left !== null) {
        best = dist;
        text = `Alarm in ${Math.ceil(left)}`;
        ringing = false;
      } else if (state === 'alarm') {
        best = dist;
        text = 'Alarm · backup coming';
        ringing = true;
      }
    }
    this.hud.setAlarm(text, ringing);
    const h = this.hero;
    if (onFoot && h.mode === 'foot' && this.combat.takedownTarget(h)) this.hud.setAction('Takedown');
    else if (onFoot && h.mode === 'foot' && ladderAt(this.ladders, h.x, h.z, h.y)) this.hud.setAction('Climb');
    else if (onFoot && h.mode === 'foot' && !h.grounded && h.vy < 0 && h.height > GLIDE_MIN_HEIGHT + 1) this.hud.setAction('Open glider', 'Space');
    else if (onFoot && h.mode === 'glide') this.hud.setAction('Fold glider', 'Space');
    else this.hud.setAction(null);
  }

  private stepCombat(): void {
    const c = this.combat;
    c.step(TICK, this.hero, (weapon, rounds) => this.arsenal.addAmmo(weapon, rounds));
    const view = this.renderer.combatView;
    for (const fx of c.fx) {
      switch (fx.type) {
        case 'enemyShot':
          view?.enemyFired(fx.enemy, fx.tx, fx.ty, fx.tz);
          this.life.gunshot(fx.enemy.motor.x, fx.enemy.motor.z);
          this.audio.gunshot(
            fx.enemy.kind === 'swat' ? 'smg' : fx.enemy.kind === 'police' ? 'pistol' : 'rifle',
            fx.enemy.motor.x,
            fx.enemy.motor.z,
            false,
            fx.enemy.kind === 'police' ? 'police' : fx.enemy.kind === 'swat' ? 'smg' : 'rifle'
          );
          break;
        case 'enemyHurt':
          view?.impact(fx.x, fx.y, fx.z, true);
          this.hud.hitMarker(false);
          this.audio.impact(fx.x, fx.z, true);
          this.audio.cue('hit');
          break;
        case 'enemyKilled':
          if (fx.how === 'animal') {
            this.hud.feed('Mauled by wolves');
            this.cantor('wolves');
            break;
          }
          if (fx.how === 'takedown' && ++this.quietKills >= 2) {
            this.quietKills = 0;
            this.cantor('quiet');
          }
          this.hud.hitMarker(true);
          this.hud.feed(
            fx.how === 'takedown' ? 'Takedown' : fx.how === 'blast' ? 'Blown away' : fx.how === 'fire' ? 'Burned' : fx.headshot ? 'Headshot' : 'Enemy down',
            fx.headshot || fx.how === 'takedown'
          );
          this.audio.cue('kill');
          break;
        case 'impact':
          view?.impact(fx.x, fx.y, fx.z, false);
          break;
        case 'heroHurt': {
          if (this.driving) {
            // The car's body takes some of it.
            c.hp = Math.min(100, c.hp + fx.amount * 0.4);
            this.driving.health = Math.max(0, this.driving.health - fx.amount * 0.5);
          }
          // Where the shot came from, relative to the view: 0 is straight ahead.
          const world = Math.atan2(fx.fromX - this.hero.x, fx.fromZ - this.hero.z);
          const viewYaw = Math.atan2(-Math.sin(this.renderer.yaw), -Math.cos(this.renderer.yaw));
          this.hud.damageFrom(-(world - viewYaw));
          this.audio.impact(this.hero.x, this.hero.z, true);
          break;
        }
        case 'heroDown':
          this.cantor('heroDown');
          if (this.runner) {
            this.runner = null;
            this.renderer.jobView.setTarget(null);
            this.jobUI.setObjective(null);
          }
          this.down = true;
          this.downFor = 0;
          this.hud.showDown(true, `${c.kills} down · ${c.headshots} headshots · wave ${c.wave}`);
          this.letGo();
          this.audio.cue('fail');
          break;
        case 'policeDown':
          this.life.raiseHeat(1);
          this.hud.feed('Officer down · HEAT rises');
          break;
        case 'pickup':
          this.hud.feed(`+${fx.rounds} ${WEAPONS[fx.weapon].name} rounds`);
          this.audio.cue('pickup');
          break;
        case 'waveClear': {
          const before = unlocked(this.progress).length;
          this.wavesCleared = Math.max(this.wavesCleared, fx.wave);
          save(PROGRESS_KEY, String(this.wavesCleared));
          const joined = unlocked(this.progress).slice(before);
          if (joined.length) {
            const j = joined[0];
            this.hud.banner(`${j.name} joins the crew`, `"${j.alias}" · ${j.perk ? PERKS[j.perk].text : ''} · press H at the Safehouse`);
          } else this.hud.banner('Intersection clear', `Wave ${fx.wave} down · next crew in ${NEXT_WAVE_DELAY} s`);
          this.audio.cue('complete');
          // Waves roll on only in the turf war, after the chapter.
          if (!this.currentJob) this.nextWaveIn = NEXT_WAVE_DELAY;
          break;
        }
        case 'bossDown':
          this.cantor('bossDown');
          this.hud.banner('Cantor is down', 'Finish his choir');
          break;
      }
    }
  }
}
