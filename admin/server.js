const express = require('express');

const app = express();
app.use(express.json({ limit: '64kb' }));

const ADMIN_CODE = process.env.ADMIN_CODE || '';
const DATABASE_URL = process.env.DATABASE_URL || '';
let pool = null;

function checkCode(code) {
  return !!ADMIN_CODE && String(code || '') === ADMIN_CODE;
}

async function ensureBackupTable() {
  await pool.query(`CREATE TABLE IF NOT EXISTS el_sheikh_orders_backup (
    id serial PRIMARY KEY,
    taken_at timestamptz NOT NULL DEFAULT now(),
    order_count integer NOT NULL,
    payload jsonb NOT NULL
  )`);
}

async function ensureBackup(force) {
  if (!pool) return null;
  await ensureBackupTable();
  const last = await pool.query('SELECT taken_at FROM el_sheikh_orders_backup ORDER BY id DESC LIMIT 1');
  const lastMs = last.rows[0] ? new Date(last.rows[0].taken_at).getTime() : 0;
  if (!force && Date.now() - lastMs < 20 * 3600 * 1000) return null;
  const orders = await pool.query('SELECT * FROM el_sheikh_orders ORDER BY order_no');
  if (!orders.rows.length) return null;
  const ins = await pool.query(
    'INSERT INTO el_sheikh_orders_backup (order_count, payload) VALUES ($1, $2) RETURNING id, taken_at, order_count',
    [orders.rows.length, JSON.stringify(orders.rows)]
  );
  return ins.rows[0];
}

async function initDb() {
  if (!DATABASE_URL) return;
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: DATABASE_URL.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined
  });
  await pool.query('SELECT 1 FROM el_sheikh_orders LIMIT 1');
  await ensureBackup().catch(e => console.error('backup failed', e.message));
}

