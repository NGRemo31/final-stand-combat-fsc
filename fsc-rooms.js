'use strict';
// FINAL STAND: COMBAT - oda / presence mantigi (Socket.IO).
// Olaylar: istemci->sunucu: fsc:join {room}, fsc:presence {room,patch}, fsc:leave {room}
//          sunucu->istemci: fsc:peers {room,peers:[{peer,presence}],left:[{peer}]}  (uyelik degisince tam liste)
//                           fsc:presence {room,peer,patch}                          (konum/ates/hasar farki)
const NAME = /^[A-Za-z0-9:_-]{1,40}$/;
function clean(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const o = {}; let n = 0;
  for (const k of Object.keys(p)) {
    if (++n > 24) break;
    if (k.length > 16 || k === '__proto__' || k === 'constructor') continue;
    o[k] = p[k];
  }
  try { if (JSON.stringify(o).length > 1500) return null; } catch (e) { return null; }
  return o;
}
module.exports = function attach(io, opt) {
  opt = opt || {};
  const maxRoom = opt.maxRoom || 24, maxLobby = opt.maxLobby || 300, rooms = new Map();
  const snap = r => [...rooms.get(r).entries()].map(([id, m]) => ({ peer: id, presence: m.pres }));
  function all(r, ev, payload, skip, vol) {
    const g = rooms.get(r); if (!g) return;
    for (const [id, m] of g) if (id !== skip) (vol && m.s.volatile ? m.s.volatile : m.s).emit(ev, payload);
  }
  function leave(s, r) {
    const g = rooms.get(r); if (!g || !g.has(s.id)) return;
    g.delete(s.id); s._r.delete(r);
    if (!g.size) rooms.delete(r); else all(r, 'fsc:peers', { room: r, peers: snap(r), left: [{ peer: s.id }] });
  }
  io.on('connection', s => {
    s._r = new Set(); let tok = 80, last = Date.now();
    const ok = () => { const n = Date.now(); tok = Math.min(80, tok + (n - last) * 0.08); last = n; return --tok > 0; };
    s.on('fsc:join', (d, ack) => {
      const r = d && d.room, cb = typeof ack === 'function' ? ack : () => {};
      if (typeof r !== 'string' || !NAME.test(r)) return cb({ ok: false, err: 'bad-room' });
      let g = rooms.get(r);
      if (!g) { g = new Map(); rooms.set(r, g); }
      if (!g.has(s.id)) {
        if (g.size >= (r === 'lobby' ? maxLobby : maxRoom)) return cb({ ok: false, err: 'full' });
        g.set(s.id, { s, pres: {} }); s._r.add(r);
      }
      all(r, 'fsc:peers', { room: r, peers: snap(r), left: [] });
      cb({ ok: true, id: s.id });
    });
    s.on('fsc:presence', d => {
      if (!ok() || !d) return;
      const g = rooms.get(d.room), m = g && g.get(s.id); if (!m) return;
      const p = clean(d.patch); if (!p) return;
      const add = Object.keys(p).filter(k => !(k in m.pres)).length;
      if (Object.keys(m.pres).length + add > 40) return;
      Object.assign(m.pres, p);
      all(d.room, 'fsc:presence', { room: d.room, peer: s.id, patch: p }, s.id, true);
    });
    s.on('fsc:leave', d => { if (d && typeof d.room === 'string') leave(s, d.room); });
    s.on('disconnect', () => { for (const r of [...s._r]) leave(s, r); });
  });
  return { rooms };
};
