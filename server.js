const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, credentials: true } });
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) throw new Error('JWT_SECRET ortam değişkeni tanımlanmalı.');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ortam değişkeni tanımlanmalı.');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false }
});

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

function accountId(name) {
  return Buffer.from(String(name).toLowerCase(), 'utf8').toString('hex');
}

function tokenFor(name, admin = false) {
  return jwt.sign({ name, admin }, JWT_SECRET, { expiresIn: '30d' });
}

function auth(req, res, next) {
  const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try {
    if (!raw) throw new Error('no token');
    req.user = jwt.verify(raw, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Oturum gerekli.' });
  }
}

function isAdmin(req) {
  const configuredName = process.env.ADMIN_USERNAME;
  const configuredHash = process.env.ADMIN_PASSWORD_HASH;
  return !!configuredName &&
    !!configuredHash &&
    req.user.admin === true &&
    req.user.name.toLowerCase() === configuredName.toLowerCase();
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, u } = req.body || {};

    if (
      typeof name !== 'string' ||
      name.trim().length < 3 ||
      name.length > 24 ||
      !u ||
      typeof u.h !== 'string'
    ) {
      return res.status(400).json({ error: 'Geçersiz hesap bilgisi.' });
    }

    if (
      process.env.ADMIN_USERNAME &&
      name.toLowerCase() === process.env.ADMIN_USERNAME.toLowerCase()
    ) {
      return res.status(403).json({
        error: 'Yönetici hesabı sunucu yöneticisi tarafından önceden oluşturulmalıdır.'
      });
    }

    const data = { name, u: { ...u, h: u.h } };

    await pool.query(
      'INSERT INTO accounts(id,name,data) VALUES($1,$2,$3)',
      [accountId(name), name, data]
    );

    res.json({ token: tokenFor(name), u: data.u });
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Bu kullanıcı adı alınmış.' });
    }
    console.error(e);
    res.status(500).json({ error: 'Hesap oluşturulamadı.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { name, h } = req.body || {};
    const q = await pool.query(
      'SELECT data FROM accounts WHERE id=$1',
      [accountId(name || '')]
    );

    if (!q.rowCount || !h || !q.rows[0].data.u || q.rows[0].data.u.h !== h) {
      return res.status(401).json({ error: 'Ad veya şifre hatalı.' });
    }

    const admin =
      !!process.env.ADMIN_USERNAME &&
      !!process.env.ADMIN_PASSWORD_HASH &&
      name.toLowerCase() === process.env.ADMIN_USERNAME.toLowerCase() &&
      h === process.env.ADMIN_PASSWORD_HASH;

    res.json({ token: tokenFor(name, admin), u: q.rows[0].data.u });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Giriş yapılamadı.' });
  }
});

app.get('/api/accounts', auth, async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Yönetici yetkisi gerekli.' });
  }

  try {
    const q = await pool.query('SELECT name,data FROM accounts ORDER BY name');
    res.json(q.rows.map(r => ({
      name: r.name,
      u: { ...(r.data.u || {}), h: undefined }
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Liste alınamadı.' });
  }
});

app.get('/api/accounts/:id', auth, async (req, res) => {
  try {
    const ownId = accountId(req.user.name);

    if (req.params.id !== ownId && !isAdmin(req)) {
      return res.status(403).json({ error: 'Yetki yok.' });
    }

    const q = await pool.query(
      'SELECT data FROM accounts WHERE id=$1',
      [req.params.id]
    );

    if (!q.rowCount) {
      return res.status(404).json({ error: 'Hesap yok.' });
    }

    res.json(q.rows[0].data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Hesap okunamadı.' });
  }
});

app.put('/api/accounts/:id', auth, async (req, res) => {
  try {
    const ownId = accountId(req.user.name);

    if (req.params.id !== ownId && !isAdmin(req)) {
      return res.status(403).json({ error: 'Yetki yok.' });
    }

    const old = await pool.query(
      'SELECT data FROM accounts WHERE id=$1',
      [req.params.id]
    );

    if (!old.rowCount) {
      return res.status(404).json({ error: 'Hesap yok.' });
    }

    const incoming = req.body || {};
    const data = {
      name: old.rows[0].data.name,
      u: {
        ...(old.rows[0].data.u || {}),
        ...(incoming.u || {})
      }
    };

    if (old.rows[0].data.u?.h && !data.u.h) {
      data.u.h = old.rows[0].data.u.h;
    }

    await pool.query(
      'UPDATE accounts SET data=$2, updated_at=NOW() WHERE id=$1',
      [req.params.id, data]
    );

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Hesap kaydedilemedi.' });
  }
});

app.delete('/api/accounts/:id', auth, async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Yönetici yetkisi gerekli.' });
  }

  try {
    await pool.query('DELETE FROM accounts WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Hesap silinemedi.' });
  }
});

// ÇOK OYUNCULU ODA SİSTEMİ
const rooms = new Map();

function snapshot(room) {
  const members = rooms.get(room) || new Map();

  return [...members.entries()].map(([peer, p]) => ({
    peer,
    kind: 'viewer',
    presence: p.presence || {}
  }));
}

function publish(room, left = []) {
  const members = rooms.get(room) || new Map();
  const peers = snapshot(room);

  for (const [id] of members) {
    io.to(id).emit('fsc:peers', {
      room,
      peers: peers.map(p => ({
        ...p,
        isMe: p.peer === id
      })),
      left
    });
  }
}

io.use((socket, next) => {
  const raw = socket.handshake.auth && socket.handshake.auth.token;

  if (!raw) return next(new Error('Oturum gerekli'));

  try {
    socket.user = jwt.verify(raw, JWT_SECRET);
    next();
  } catch {
    next(new Error('Oturum geçersiz'));
  }
});

io.on('connection', socket => {
  socket.data.rooms = new Set();

  socket.on('fsc:join', ({ room } = {}) => {
    if (
      typeof room !== 'string' ||
      !/^fsc-(lobby|[a-zA-Z0-9_-]{1,40})$/.test(room)
    ) return;

    let members = rooms.get(room);

    if (!members) {
      rooms.set(room, members = new Map());
    }

    members.set(socket.id, {
      name: socket.user.name,
      presence: members.get(socket.id)?.presence || {}
    });

    socket.join(room);
    socket.data.rooms.add(room);
    publish(room);
  });

  // Oyuncu konum ve durum bilgilerini al
  socket.on('fsc:presence', ({ room, patch } = {}) => {
    if (
      typeof room !== 'string' ||
      !socket.data.rooms.has(room) ||
      !rooms.has(room)
    ) return;

    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;

    const members = rooms.get(room);
    const item = members.get(socket.id);

    if (!item) return;

    item.presence = { ...item.presence, ...patch };

    socket.to(room).emit('fsc:presence', {
      room,
      peer: socket.id,
      patch
    });

    publish(room);
  });

  socket.on('fsc:leave', ({ room } = {}) => {
    if (typeof room !== 'string' || !socket.data.rooms.has(room)) return;

    const members = rooms.get(room);

    if (members) {
      members.delete(socket.id);
      if (!members.size) rooms.delete(room);
    }

    socket.leave(room);
    socket.data.rooms.delete(room);

    publish(room, [{ peer: socket.id }]);
  });

  socket.on('disconnect', () => {
    for (const room of socket.data.rooms) {
      const members = rooms.get(room);

      if (members) {
        members.delete(socket.id);
        if (!members.size) rooms.delete(room);
      }

      publish(room, [{ peer: socket.id }]);
    }
  });
});

initDb()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`FINAL STAND: COMBAT sunucusu ${PORT} portunda çalışıyor.`);
    });
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