const PAGE = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<meta name="robots" content="noindex, nofollow" />
<title>طلبات الشيخ</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800;900&display=swap" rel="stylesheet" />
<style>
  :root{ --line:rgba(255,255,255,.16); --muted:#9d968a; --accent:#ffb300; --red:#ee3a14; }
  *{ box-sizing:border-box; }
  body{ margin:0; background:#000; color:#f6f2e9; font-family:Cairo,system-ui,sans-serif; padding:18px 14px 44px; }
  header{ max-width:720px; margin:0 auto 16px; display:flex; align-items:center; justify-content:space-between; gap:10px; }
  h1{ font-size:22px; font-weight:900; margin:0; }
  .tag{ font-size:12.5px; color:var(--muted); }
  .wrap{ max-width:720px; margin:0 auto; }
  .card{ border:1px solid var(--line); border-radius:12px; padding:16px; margin-bottom:12px; background:#080808; }
  .gate{ max-width:420px; margin:8vh auto 0; text-align:center; }
  .gate p{ color:var(--muted); font-size:14.5px; line-height:1.8; margin:0 0 14px; }
  label{ display:block; text-align:start; font-size:13px; font-weight:800; color:var(--muted); margin-bottom:6px; }
  input{ width:100%; min-height:48px; border-radius:10px; border:1px solid var(--line); background:#000; color:#f6f2e9; font-family:inherit; font-size:17px; padding:0 12px; }
  input:focus{ outline:none; border-color:var(--accent); }
  button{ font-family:inherit; min-height:46px; border-radius:10px; border:1px solid var(--line); background:#000; color:#f6f2e9; font-size:15px; font-weight:800; cursor:pointer; padding:0 16px; }
  .primary{ width:100%; margin-top:12px; background:var(--accent); color:#140e00; border-color:var(--accent); }
  .bar{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:14px; }
  .cnt{ font-weight:900; font-size:15.5px; }
  .cnt b{ color:var(--accent); }
  .ord{ border:1px solid var(--line); border-radius:12px; padding:12px 14px; margin-bottom:10px; background:#070707; }
  .ord-top{ display:flex; justify-content:space-between; gap:8px; font-weight:900; margin-bottom:6px; }
  .ord-top .num{ color:var(--accent); }
  .ord-top .time{ color:var(--muted); font-size:13px; font-weight:600; }
  .cust{ margin:0 0 8px; font-size:15px; }
  .cust a{ color:var(--accent); text-decoration:none; }
  .items{ list-style:none; margin:0; padding:0; font-size:14.5px; }
  .items li{ display:flex; justify-content:space-between; gap:10px; padding:5px 0; border-top:1px solid rgba(255,255,255,.07); }
  .items li:first-child{ border-top:none; }
  .err{ color:var(--red); font-weight:800; font-size:14px; min-height:20px; margin:10px 0 0; }
  .empty{ color:var(--muted); text-align:center; padding:30px 10px; border:1px dashed var(--line); border-radius:12px; line-height:1.9; font-size:15px; }
  .note{ color:var(--muted); font-size:13px; line-height:1.8; margin:14px 0 0; }
  .bk-actions{ display:flex; gap:8px; margin-top:10px; flex-wrap:wrap; }
  .hide{ display:none !important; }
</style>
</head>
<body>
<header>
  <h1>طلبات الشيخ</h1>
  <span class="tag">صفحة صاحب المحل</span>
</header>
<div class="wrap">
  <section id="gate" class="card gate">
    <p>اكتب كود صاحب المحل عشان تشوف الطلبات اللي جاية من الموقع.</p>
    <label for="code">الكود</label>
    <input id="code" type="password" autocomplete="current-password" placeholder="********" />
    <button class="primary" id="enter" type="button">دخول</button>
    <p class="err" id="err"></p>
  </section>

  <section id="panel" class="hide">
    <div class="bar">
      <span class="cnt">عدد الطلبات: <b id="count">0</b></span>
      <button id="refresh" type="button">تحديث</button>
      <button id="export" type="button">تصدير الطلبات (CSV)</button>
      <button id="backup" type="button">النسخ الاحتياطية</button>
      <button id="clear" type="button">مسح الكل</button>
      <button id="logout" type="button">خروج</button>
    </div>
    <div id="list"></div>
    <div id="backups" class="hide"></div>
    <p class="note">الطلبات دي محفوظة في قاعدة بيانات الموقع، فأي طلب بيتأكد من أي موبايل بيوصل هنا. الصفحة بتحدّث لوحدها كل دقيقة. زرار التصدير بينزّل كل الطلبات في ملف تفتحه بإكسل، وزرار النسخ الاحتياطية فيه نسخة محفوظة بتتعمل لوحدها كل يوم وتقدر ترجّع بيها أي طلبات اتمسحت.</p>
  </section>
</div>
<script>
(function(){
  var code = "";
  function $(id){ return document.getElementById(id); }
  function esc(s){
    return String(s == null ? "" : s)
      .split("&").join("&amp;")
      .split("<").join("&lt;")
      .split(">").join("&gt;")
      .split('"').join("&quot;");
  }
  function fmt(ts){
    try {
      return new Date(ts).toLocaleString("ar-EG", { timeZone:"Africa/Cairo", day:"numeric", month:"short", hour:"numeric", minute:"2-digit" });
    } catch(e){ return ""; }
  }
  function draw(orders){
    $("count").textContent = orders.length;
    var box = $("list");
    box.innerHTML = "";
    if (!orders.length){
      box.innerHTML = '<div class="empty">مفيش طلبات لسه.<br/>أول ما عميل يأكد طلبه هيظهر هنا.</div>';
      return;
    }
    orders.forEach(function(o){
      var el = document.createElement("article");
      el.className = "ord";
      var items = (o.items || []).map(function(it){
        return '<li><span>' + esc(it.name) + " × " + it.qty + '</span><span>' + (it.price * it.qty) + " جنيه</span></li>";
      }).join("");
      el.innerHTML = '<div class="ord-top"><span class="num">#' + o.order_no + '</span>' +
        '<span class="time">' + fmt(o.created_at) + '</span>' +
        '<span>' + o.total + " جنيه</span></div>" +
        '<p class="cust">' + esc(o.name) + ' · <a href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a></p>' +
        '<ul class="items">' + items + '</ul>';
      box.appendChild(el);
    });
  }
  function load(){
    fetch("/api/orders?code=" + encodeURIComponent(code)).then(function(r){
      if (r.status === 401) throw "auth";
      if (!r.ok) throw "other";
      return r.json();
    }).then(function(d){ draw(d.orders || []); })
      .catch(function(e){
        if (e === "auth"){ logout(); $("err").textContent = "الكود اتغير — اكتبه تاني."; }
        else { $("list").innerHTML = '<div class="empty">مش قادر أجيب الطلبات دلوقتي — جرّب «تحديث».</div>'; }
      });
  }
  function logout(){
    code = "";
    $("panel").classList.add("hide");
    $("gate").classList.remove("hide");
    $("code").value = "";
  }
  $("enter").addEventListener("click", function(){
    var c = $("code").value;
    if (!c){ $("err").textContent = "اكتب الكود."; return; }
    fetch("/api/admin/login", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify({ code:c }) })
      .then(function(r){ if (!r.ok) throw 0; return r.json(); })
      .then(function(){
        code = c;
        $("err").textContent = "";
        $("code").value = "";
        $("gate").classList.add("hide");
        $("panel").classList.remove("hide");
        load();
      })
      .catch(function(){ $("err").textContent = "الكود غلط — حاول تاني."; });
  });
  $("code").addEventListener("keydown", function(e){ if (e.key === "Enter") $("enter").click(); });
  $("refresh").addEventListener("click", load);
  $("export").addEventListener("click", function(){
    if (!code){ return; }
    window.location.href = "/api/orders/export?code=" + encodeURIComponent(code);
  });
  $("logout").addEventListener("click", logout);

  $("backup").addEventListener("click", function(){
    var box = $("backups");
    if (!box.classList.contains("hide")){ box.classList.add("hide"); return; }
    box.classList.remove("hide");
    box.innerHTML = '<div class="empty">بحمّل النسخ…</div>';
    fetch("/api/backups?code=" + encodeURIComponent(code)).then(function(r){
      if (r.status === 401) throw "auth";
      if (!r.ok) throw "other";
      return r.json();
    }).then(function(d){
      var rows = d.backups || [];
      if (!rows.length){ box.innerHTML = '<div class="empty">لسه مفيش نسخ محفوظة. النسخة بتتعمل لوحدها كل يوم.</div>'; return; }
      box.innerHTML = rows.map(function(b){
        return '<article class="ord"><div class="ord-top"><span class="num">نسخة #' + b.id + '</span>' +
          '<span class="time">' + fmt(b.taken_at) + '</span><span>' + b.order_count + ' طلب</span></div>' +
          '<div class="bk-actions"><button type="button" data-restore="' + b.id + '">رجّع الطلبات دي</button>' +
          '<button type="button" data-dl="' + b.id + '">نزّل CSV</button></div></article>';
      }).join("");
      Array.prototype.forEach.call(box.querySelectorAll("[data-restore]"), function(btn){
        btn.addEventListener("click", function(){
          if (!confirm("هرجّع الطلبات اللي في النسخة دي. الطلبات الموجودة مش هتتأثر. متأكد؟")) return;
          fetch("/api/backups/restore", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify({ code:code, id:Number(btn.getAttribute("data-restore")) }) })
            .then(function(r){ if (!r.ok) throw 0; return r.json(); })
            .then(function(d){ alert("تم. رجعت " + d.added + " طلب."); load(); })
            .catch(function(){ alert("مش قادر أرجّع النسخة دلوقتي."); });
        });
      });
      Array.prototype.forEach.call(box.querySelectorAll("[data-dl]"), function(btn){
        btn.addEventListener("click", function(){
          window.location.href = "/api/backups/export?code=" + encodeURIComponent(code) + "&id=" + btn.getAttribute("data-dl");
        });
      });
    }).catch(function(e){
      if (e === "auth"){ logout(); $("err").textContent = "الكود اتغير — اكتبه تاني."; }
      else { box.innerHTML = '<div class="empty">مش قادر أجيب النسخ دلوقتي.</div>'; }
    });
  });

  $("clear").addEventListener("click", function(){
    if (!confirm("هتمسح كل الطلبات من قاعدة البيانات. متأكد؟")) return;
    fetch("/api/orders/clear", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify({ code:code }) })
      .then(function(r){ if (!r.ok) throw 0; return r.json(); })
      .then(function(){ load(); })
      .catch(function(){ alert("مش قادر أمسح الطلبات دلوقتي."); });
  });
  setInterval(function(){ if (code) load(); }, 60000);
})();
</script>
</body>
</html>`;

app.get('/', (req, res) => res.type('html').send(PAGE));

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
       FROM el_sheikh_orders ORDER BY order_no DESC LIMIT 500`);
    res.json({ orders: r.rows });
  } catch (e) {
    console.error('list failed', e.message);
    res.status(500).json({ error: 'list failed' });
  }
});

