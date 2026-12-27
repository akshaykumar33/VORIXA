/**
 * On-screen controls for phones and tablets.
 *
 * Every mode already listens for keys on `window`, so the pad presses those same keys instead of
 * adding a second input path to each game. It only exists where the main pointer is a finger.
 */

export interface PadButton {
  /** Shown on the button and read out by screen readers. */
  label: string;
  /** `KeyboardEvent.code` held while the button is down. */
  code?: string;
  /** For the few actions that are not keys. */
  press?: () => void;
  primary?: boolean;
}

export interface PadLayout {
  /** `stick` steers W A S D freely, `sides` is a left and a right button. */
  move: 'stick' | 'sides';
  buttons: PadButton[];
  /** Small buttons along the top: pause and the like. */
  top?: PadButton[];
  /** Drags on the free part of the screen, in pixels. */
  onLook?: (dx: number, dy: number) => void;
  /** Whether a game is on; the pad gets out of the way of menus. */
  visible: () => boolean;
}

const CSS = /* css */ `
#touch-pad { position: absolute; inset: 0; pointer-events: none; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  font: 700 14px/1.1 'Space Grotesk Variable', system-ui, sans-serif; color: #1f2547; }
#touch-pad[hidden] { display: none; }
#touch-pad .look { position: absolute; inset: 0; pointer-events: auto; touch-action: none; }
#touch-pad button, #touch-pad .stick { pointer-events: auto; touch-action: none; border: 0; color: inherit; background: rgba(240,243,252,0.86);
  box-shadow: 0 10px 18px -8px rgba(20,26,60,0.55), inset 0 -5px 9px rgba(48,58,110,0.18), inset 0 4px 6px rgba(255,255,255,0.95); }
#touch-pad button { font: inherit; min-width: 60px; height: 60px; padding: 0 8px; border-radius: 22px; transition: transform 0.08s ease-out; }
#touch-pad button.down { transform: scale(0.92); }
#touch-pad button.primary { background: #c23a18; color: #fff; box-shadow: 0 10px 18px -8px rgba(120,30,8,0.75), inset 0 -5px 9px rgba(84,18,6,0.4), inset 0 4px 6px rgba(255,255,255,0.32); }
#touch-pad .move { position: absolute; left: max(14px, env(safe-area-inset-left)); bottom: max(18px, env(safe-area-inset-bottom)); display: flex; gap: 10px; }
#touch-pad .move button { width: 72px; height: 72px; font-size: 26px; }
#touch-pad .stick { position: relative; width: 128px; height: 128px; border-radius: 50%; }
#touch-pad .stick i { position: absolute; left: 36px; top: 36px; width: 56px; height: 56px; border-radius: 50%; background: #c23a18; pointer-events: none;
  box-shadow: 0 8px 14px -6px rgba(120,30,8,0.7), inset 0 -5px 9px rgba(84,18,6,0.4), inset 0 4px 6px rgba(255,255,255,0.32); }
#touch-pad .acts { position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom));
  display: flex; flex-wrap: wrap-reverse; justify-content: flex-end; gap: 10px; width: 206px; }
#touch-pad .top { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); display: flex; gap: 8px; }
#touch-pad .top button { height: 44px; border-radius: 16px; }
@media (prefers-reduced-motion: reduce) { #touch-pad button { transition: none; } }
`;

export const isTouch = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const DEAD_ZONE = 14;
const REACH = 40;

/** Which movement keys a stick pushed to (dx, dy) holds down. Exported for the tests. */
export function stickKeys(dx: number, dy: number): string[] {
  const size = Math.hypot(dx, dy);
  if (size < DEAD_ZONE) return [];
  // Eight directions: a key joins in once the push leans at least 22.5 degrees its way.
  const lean = Math.sin(Math.PI / 8);
  const keys: string[] = [];
  if (dy / size < -lean) keys.push('KeyW');
  if (dy / size > lean) keys.push('KeyS');
  if (dx / size < -lean) keys.push('KeyA');
  if (dx / size > lean) keys.push('KeyD');
  return keys;
}

