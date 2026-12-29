/** The line to a room: opens it, keeps it open, knows the clock of the room, and sends what this computer rides. Works without a page too. */
import type { Race, Wire } from '../game/race.ts'; import type { Card, FromLobby, Play, Result, RoomState, ToPlayer, ToRoom } from './words.ts';
export type Load = Extract<ToPlayer, { k: 'load' }>;
export const WHY: Record<string, string> = { none: '이 코드의 방이 없습니다.', full: '방이 가득 찼습니다.', started: '이미 레이스가 시작되었습니다. 끝난 뒤에 다시 시도하세요.', twice: '다른 창에서 이 방에 참가했습니다.', busy: '지금 열린 방이 너무 많습니다. 잠시 뒤 다시 시도하세요.', lost: '방과의 연결이 끊겼습니다.' };
const EVERY = 50;
export class Room {
  state?: RoomState; load?: Load; /** Moment of the start by the clock of the room (ms). */ go = 0; race?: Race; closed = false; /** Milliseconds there and back. */ ping = 0;
  on = { state: () => { }, load: (_: Load) => { }, go: () => { }, end: (_: Result[], __: number) => { }, out: (_: string) => { } };
  private ws?: WebSocket; private base: string; private query: string; private id: string; private tries = 0; private skew = 0; private best: { rtt: number; d: number }[] = []; private timers: any[] = []; private wait: Play[] = []; private sent = 0; private away = false; private from = 0;
  constructor(base: string, id: string, name: string, how: { code: string } | { open: boolean; course: number; level: number }) { this.base = base; this.id = id; this.query = `id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`; this.open('code' in how ? `/api/room/${how.code}?${this.query}` : `/api/new?${this.query}&open=${+how.open}&course=${how.course}&level=${how.level}`); this.timers.push(setInterval(() => this.raw('p'), 15000), setInterval(() => this.beat(), 2000)); }
  private open(path: string) {
    const ws = this.ws = new WebSocket(this.base + path); let told = false; ws.onopen = () => { this.from = Date.now(); this.best = []; this.beat(); setTimeout(() => this.beat(), 250); setTimeout(() => this.beat(), 600); };
    ws.onmessage = e => { if (ws !== this.ws || e.data === 'o') return; let m: ToPlayer; try { m = JSON.parse(e.data as string); } catch { return; } if (m.k === 'no') { told = true; this.leave(m.why); return; } this.hear(m); };
    ws.onclose = () => { if (told || this.closed || ws !== this.ws) return; const code = this.state?.code; if (!code || this.tries > 7) return this.leave('lost'); if (Date.now() - this.from > 8000) this.tries = 0; setTimeout(() => { if (!this.closed && ws === this.ws) this.open(`/api/room/${code}?${this.query}`); }, Math.min(5000, 300 * 1.8 ** this.tries++)); };
  }
  get up() { return this.ws?.readyState === 1; }
  private raw(s: string) { if (this.ws?.readyState === 1) this.ws.send(s); } send(m: ToRoom) { this.raw(JSON.stringify(m)); }
  private beat() { this.send({ k: 'ping', c: Date.now() }); }
  /** What the clock of the room shows. */ get time() { return Date.now() + this.skew; }
  /** Seconds since the riders came to the gate; negative while waiting. */ get since() { return this.go ? (this.time - this.go) / 1000 : -1; }
  private hear(m: Exclude<ToPlayer, { k: 'no' }>) {
    switch (m.k) {
      case 'pong': { const now = Date.now(), rtt = now - m.c; this.ping = this.ping ? this.ping * .7 + rtt * .3 : rtt; this.best.push({ rtt, d: m.now + rtt / 2 - now }); if (this.best.length > 12) this.best.shift(); const q = this.best.reduce((a, b) => b.rtt < a.rtt ? b : a).d; /* small steps, so that nobody sees time jump */ this.skew = Math.abs(q - this.skew) > 250 || this.best.length < 4 && this.since < 0 ? q : this.skew + Math.max(-8, Math.min(8, q - this.skew)); return; }
      case 'room': { this.state = m; if (this.race && m.phase === 'race') { this.race.seats(); /* taken for absent, but here */ if (!this.away && m.players.some(p => p.slot === m.you && p.away)) this.send({ k: 'away', on: false }); } if (this.race && m.phase === 'wait' && this.go) { /* the room lost the race */ setTimeout(() => { if (this.go && this.state?.phase === 'wait') { this.drop(); this.on.out('lost race'); } }, 1500); } this.on.state(); return; }
      case 'load': if (this.load?.seed === m.seed) { if (this.race) this.ready(this.race, m.course); return; } this.drop(); this.load = m; this.on.load(m); return;
      case 'go': if (this.go === m.at) return; this.go = m.at; this.on.go(); return;
      case 'end': { const r = this.race; this.drop(); r?.settle(); this.on.end(m.list, m.at); return; }
      default: if (this.race) this.race.hear(m); else if (m.k !== 's') this.wait.push(m);
    }
  }
  /** Who rides what: people on their own, the rest on the computer of the host. */
  private rides(i: number) { const s = this.state!, p = s.players.find(q => q.slot === i); return p && !p.away ? i : s.host; }
  /** What the race asks and says. */
  wire(): Wire { const me = this.state!.you; return { me, grid: this.load!.grid, own: i => this.state!.phase !== 'race' ? i === me : this.rides(i) === me, person: i => this.state!.phase !== 'race' ? this.load!.people.includes(i) : this.load!.people.includes(i) && this.rides(i) === i && !!this.state!.players.find(q => q.slot === i && !q.away), send: m => this.send(m) }; }
  /** The race stands ready here. */
  ready(r: Race, course: number) { this.race = r; for (const m of this.wait) r.hear(m); this.wait.length = 0; this.send({ k: 'here', course }); this.send({ k: 'away', on: this.away }); }
  /** Every picture: go on to where the clock of the room is, tell the others now and then. */
  run() { const r = this.race; if (!r || !this.go) return; r.catchUp(this.since); if (r.phase === 'grid') return; const now = Date.now(); if (now - this.sent < EVERY - 6) return; this.sent = now; const b = r.bikes.filter(q => !q.puppet).map(q => q.tell()); if (b.length) this.send({ k: 's', t: +r.now.toFixed(3), b }); }
  hide(on: boolean) { this.away = on; if (this.load) this.send({ k: 'away', on }); }
  private drop() { this.race = undefined; this.load = undefined; this.go = 0; this.wait.length = 0; }
  leave(why = '') { if (this.closed) return; this.closed = true; for (const t of this.timers) clearInterval(t); if (!why) this.send({ k: 'bye' }); const w = this.ws; this.ws = undefined; setTimeout(() => w?.close(), 60); this.drop(); if (why) this.on.out(why); }
}
/** The list of open rooms, kept up to date. */
export class Hall {
  list: Card[] = []; online = 0; up = false; on = () => { }; private ws?: WebSocket; private closed = false; private t: any; private base: string; constructor(base: string) { this.base = base; this.open(); this.t = setInterval(() => { if (this.ws?.readyState === 1) this.ws.send('p'); }, 20000); }
  private open() { const w = this.ws = new WebSocket(this.base + '/api/lobby'); w.onmessage = e => { if (e.data === 'o') return; try { const m = JSON.parse(e.data as string) as FromLobby; if (m.k !== 'rooms') return; this.list = m.list; this.online = m.online; this.up = true; this.on(); } catch { } }; w.onclose = () => { if (this.closed) return; this.up = false; this.on(); setTimeout(() => { if (!this.closed) this.open(); }, 2500); }; }
  close() { this.closed = true; clearInterval(this.t); this.ws?.close(); }
}
