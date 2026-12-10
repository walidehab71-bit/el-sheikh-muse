const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(express.json({ limit: '256kb' }));

const ADMIN_CODE = process.env.ADMIN_CODE || '';
const DATABASE_URL = process.env.DATABASE_URL || '';
let pool = null;

function normPhone(p) { return String(p || '').replace(/[^\d+]/g, ''); }
function num(v) { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0; }

async function initDb() {
  if (!DATABASE_URL) return;
  const { Pool } = require('pg');
  pool = new Pool({ connectionString: DATABASE_URL, ssl: DATABASE_URL.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined });
  await pool.query(`CREATE TABLE IF NOT EXISTS el_sheikh_orders (
    id serial PRIMARY KEY,
    order_no integer NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    items jsonb NOT NULL,
    total integer NOT NULL,
    mode text,
    address text,
    notes text,
    client_num integer,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS el_sheikh_order_no_seq START 1001`);
}

function checkCode(code) {
  if (!ADMIN_CODE) return false;
  return String(code || '') === ADMIN_CODE;
}

app.post('/api/order', async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 120);
    const phone = normPhone(b.phone).slice(0, 20);
    const items = Array.isArray(b.items) ? b.items.slice(0, 50).map(it => ({ name: String(it.name || '').slice(0, 120), qty: num(it.qty), price: num(it.price) })) : [];
    const total = num(b.total);
    if (!name || phone.replace(/\D/g, '').length < 8 || !items.length || total <= 0) {
      return res.status(400).json({ error: 'invalid order' });
    }
    if (!pool) return res.status(503).json({ error: 'no database configured' });
    const seq = await pool.query(`SELECT nextval('el_sheikh_order_no_seq') AS n`);
    const orderNo = Number(seq.rows[0].n);
    await pool.query(
      `INSERT INTO el_sheikh_orders (order_no, name, phone, items, total, mode, address, notes, client_num)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [orderNo, name, phone, JSON.stringify(items), total,
       String(b.mode || '').slice(0, 20), String(b.address || '').slice(0, 300), String(b.notes || '').slice(0, 500), num(b.num)]
    );
    res.json({ ok: true, order_no: orderNo });
  } catch (e) {
    console.error('order failed', e.message);
    res.status(500).json({ error: 'order failed' });
  }
});

app.post('/api/admin/login', (req, res) => {
  if (checkCode((req.body || {}).code)) return res.json({ ok: true });
  res.status(401).json({ error: 'wrong code' });
});

app.get('/api/orders', async (req, res) => {
  if (!checkCode(req.query.code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    const r = await pool.query(
      `SELECT order_no, name, phone, items, total, mode, address, notes, created_at
       FROM el_sheikh_orders ORDER BY id DESC LIMIT 500`);
    res.json({ orders: r.rows });
  } catch (e) {
    console.error('list failed', e.message);
    res.status(500).json({ error: 'list failed' });
  }
});

app.post('/api/orders/clear', async (req, res) => {
  if (!checkCode((req.body || {}).code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    const r = await pool.query('DELETE FROM el_sheikh_orders');
    res.json({ ok: true, deleted: r.rowCount });
  } catch (e) {
    console.error('clear failed', e.message);
    res.status(500).json({ error: 'clear failed' });
  }
});

app.get('/admin', (req, res) => {
  let html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const boot = '<script>window.addEventListener("load",function(){try{openAdmin();}catch(e){}setTimeout(function(){var o=document.getElementById("adminOverlay");if(!o||!o.classList.contains("open")){location.hash="#/sheikh-control-763e";}},400);});</script></body>';
  html = html.replace('</body>', boot);
  res.type('html').send(html);
});

app.get('/healthz', (req, res) => res.json({ ok: true, db: !!pool }));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const port = process.env.PORT || 3000;
initDb()
  .catch(e => console.error('db init failed', e.message))
  .finally(() => app.listen(port, () => console.log('listening on ' + port)));