export function installTouchPad(container: HTMLElement, layout: PadLayout): void {
  if (!isTouch()) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const held = new Set<string>();
  const send = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  const down = (code: string) => {
    if (held.has(code)) return;
    held.add(code);
    send('keydown', code);
  };
  const up = (code: string) => {
    if (held.delete(code)) send('keyup', code);
  };

  const root = document.createElement('div');
  root.id = 'touch-pad';
  root.hidden = true;

  const makeButton = (def: PadButton, face = def.label): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = face;
    b.setAttribute('aria-label', def.label);
    if (def.primary) b.classList.add('primary');
    const release = () => {
      b.classList.remove('down');
      if (def.code) up(def.code);
    };
    b.addEventListener('pointerdown', (e) => {
      // Also stops the browser's imitation mouse click, which the games would read as a shot.
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      if (def.code) down(def.code);
      def.press?.();
    });
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    return b;
  };

  if (layout.onLook) {
    const look = document.createElement('div');
    look.className = 'look';
    let last: { id: number; x: number; y: number } | null = null;
    look.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      look.setPointerCapture(e.pointerId);
      last = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    look.addEventListener('pointermove', (e) => {
      if (!last || last.id !== e.pointerId) return;
      layout.onLook!(e.clientX - last.x, e.clientY - last.y);
      last = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    const stop = () => (last = null);
    look.addEventListener('pointerup', stop);
    look.addEventListener('pointercancel', stop);
    root.appendChild(look);
  }

  const move = document.createElement('div');
  move.className = 'move';
  let resetStick = () => {};
  if (layout.move === 'sides') {
    move.append(makeButton({ label: 'Left', code: 'KeyA' }, '◀'), makeButton({ label: 'Right', code: 'KeyD' }, '▶'));
  } else {
    const stick = document.createElement('div');
    stick.className = 'stick';
    stick.setAttribute('role', 'img');
    stick.setAttribute('aria-label', 'Movement stick');
    const knob = document.createElement('i');
    stick.appendChild(knob);
    const steer = (e: PointerEvent) => {
      const box = stick.getBoundingClientRect();
      const dx = e.clientX - box.left - box.width / 2;
      const dy = e.clientY - box.top - box.height / 2;
      const pull = Math.min(1, REACH / Math.max(Math.hypot(dx, dy), 1));
      knob.style.transform = `translate(${dx * pull}px, ${dy * pull}px)`;
      const want = stickKeys(dx, dy);
      for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) (want.includes(code) ? down : up)(code);
    };
    resetStick = () => {
      knob.style.transform = '';
      for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) up(code);
    };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      stick.setPointerCapture(e.pointerId);
      steer(e);
    });
    stick.addEventListener('pointermove', (e) => {
      if (stick.hasPointerCapture(e.pointerId)) steer(e);
    });
    stick.addEventListener('pointerup', resetStick);
    stick.addEventListener('pointercancel', resetStick);
    move.appendChild(stick);
  }
  root.appendChild(move);

  const acts = document.createElement('div');
  acts.className = 'acts';
  acts.append(...layout.buttons.map((b) => makeButton(b)));
  root.appendChild(acts);
  if (layout.top) {
    const top = document.createElement('div');
    top.className = 'top';
    top.append(...layout.top.map((b) => makeButton(b)));
    root.appendChild(top);
  }
  container.appendChild(root);

  window.setInterval(() => {
    const show = layout.visible();
    if (root.hidden === !show) return;
    root.hidden = !show;
    if (show) return;
    // A menu opened under a held finger: nothing may stay pressed behind it.
    resetStick();
    for (const code of [...held]) up(code);
    root.querySelectorAll('.down').forEach((b) => b.classList.remove('down'));
  }, 120);
}
