// عاوز صنايعي — خادم بسيط بدون أي مكتبات خارجية (Node.js فقط)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const CRAFTS = [
  'سباك', 'كهربائي', 'نجار', 'نقاش', 'محارة', 'سيراميك وبلاط', 'حداد', 'ألوميتال',
  'تكييف وتبريد', 'فني غسالات وثلاجات', 'فني ستالايت', 'جبس بورد', 'رخام', 'زجاج ومرايات',
  'عزل أسطح', 'تنجيد', 'نقل عفش', 'تنظيف', 'فني كاميرات مراقبة', 'فني سخانات', 'مبيدات ومكافحة حشرات',
];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- قاعدة بيانات بسيطة في ملف JSON ----------
let db = { users: [], sessions: {}, reviews: [] };
if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

const id = () => crypto.randomBytes(8).toString('hex');
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(pw, user) {
  const { hash } = hashPassword(pw, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}
const normPhone = (p) => String(p || '')
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/[^\d+]/g, '');
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);

function ratingOf(userId) {
  const rs = db.reviews.filter((r) => r.craftsmanId === userId);
  const avg = rs.length ? rs.reduce((s, r) => s + r.stars, 0) / rs.length : 0;
  return { avg: Math.round(avg * 10) / 10, count: rs.length };
}
function publicUser(u) {
  return { id: u.id, name: u.name, role: u.role, phone: u.phone };
}
function craftsmanCard(u) {
  const p = u.profile || {};
  return {
    id: u.id, name: u.name, craft: p.craft, city: p.city, experience: p.experience,
    photo: (p.works || [])[0]?.image || null, ...ratingOf(u.id),
  };
}
function craftsmanFull(u) {
  const p = u.profile || {};
  const reviews = db.reviews
    .filter((r) => r.craftsmanId === u.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({ ...r, authorName: db.users.find((x) => x.id === r.authorId)?.name || 'مستخدم' }));
  return {
    id: u.id, name: u.name, phone: u.phone, craft: p.craft, city: p.city, bio: p.bio,
    experience: p.experience, whatsapp: p.whatsapp, socials: p.socials || {}, works: p.works || [],
    ...ratingOf(u.id), reviews,
  };
}