function csvCell(v) {
  const t = String(v == null ? '' : v).replace(/"/g, '""');
  return '"' + t + '"';
}

app.get('/api/orders/export', async (req, res) => {
  if (!checkCode(req.query.code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    const r = await pool.query(
      `SELECT order_no, name, phone, items, total, mode, address, notes, created_at
       FROM el_sheikh_orders ORDER BY order_no DESC LIMIT 10000`);
    const lines = ['\uFEFF' + ['رقم الطلب', 'الاسم', 'الموبايل', 'الطلب', 'الإجمالي', 'طريقة الاستلام', 'العنوان', 'ملاحظات', 'التاريخ'].map(csvCell).join(',')];
    r.rows.forEach(o => {
      const items = (o.items || []).map(it => it.name + ' × ' + it.qty + ' = ' + (it.price * it.qty)).join(' | ');
      const when = o.created_at ? new Date(o.created_at).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }) : '';
      lines.push([o.order_no, o.name, o.phone, items, o.total, o.mode, o.address, o.notes, when].map(csvCell).join(','));
    });
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', 'attachment; filename="el-sheikh-orders-' + stamp + '.csv"');
    res.send(lines.join('\r\n'));
  } catch (e) {
    console.error('export failed', e.message);
    res.status(500).json({ error: 'export failed' });
  }
});

