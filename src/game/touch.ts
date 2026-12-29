/** Fingers on the glass: the left thumb steers wherever it lands, the right one has the buttons. Pedalling goes by itself. */
import { clamp } from '../core/math.ts'; import type { Orders } from './bike.ts';
const R = 54;   // points from the middle of the stick to full lock
const BUTTONS: [string, string][] = [['jump', '점프'], ['turbo', '터보'], ['brake', '브레이크'], ['hit', '타격'], ['kick', '발차기']];
export class Touch {
  el = document.createElement('div'); private knob: HTMLElement; private base: HTMLElement; private B = new Map<string, HTMLElement>(); private stick?: { id: number; x: number; y: number; dx: number; dy: number }; private held = new Map<number, string>(); private all = new Set<number>(); private shown = false;
  constructor(root: HTMLElement, private quiet: () => void) {
    const E = this.el; E.className = 'pads hid'; E.innerHTML = `<div class="stick"><i></i></div>${BUTTONS.map(([k, t]) => `<div class="pad ${k}" data-b="${k}">${t}</div>`).join('')}<button class="halt" aria-label="일시정지"><i></i><i></i></button>`; root.append(E); this.base = E.querySelector('.stick')!; this.knob = this.base.firstElementChild as HTMLElement; for (const b of E.querySelectorAll<HTMLElement>('[data-b]')) this.B.set(b.dataset.b!, b);
    const halt = E.querySelector('.halt')!; halt.addEventListener('pointerdown', e => e.stopPropagation()); halt.addEventListener('click', () => this.quiet());
    E.addEventListener('pointerdown', e => { e.preventDefault(); try { E.setPointerCapture(e.pointerId); } catch { } this.all.add(e.pointerId); const b = this.near(e); if (b) this.held.set(e.pointerId, b); else if (e.clientX < innerWidth * .5 && !this.stick) this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; this.paint(); });
    E.addEventListener('pointermove', e => { const s = this.stick; if (s?.id === e.pointerId) { /* the middle follows a thumb that has gone too far, so that the way back is never long */ const go = (at: number, to: number) => { const d = to - at; return Math.abs(d) > R ? to - Math.sign(d) * R : at; }; s.x = go(s.x, e.clientX); s.y = go(s.y, e.clientY); s.dx = (e.clientX - s.x) / R; s.dy = (e.clientY - s.y) / R; this.paint(); } else if (this.all.has(e.pointerId)) { const b = this.near(e), was = this.held.get(e.pointerId); if (b === was) return; if (b) this.held.set(e.pointerId, b); else this.held.delete(e.pointerId); this.paint(); } });
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) E.addEventListener(k, e => { this.all.delete(e.pointerId); this.held.delete(e.pointerId); if (this.stick?.id === e.pointerId) this.stick = undefined; this.paint(); });
    for (const k of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(k, e => e.preventDefault()); E.addEventListener('touchstart', e => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); }, { passive: false });
  }
  /** The button under a finger or right beside it. */
  private near(e: PointerEvent) { let best: string | undefined, q = 1.3; for (const [k, b] of this.B) { const r = b.getBoundingClientRect(), d = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) / (r.width / 2); if (d < q) { q = d; best = k; } } return best; }
  private paint() { const s = this.stick; this.base.classList.toggle('on', !!s); if (s) { this.base.style.translate = `${s.x}px ${s.y}px`; this.knob.style.translate = `${s.dx * R}px ${s.dy * R}px`; } const H = new Set(this.held.values()); for (const [k, b] of this.B) b.classList.toggle('on', H.has(k)); }
  show(on: boolean) { if (on === this.shown) return; this.shown = on; this.el.classList.toggle('hid', !on); if (!on) { this.stick = undefined; this.held.clear(); this.all.clear(); this.paint(); } }
  /** `grid`: before the start one pedals by touching the glass. `side`: where the nearest rival is. */
  read(o: Orders, grid: boolean, side: number) {
    const H = new Set(this.held.values()), s = this.stick, x = s ? clamp(s.dx, -1, 1) : 0, y = s ? -s.dy : 0; o.steer = Math.abs(x) < .07 ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - .07) / .93, 1.25); o.lean = Math.abs(y) < .45 ? 0 : clamp(y * 1.2, -1, 1); o.brake = H.has('brake') ? 1 : 0; o.pedal = grid ? +(this.all.size > 0) : o.brake ? 0 : 1; o.turbo = H.has('turbo'); o.hop = H.has('jump'); o.kick = H.has('kick'); o.blow = H.has('hit') || o.kick ? side : 0;
  }
}