// ---------- أدوات HTTP ----------
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}
function readBody(req, limit = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('الملف كبير جدًا'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(Object.assign(new Error('بيانات غير صالحة'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
function getCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function currentUser(req) {
  const token = getCookie(req, 'sid');
  const uid = token && db.sessions[token];
  return uid ? db.users.find((u) => u.id === uid) : null;
}
const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https';
function startSession(req, user) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = user.id; save();
  const secure = isHttps(req) ? '; Secure' : '';
  return { 'Set-Cookie': `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure}` };
}
const fail = (status, message) => Object.assign(new Error(message), { status });

function saveImage(dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw fail(400, 'الصورة لازم تكون PNG أو JPG أو WEBP');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = id() + '.' + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
  return '/uploads/' + name;
}

// ---------- الواجهة البرمجية ----------
async function api(req, res, url) {
  const me = currentUser(req);
  const p = url.pathname;
  const M = req.method;
  let m;

  if (p === '/api/register' && M === 'POST') {
    const b = await readBody(req);
    const name = str(b.name, 80); const phone = normPhone(b.phone); const password = String(b.password || '');
    const role = b.role === 'craftsman' ? 'craftsman' : 'customer';
    if (!name || phone.length < 8 || password.length < 6) throw fail(400, 'اكتب الاسم ورقم موبايل صحيح وكلمة سر 6 حروف على الأقل');
    if (db.users.some((u) => u.phone === phone)) throw fail(409, 'رقم الموبايل ده متسجل قبل كده');
    const user = { id: id(), name, phone, role, ...hashPassword(password), createdAt: Date.now() };
    if (role === 'craftsman') user.profile = { craft: '', city: '', bio: '', experience: '', whatsapp: phone, socials: {}, works: [] };
    db.users.push(user); save();
    return send(res, 201, publicUser(user), startSession(req, user));
  }
  if (p === '/api/login' && M === 'POST') {
    const b = await readBody(req);
    const user = db.users.find((u) => u.phone === normPhone(b.phone));
    if (!user || !checkPassword(String(b.password || ''), user)) throw fail(401, 'رقم الموبايل أو كلمة السر غلط');
    return send(res, 200, publicUser(user), startSession(req, user));
  }
  if (p === '/api/logout' && M === 'POST') {
    const t = getCookie(req, 'sid'); if (t) { delete db.sessions[t]; save(); }
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' });
  }
  if (p === '/api/me' && M === 'GET') {
    if (!me) return send(res, 200, null);
    return send(res, 200, { ...publicUser(me), profile: me.role === 'craftsman' ? craftsmanFull(me) : undefined });
  }
  if (p === '/api/crafts' && M === 'GET') {
    const counts = {};
    db.users.filter((u) => u.role === 'craftsman' && u.profile?.craft)
      .forEach((u) => { counts[u.profile.craft] = (counts[u.profile.craft] || 0) + 1; });
    return send(res, 200, CRAFTS.map((name) => ({ name, count: counts[name] || 0 })));
  }
  if (p === '/api/craftsmen' && M === 'GET') {
    const craft = url.searchParams.get('craft') || '';
    const q = (url.searchParams.get('q') || '').trim();
    const list = db.users
      .filter((u) => u.role === 'craftsman' && u.profile?.craft)
      .filter((u) => !craft || u.profile.craft === craft)
      .filter((u) => !q || [u.name, u.profile.city, u.profile.craft, u.profile.bio].join(' ').includes(q))
      .map(craftsmanCard)
      .sort((a, b) => b.avg - a.avg || b.count - a.count);
    return send(res, 200, list);
  }
  if ((m = p.match(/^\/api\/craftsmen\/([a-f0-9]+)$/)) && M === 'GET') {
    const u = db.users.find((x) => x.id === m[1] && x.role === 'craftsman');
    if (!u) throw fail(404, 'الصنايعي مش موجود');
    return send(res, 200, craftsmanFull(u));
  }
  if ((m = p.match(/^\/api\/craftsmen\/([a-f0-9]+)\/reviews$/)) && M === 'POST') {
    if (!me) throw fail(401, 'سجل دخول الأول عشان تقيّم');
    const u = db.users.find((x) => x.id === m[1] && x.role === 'craftsman');
    if (!u) throw fail(404, 'الصنايعي مش موجود');
    if (u.id === me.id) throw fail(400, 'مينفعش تقيّم نفسك');
    const b = await readBody(req);
    const stars = Math.round(Number(b.stars));
    if (!(stars >= 1 && stars <= 5)) throw fail(400, 'اختار من 1 لـ 5 نجوم');
    const comment = str(b.comment, 1000);
    const existing = db.reviews.find((r) => r.craftsmanId === u.id && r.authorId === me.id);
    if (existing) Object.assign(existing, { stars, comment, createdAt: Date.now() });
    else db.reviews.push({ id: id(), craftsmanId: u.id, authorId: me.id, stars, comment, createdAt: Date.now() });
    save();
    return send(res, 200, craftsmanFull(u));
  }

  // ---- مسارات الصنايعي فقط ----
  if (p.startsWith('/api/profile') || p.startsWith('/api/works')) {
    if (!me) throw fail(401, 'سجل دخول الأول');
    if (me.role !== 'craftsman') throw fail(403, 'الصفحة دي للصنايعية بس');
  }
  if (p === '/api/profile' && M === 'PUT') {
    const b = await readBody(req);
    if (!CRAFTS.includes(b.craft)) throw fail(400, 'اختار المهنة من القايمة');
    const s = b.socials || {};
    const link = (v) => { v = str(v, 300); return v && !/^https?:\/\//i.test(v) ? 'https://' + v : v; };
    Object.assign(me.profile, {
      craft: b.craft, city: str(b.city, 100), bio: str(b.bio, 1500), experience: str(b.experience, 20),
      whatsapp: normPhone(b.whatsapp) || me.phone,
      socials: { facebook: link(s.facebook), instagram: link(s.instagram), tiktok: link(s.tiktok), youtube: link(s.youtube) },
    });
    if (b.name) me.name = str(b.name, 80);
    save();
    return send(res, 200, craftsmanFull(me));
  }
  if (p === '/api/works' && M === 'POST') {
    const b = await readBody(req);
    const title = str(b.title, 120);
    if (!title) throw fail(400, 'اكتب عنوان للشغلانة');
    const work = { id: id(), title, description: str(b.description, 1000), link: str(b.link, 300), image: b.image ? saveImage(b.image) : null, createdAt: Date.now() };
    me.profile.works.unshift(work); save();
    return send(res, 201, craftsmanFull(me));
  }
  if ((m = p.match(/^\/api\/works\/([a-f0-9]+)$/)) && M === 'DELETE') {
    const w = me.profile.works.find((x) => x.id === m[1]);
    if (!w) throw fail(404, 'الشغلانة مش موجودة');
    me.profile.works = me.profile.works.filter((x) => x.id !== m[1]);
    if (w.image) fs.rm(path.join(UPLOAD_DIR, path.basename(w.image)), () => {});
    save();
    return send(res, 200, craftsmanFull(me));
  }
  throw fail(404, 'مش موجود');
}

// ---------- الملفات الثابتة ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
function serveStatic(res, baseDir, rel) {
  const file = path.normalize(path.join(baseDir, rel));
  if (!file.startsWith(baseDir)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) {
      if (baseDir === PUBLIC_DIR) return serveStatic(res, PUBLIC_DIR, 'index.html');
      res.writeHead(404); return res.end();
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname.startsWith('/uploads/')) return serveStatic(res, UPLOAD_DIR, url.pathname.slice('/uploads/'.length));
    return serveStatic(res, PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  } catch (e) {
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'حصل خطأ، جرّب تاني' });
  }
}).listen(PORT, () => console.log(`عاوز صنايعي شغال على http://localhost:${PORT}`));