function snapshotCsv(rows) {
  const head = ['﻿' + ['رقم الطلب', 'الاسم', 'الموبايل', 'الطلب', 'الإجمالي', 'طريقة الاستلام', 'العنوان', 'ملاحظات', 'التاريخ'].map(csvCell).join(',')];
  rows.forEach(o => {
    const items = (o.items || []).map(it => it.name + ' × ' + it.qty + ' = ' + (it.price * it.qty)).join(' | ');
    const when = o.created_at ? new Date(o.created_at).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }) : '';
    head.push([o.order_no, o.name, o.phone, items, o.total, o.mode, o.address, o.notes, when].map(csvCell).join(','));
  });
  return head.join('\r\n');
}

app.get('/api/backups', async (req, res) => {
  if (!checkCode(req.query.code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    await ensureBackupTable();
    const r = await pool.query('SELECT id, taken_at, order_count FROM el_sheikh_orders_backup ORDER BY id DESC LIMIT 60');
    res.json({ backups: r.rows });
  } catch (e) {
    console.error('backups list failed', e.message);
    res.status(500).json({ error: 'backups list failed' });
  }
});

app.get('/api/backups/export', async (req, res) => {
  if (!checkCode(req.query.code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    const id = Number(req.query.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad id' });
    const r = await pool.query('SELECT payload, taken_at FROM el_sheikh_orders_backup WHERE id = $1', [id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'not found' });
    const stamp = new Date(r.rows[0].taken_at).toISOString().slice(0, 10);
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', 'attachment; filename="el-sheikh-backup-' + stamp + '.csv"');
    res.send(snapshotCsv(r.rows[0].payload || []));
  } catch (e) {
    console.error('backup export failed', e.message);
    res.status(500).json({ error: 'backup export failed' });
  }
});

app.post('/api/backups/restore', async (req, res) => {
  const b = req.body || {};
  if (!checkCode(b.code)) return res.status(401).json({ error: 'auth required' });
  if (!pool) return res.status(503).json({ error: 'no database configured' });
  try {
    const id = Number(b.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad id' });
    const r = await pool.query('SELECT payload FROM el_sheikh_orders_backup WHERE id = $1', [id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'not found' });
    const rows = r.rows[0].payload || [];
    let added = 0;
    for (const o of rows) {
      const ins = await pool.query(
        `INSERT INTO el_sheikh_orders (order_no, name, phone, items, total, mode, address, notes, client_num, created_at)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10
         WHERE NOT EXISTS (SELECT 1 FROM el_sheikh_orders WHERE order_no = $1)`,
        [o.order_no, o.name, o.phone, JSON.stringify(o.items || []), o.total, o.mode, o.address, o.notes, o.client_num, o.created_at]
      );
      added += ins.rowCount || 0;
    }
    await pool.query(`SELECT setval('el_sheikh_order_no_seq', GREATEST((SELECT COALESCE(MAX(order_no),1000) FROM el_sheikh_orders), 1000))`);
    res.json({ ok: true, added: added, snapshot_rows: rows.length });
  } catch (e) {
    console.error('restore failed', e.message);
    res.status(500).json({ error: 'restore failed' });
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

app.get('/healthz', (req, res) => res.json({ ok: true, db: !!pool }));

const port = process.env.PORT || 3000;
initDb()
  .catch(e => console.error('db init failed', e.message))
  .finally(() => app.listen(port, () => console.log('admin listening on ' + port)));
setInterval(() => ensureBackup().catch(e => console.error('backup failed', e.message)), 6 * 3600 * 1000);
