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
  await pool.query(`CREATE TABLE IF NOT EXISTS el_sheikh_orders_backup (
    id serial PRIMARY KEY,
    taken_at timestamptz NOT NULL DEFAULT now(),
    order_count integer NOT NULL,
    payload jsonb NOT NULL
  )`);
  try {
    const lastB = await pool.query('SELECT taken_at FROM el_sheikh_orders_backup ORDER BY id DESC LIMIT 1');
    const lastMs = lastB.rows[0] ? new Date(lastB.rows[0].taken_at).getTime() : 0;
    if (Date.now() - lastMs > 20 * 3600 * 1000) {
      const all = await pool.query('SELECT * FROM el_sheikh_orders ORDER BY id');
      if (all.rows.length) {
        await pool.query('INSERT INTO el_sheikh_orders_backup (order_count, payload) VALUES ($1, $2)', [all.rows.length, JSON.stringify(all.rows)]);
      }
    }
  } catch (e) { console.error('backup failed', e.message); }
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

app.get('/healthz', (req, res) => res.json({ ok: true, db: !!pool }));

const PREMIUM_CSS = `
/* ================= EL SHEIKH premium layer ================= */
:root{
  --gold:#f0b429;
  --gold-2:#ffd777;
  --edge:rgba(255,255,255,.085);
  --surface:linear-gradient(180deg, rgba(255,255,255,.055), rgba(255,255,255,.012));
  --shadow:0 30px 70px -30px rgba(0,0,0,.95);
}
body{
  background:
    radial-gradient(1200px 720px at 76% -10%, rgba(240,180,41,.10), transparent 62%),
    radial-gradient(900px 620px at 4% 22%, rgba(238,58,20,.075), transparent 60%),
    radial-gradient(700px 500px at 50% 110%, rgba(240,180,41,.05), transparent 65%),
    #050403;
  background-attachment:fixed;
  -webkit-font-smoothing:antialiased;
  text-rendering:optimizeLegibility;
}
::selection{ background:rgba(240,180,41,.3); color:#fff; }
:focus-visible{ outline:2px solid var(--gold); outline-offset:3px; }
.topbar{
  background:linear-gradient(180deg, rgba(9,8,6,.94), rgba(9,8,6,.74));
  -webkit-backdrop-filter:saturate(150%) blur(16px);
  backdrop-filter:saturate(150%) blur(16px);
  border-bottom:1px solid rgba(240,180,41,.15);
  box-shadow:0 14px 40px -26px #000;
}
.brand{ letter-spacing:-.012em; }
.brand em{ background:linear-gradient(180deg,var(--gold-2),#dd9a08); -webkit-background-clip:text; background-clip:text; color:transparent; }
.brand img{ box-shadow:0 0 0 1px rgba(240,180,41,.4), 0 12px 30px -14px rgba(240,180,41,.55); }
.topnav a{ position:relative; transition:color .22s ease; letter-spacing:.01em; }
.topnav a::after{ content:""; position:absolute; left:13px; right:13px; bottom:8px; height:1px; background:linear-gradient(90deg,transparent,rgba(240,180,41,.9),transparent); transform:scaleX(0); transform-origin:center; transition:transform .26s ease; }
.topnav a:hover::after{ transform:scaleX(1); }
.orderbtn{ background:linear-gradient(180deg,#ff5c34,#d42b06); box-shadow:0 14px 32px -16px rgba(238,58,20,.95), inset 0 1px 0 rgba(255,255,255,.24); transition:transform .18s ease, box-shadow .18s ease; }
.orderbtn:hover{ transform:translateY(-1px); box-shadow:0 18px 38px -16px rgba(238,58,20,1), inset 0 1px 0 rgba(255,255,255,.3); }
.orderbtn:active{ transform:translateY(0) scale(.985); }
.open-dot .dot{ box-shadow:0 0 0 4px rgba(61,220,116,.14); }
.bignum{ background:linear-gradient(180deg,var(--gold-2) 6%,#e39d09 82%); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 18px 34px rgba(240,180,41,.16)); }
.info .brandline{ letter-spacing:.3em; }
.info .brandline i{ color:var(--gold); }
.info h1{ letter-spacing:-.022em; }
.info .desc{ color:#a8a094; }
.price{ background:linear-gradient(180deg,#ffe6a3,#eba80c); -webkit-background-clip:text; background-clip:text; color:transparent; letter-spacing:-.01em; }
.addbtn{ background:linear-gradient(180deg, rgba(240,180,41,.16), rgba(240,180,41,.05)); border:1px solid rgba(240,180,41,.45); box-shadow:inset 0 1px 0 rgba(255,255,255,.12), 0 12px 30px -18px rgba(240,180,41,.7); transition:transform .18s ease, background .18s ease, border-color .18s ease; }
.addbtn:hover{ background:linear-gradient(180deg, rgba(240,180,41,.28), rgba(240,180,41,.12)); border-color:rgba(240,180,41,.8); transform:translateY(-1px); }
.cal .val{ stroke:var(--gold); filter:drop-shadow(0 0 6px rgba(240,180,41,.5)); }
.menulist{ border-top:1px solid rgba(240,180,41,.22); }
.menulist button{ transition:color .18s ease; }
.menulist button:hover{ color:#e8e2d6; }
.menulist button.active .nm{ border-bottom-color:var(--gold); }
.stage-foot .progress{ background:rgba(255,255,255,.1); border-radius:999px; }
.progress i{ background:linear-gradient(90deg,rgba(240,180,41,.5),var(--gold)); border-radius:999px; }
.ticker{ border-block:1px solid rgba(240,180,41,.16); background:linear-gradient(90deg, rgba(240,180,41,.05), transparent 30%, transparent 70%, rgba(240,180,41,.05)); -webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent); mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent); }
.ticker .st{ border-inline-end:1px solid rgba(255,255,255,.06); }
.sec-kicker{ display:inline-flex; align-items:center; gap:9px; letter-spacing:.28em; color:#a49c8f; }
.sec-kicker::before{ content:""; width:6px; height:6px; border-radius:50%; background:var(--gold); box-shadow:0 0 0 4px rgba(240,180,41,.14); }
.sec-head h2{ letter-spacing:-.024em; }
.sec-head p{ color:#a8a094; }
.sec-head{ border-bottom:1px solid rgba(255,255,255,.05); padding-bottom:22px; }
.layers-img, .layer-chip, .heat-card, .rule, .open-card, .grillband, .extras, .sum-list, .send-note{ background:var(--surface); border:1px solid var(--edge); box-shadow:var(--shadow); }
.layers-img{ border-radius:16px; }
.layer-chip{ background:linear-gradient(180deg, rgba(14,12,10,.94), rgba(6,5,4,.94)); border-radius:12px; }
.layer-list button{ transition:color .18s ease, padding-inline-start .18s ease; }
.layer-list button:hover{ color:#efe9dd; padding-inline-start:12px; }
.layer-list button.active .dot{ box-shadow:0 0 0 4px rgba(240,180,41,.16); }
.crow{ transition:background .2s ease; }
.crow:hover{ background:linear-gradient(90deg, rgba(240,180,41,.055), transparent 70%); }
.crow .pr{ background:linear-gradient(180deg,#ffe0a0,#eaa60c); -webkit-background-clip:text; background-clip:text; color:transparent; }
.mini-add{ border:1px solid rgba(240,180,41,.38); background:linear-gradient(180deg, rgba(240,180,41,.14), rgba(240,180,41,.04)); transition:transform .16s ease, background .16s ease; }
.mini-add:hover{ background:linear-gradient(180deg, rgba(240,180,41,.26), rgba(240,180,41,.1)); transform:translateY(-1px); }
.heat-card{ border-radius:16px; }
.heat-levels button{ background:rgba(255,255,255,.03); transition:all .18s ease; }
.heat-levels button:hover{ border-color:rgba(240,180,41,.45); color:#efe9dd; }
.heat-levels button.active{ background:linear-gradient(180deg,var(--gold-2),#e0a00c); border-color:rgba(255,255,255,.25); color:#1a1200; box-shadow:0 14px 30px -16px rgba(240,180,41,.8); }
.rule{ border-radius:16px; position:relative; overflow:hidden; transition:transform .2s ease, border-color .2s ease; }
.rule::before{ content:""; position:absolute; inset:0 0 auto; height:1px; background:linear-gradient(90deg,transparent,rgba(240,180,41,.55),transparent); }
.rule:hover{ transform:translateY(-3px); border-color:rgba(240,180,41,.3); }
.grillband{ border-radius:16px; background:linear-gradient(120deg, rgba(240,180,41,.10), rgba(255,255,255,.02) 45%, rgba(238,58,20,.07)); }
.open-card{ border-radius:16px; }
.open-card .clock{ background:linear-gradient(180deg,#ffe6a3,#e8a609); -webkit-background-clip:text; background-clip:text; color:transparent; }
.btn-call{ background:linear-gradient(180deg,#ff5c34,#d42b06); box-shadow:0 18px 40px -18px rgba(238,58,20,.9), inset 0 1px 0 rgba(255,255,255,.22); transition:transform .18s ease, box-shadow .18s ease; }
.btn-call:hover{ transform:translateY(-1px); }
.btn-line{ border-color:rgba(255,255,255,.18); transition:border-color .18s ease, background .18s ease; }
.btn-line:hover{ border-color:rgba(240,180,41,.6); background:rgba(240,180,41,.06); }
footer{ border-top:1px solid rgba(240,180,41,.14); background:linear-gradient(180deg, transparent, rgba(240,180,41,.045)); }
.fcol .k{ color:#8f887c; }
.foot-giant{ background:linear-gradient(180deg, rgba(240,180,41,.85), rgba(240,180,41,.15)); -webkit-background-clip:text; background-clip:text; color:transparent; }
.orderbar{ background:linear-gradient(180deg,var(--gold-2),#e6a30a); color:#1a1200; box-shadow:0 22px 50px -18px rgba(0,0,0,.9), 0 0 0 1px rgba(255,255,255,.18) inset; border-radius:14px; }
.sheet{ background:linear-gradient(180deg, rgba(18,16,13,.99), rgba(6,5,4,.99)); border-top:1px solid rgba(240,180,41,.28); border-radius:22px 22px 0 0; box-shadow:0 -40px 80px -30px rgba(0,0,0,.9); }
.sheet .total-row span:last-child{ color:var(--gold); }
.sheet li{ border-bottom:1px solid rgba(255,255,255,.06); }
.qty button{ background:rgba(255,255,255,.04); transition:border-color .16s ease, background .16s ease; }
.qty button:hover{ border-color:rgba(240,180,41,.5); background:rgba(240,180,41,.1); }
.copybtn, .copy2-btn, .confirmbtn{ background:linear-gradient(180deg,var(--gold-2),#e2a20b); color:#1a1200; box-shadow:0 16px 36px -18px rgba(240,180,41,.85), inset 0 1px 0 rgba(255,255,255,.35); transition:transform .18s ease; }
.copybtn:active, .copy2-btn:active, .confirmbtn:active{ transform:scale(.985); }
.clearbtn, .ghost-btn{ border-color:rgba(255,255,255,.16); }
.field input{ background:rgba(255,255,255,.035); border-color:rgba(255,255,255,.12); border-radius:12px; transition:border-color .18s ease, box-shadow .18s ease, background .18s ease; }
.field input:focus{ border-color:rgba(240,180,41,.65); background:rgba(240,180,41,.05); box-shadow:0 0 0 4px rgba(240,180,41,.12); }
.toast{ background:linear-gradient(180deg,#fff8e6,#f3d99a); color:#1a1200; box-shadow:0 18px 40px -20px #000; }
.big-check{ border-color:var(--gold); box-shadow:0 0 0 6px rgba(240,180,41,.1), 0 20px 50px -24px rgba(240,180,41,.8); color:var(--gold); }
.sum-list{ border-radius:14px; }
.ov-head{ border-bottom-color:rgba(240,180,41,.18); }
.overlay{ background:radial-gradient(800px 500px at 50% 0%, rgba(240,180,41,.07), transparent 60%), #060504; }
.sheet-veil{ background:rgba(3,3,3,.78); -webkit-backdrop-filter:blur(3px); backdrop-filter:blur(3px); }
@media (max-width:640px){
  .sec-head{ padding-bottom:16px; }
    }
@media (prefers-reduced-motion:reduce){ *{ transition:none !important; } }

.stage{ background:#000; }
.stage-wrap{ background:#000; }

/* ---------- v2: section rhythm and cards ---------- */
section.block{ padding:clamp(76px, 10vw, 140px) clamp(16px, 4vw, 48px); }
.sec-head{ margin-bottom:clamp(32px, 4.5vw, 56px); align-items:flex-end; }
.sec-head h2{ line-height:1.06; }
.layer-list button{ padding:15px 12px; border-bottom:1px solid rgba(255,255,255,.055); border-radius:12px; transition:background .2s ease, color .2s ease, padding .2s ease; }
.layer-list button:hover{ background:rgba(255,255,255,.035); padding-inline-start:16px; }
.layer-list button.active{ background:linear-gradient(90deg, rgba(240,180,41,.12), rgba(240,180,41,0) 78%); }
.counter-list{ border-top:none; }
.crow{ padding:24px 18px; border-bottom:1px solid rgba(255,255,255,.055); border-radius:16px; transition:background .2s ease, border-color .2s ease; }
.crow:hover{ background:linear-gradient(90deg, rgba(240,180,41,.07), rgba(255,255,255,.012) 70%); border-bottom-color:rgba(240,180,41,.28); }
.crow .no{ display:inline-flex; align-items:center; justify-content:center; width:44px; height:44px; border-radius:50%; background:rgba(240,180,41,.1); border:1px solid rgba(240,180,41,.3); font-size:17px; }
.rule{ padding:26px; }
.rule .rn{ width:58px; height:58px; border-radius:50%; display:flex; align-items:center; justify-content:center; background:rgba(240,180,41,.09); border:1px solid rgba(240,180,41,.32); font-size:24px; margin-inline-start:auto; }
.heat-card{ border-color:rgba(240,180,41,.16); }
.grillband{ border-color:rgba(240,180,41,.2); }
.extras{ border-radius:16px; }
.open-card{ border-color:rgba(240,180,41,.16); }
.fcol .k{ letter-spacing:.26em; }
.foot-giant{ opacity:.95; }
`;

const CUSTOMER_HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
  .replace('</head>', '<style id="sheikh-premium">' + PREMIUM_CSS + '</style><style>#adminOverlay{display:none !important}</style></head>');

app.get('/', (req, res) => res.type('html').send(CUSTOMER_HTML));
app.get('/index.html', (req, res) => res.type('html').send(CUSTOMER_HTML));

const port = process.env.PORT || 3000;
initDb()
  .catch(e => console.error('db init failed', e.message))
  .finally(() => app.listen(port, () => console.log('listening on ' + port)));
