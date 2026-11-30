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

const GOVERNORATES = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة',
  'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط',
  'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء',
];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- قاعدة بيانات بسيطة في ملف JSON ----------
let db = { users: [], sessions: {}, reviews: [], contactSeen: {} };
if (fs.existsSync(DB_FILE)) db = { contactSeen: {}, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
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

// الأدمن بيتحدد من إعدادات السيرفر: ADMIN_PHONES=01xxxxxxxxx,01yyyyyyyyy
const ADMIN_PHONES = new Set(String(process.env.ADMIN_PHONES || '').split(',').map(normPhone).filter(Boolean));
const isAdmin = (u) => !!u && ADMIN_PHONES.has(u.phone);
const isBlocked = (uid) => !!db.users.find((x) => x.id === uid)?.blocked;
// تقييمات المستخدمين المحظورين مبتتحسبش
const visibleReviews = () => db.reviews.filter((r) => !isBlocked(r.authorId));

function ratingOf(userId) {
  const rs = visibleReviews().filter((r) => r.craftsmanId === userId);
  const avg = rs.length ? rs.reduce((s, r) => s + r.stars, 0) / rs.length : 0;
  return { avg: Math.round(avg * 10) / 10, count: rs.length };
}
function publicUser(u) {
  return { id: u.id, name: u.name, role: u.role, phone: u.phone, isAdmin: isAdmin(u) || undefined };
}
function craftsmanCard(u) {
  const p = u.profile || {};
  return {
    id: u.id, name: u.name, craft: p.craft, governorate: p.governorate || '', city: p.city, experience: p.experience,
    contacts: p.contacts || 0, verified: !!u.verified, createdAt: u.createdAt, photo: (p.works || [])[0]?.image || null, ...ratingOf(u.id),
  };
}
function craftsmanFull(u) {
  const p = u.profile || {};
  const reviews = visibleReviews()
    .filter((r) => r.craftsmanId === u.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({ ...r, authorName: db.users.find((x) => x.id === r.authorId)?.name || 'مستخدم' }));
  return {
    id: u.id, name: u.name, phone: u.phone, craft: p.craft, governorate: p.governorate || '', city: p.city, bio: p.bio,
    contacts: p.contacts || 0, verified: !!u.verified, blocked: !!u.blocked,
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
  const u = uid ? db.users.find((x) => x.id === uid) : null;
  return u && !u.blocked ? u : null;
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
    if (user.blocked) throw fail(403, 'الحساب ده موقوف. تواصل مع إدارة البرنامج');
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
    db.users.filter((u) => u.role === 'craftsman' && u.profile?.craft && !u.blocked)
      .forEach((u) => { counts[u.profile.craft] = (counts[u.profile.craft] || 0) + 1; });
    return send(res, 200, CRAFTS.map((name) => ({ name, count: counts[name] || 0 })));
  }
  if (p === '/api/meta' && M === 'GET') {
    // المحافظات والمناطق اللي فيها صنايعية فعلًا (عشان الفلاتر)
    const govCounts = {}; const areas = {};
    db.users.filter((u) => u.role === 'craftsman' && u.profile?.governorate).forEach((u) => {
      const g = u.profile.governorate; govCounts[g] = (govCounts[g] || 0) + 1;
      const a = (u.profile.city || '').trim();
      if (a) (areas[g] ||= new Set()).add(a);
    });
    return send(res, 200, {
      governorates: GOVERNORATES,
      activeGovernorates: GOVERNORATES.filter((g) => govCounts[g]).map((g) => ({ name: g, count: govCounts[g] })),
      areas: Object.fromEntries(Object.entries(areas).map(([g, s]) => [g, [...s].sort((a, b) => a.localeCompare(b, 'ar'))])),
    });
  }
  if (p === '/api/craftsmen' && M === 'GET') {
    const sp = url.searchParams;
    const craft = sp.get('craft') || '';
    const q = (sp.get('q') || '').trim();
    const gov = sp.get('gov') || '';
    const area = (sp.get('area') || '').trim();
    const minRating = Number(sp.get('minRating')) || 0;
    const minContacts = Number(sp.get('minContacts')) || 0;
    const sorters = {
      rating: (a, b) => b.avg - a.avg || b.count - a.count,
      contacts: (a, b) => b.contacts - a.contacts || b.avg - a.avg,
      reviews: (a, b) => b.count - a.count || b.avg - a.avg,
      newest: (a, b) => b.createdAt - a.createdAt,
    };
    const list = db.users
      .filter((u) => u.role === 'craftsman' && u.profile?.craft && !u.blocked)
      .filter((u) => !craft || u.profile.craft === craft)
      .filter((u) => !gov || u.profile.governorate === gov)
      .filter((u) => !area || (u.profile.city || '').trim() === area)
      .filter((u) => !q || [u.name, u.profile.governorate, u.profile.city, u.profile.craft, u.profile.bio].join(' ').includes(q))
      .map(craftsmanCard)
      .filter((c) => c.avg >= minRating && c.contacts >= minContacts)
      .sort(sorters[sp.get('sort')] || sorters.rating);
    return send(res, 200, list);
  }
  if ((m = p.match(/^\/api\/craftsmen\/([a-f0-9]+)\/contact$/)) && M === 'POST') {
    // بيتحسب اتصال واحد لكل زائر لكل صنايعي في اليوم، والصنايعي مش بيتحسب لنفسه
    const u = db.users.find((x) => x.id === m[1] && x.role === 'craftsman' && (!x.blocked || isAdmin(me)));
    if (!u) throw fail(404, 'الصنايعي مش موجود');
    if (me?.id !== u.id) {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const day = new Date().toISOString().slice(0, 10);
      const key = `${u.id}|${me ? 'u:' + me.id : 'ip:' + ip}|${day}`;
      if (!db.contactSeen[key]) {
        db.contactSeen[key] = 1;
        u.profile.contacts = (u.profile.contacts || 0) + 1;
        // تنظيف مفاتيح الأيام القديمة
        for (const k of Object.keys(db.contactSeen)) if (!k.endsWith('|' + day)) delete db.contactSeen[k];
        save();
      }
    }
    return send(res, 200, { contacts: u.profile.contacts || 0 });
  }
  if ((m = p.match(/^\/api\/craftsmen\/([a-f0-9]+)$/)) && M === 'GET') {
    const u = db.users.find((x) => x.id === m[1] && x.role === 'craftsman' && (!x.blocked || isAdmin(me)));
    if (!u) throw fail(404, 'الصنايعي مش موجود');
    return send(res, 200, craftsmanFull(u));
  }
  if ((m = p.match(/^\/api\/craftsmen\/([a-f0-9]+)\/reviews$/)) && M === 'POST') {
    if (!me) throw fail(401, 'سجل دخول الأول عشان تقيّم');
    const u = db.users.find((x) => x.id === m[1] && x.role === 'craftsman' && (!x.blocked || isAdmin(me)));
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

  // ---- مسارات الأدمن ----
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(me)) throw fail(403, 'الصفحة دي للأدمن بس');
    return adminApi(req, res, p, M, url, me);
  }

  // ---- مسارات الصنايعي فقط ----
  if (p.startsWith('/api/profile') || p.startsWith('/api/works')) {
    if (!me) throw fail(401, 'سجل دخول الأول');
    if (me.role !== 'craftsman') throw fail(403, 'الصفحة دي للصنايعية بس');
  }
  if (p === '/api/profile' && M === 'PUT') {
    const b = await readBody(req);
    if (!CRAFTS.includes(b.craft)) throw fail(400, 'اختار المهنة من القايمة');
    if (!GOVERNORATES.includes(b.governorate)) throw fail(400, 'اختار المحافظة من القايمة');
    const s = b.socials || {};
    const link = (v) => { v = str(v, 300); return v && !/^https?:\/\//i.test(v) ? 'https://' + v : v; };
    Object.assign(me.profile, {
      craft: b.craft, governorate: b.governorate, city: str(b.city, 100), bio: str(b.bio, 1500), experience: str(b.experience, 20),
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

// ---------- لوحة تحكم الأدمن ----------
function deleteWorkImage(w) {
  if (w?.image) fs.rm(path.join(UPLOAD_DIR, path.basename(w.image)), () => {});
}
function adminUserRow(u) {
  const p = u.profile || {};
  return {
    id: u.id, name: u.name, phone: u.phone, role: u.role, createdAt: u.createdAt,
    blocked: !!u.blocked, verified: !!u.verified, isAdmin: isAdmin(u),
    craft: p.craft || '', governorate: p.governorate || '', city: p.city || '',
    works: (p.works || []).length, contacts: p.contacts || 0,
    reviewsWritten: db.reviews.filter((r) => r.authorId === u.id).length,
    ...(u.role === 'craftsman' ? ratingOf(u.id) : {}),
  };
}
async function adminApi(req, res, p, M, url, me) {
  let m;
  const findUser = (id) => {
    const u = db.users.find((x) => x.id === id);
    if (!u) throw fail(404, 'المستخدم مش موجود');
    return u;
  };
  const guard = (u) => { if (u.id === me.id || isAdmin(u)) throw fail(400, 'مينفعش تعمل كده على حساب أدمن'); };

  if (p === '/api/admin/stats' && M === 'GET') {
    const week = Date.now() - 7 * 864e5;
    const crafts = db.users.filter((u) => u.role === 'craftsman');
    const byKey = (key) => Object.entries(crafts.reduce((acc, u) => {
      const k = u.profile?.[key]; if (k) acc[k] = (acc[k] || 0) + 1; return acc;
    }, {})).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    return send(res, 200, {
      users: db.users.length,
      craftsmen: crafts.length,
      craftsmenIncomplete: crafts.filter((u) => !u.profile?.craft || !u.profile?.governorate).length,
      customers: db.users.filter((u) => u.role === 'customer').length,
      blocked: db.users.filter((u) => u.blocked).length,
      newThisWeek: db.users.filter((u) => u.createdAt >= week).length,
      reviews: db.reviews.length,
      reviewsThisWeek: db.reviews.filter((r) => r.createdAt >= week).length,
      contacts: crafts.reduce((s2, u) => s2 + (u.profile?.contacts || 0), 0),
      byCraft: byKey('craft'), byGovernorate: byKey('governorate'),
    });
  }
  if (p === '/api/admin/users' && M === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    const filter = url.searchParams.get('filter') || '';
    const list = db.users
      .filter((u) => !q || [u.name, u.phone, u.profile?.craft, u.profile?.governorate, u.profile?.city].join(' ').includes(q))
      .filter((u) => ({
        craftsman: u.role === 'craftsman', customer: u.role === 'customer', blocked: u.blocked,
        unverified: u.role === 'craftsman' && !u.verified, verified: u.verified,
      }[filter] ?? true))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(adminUserRow);
    return send(res, 200, list);
  }
  if ((m = p.match(/^\/api\/admin\/users\/([a-f0-9]+)$/)) && M === 'PATCH') {
    const u = findUser(m[1]); const b = await readBody(req);
    if ('blocked' in b) {
      guard(u); u.blocked = !!b.blocked;
      if (u.blocked) for (const [t, uid] of Object.entries(db.sessions)) if (uid === u.id) delete db.sessions[t];
    }
    if ('verified' in b) {
      if (u.role !== 'craftsman') throw fail(400, 'التوثيق للصنايعية بس');
      u.verified = !!b.verified;
    }
    save();
    return send(res, 200, adminUserRow(u));
  }
  if ((m = p.match(/^\/api\/admin\/users\/([a-f0-9]+)\/password$/)) && M === 'POST') {
    const u = findUser(m[1]); guard(u);
    const b = await readBody(req); const pw = String(b.password || '');
    if (pw.length < 6) throw fail(400, 'كلمة السر لازم تكون 6 حروف على الأقل');
    Object.assign(u, hashPassword(pw));
    for (const [t, uid] of Object.entries(db.sessions)) if (uid === u.id) delete db.sessions[t];
    save();
    return send(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/admin\/users\/([a-f0-9]+)$/)) && M === 'DELETE') {
    const u = findUser(m[1]); guard(u);
    (u.profile?.works || []).forEach(deleteWorkImage);
    db.reviews = db.reviews.filter((r) => r.authorId !== u.id && r.craftsmanId !== u.id);
    for (const [t, uid] of Object.entries(db.sessions)) if (uid === u.id) delete db.sessions[t];
    db.users = db.users.filter((x) => x.id !== u.id);
    save();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/reviews' && M === 'GET') {
    const maxStars = Number(url.searchParams.get('maxStars')) || 5;
    const name = (id) => db.users.find((x) => x.id === id)?.name || 'محذوف';
    const list = db.reviews
      .filter((r) => r.stars <= maxStars)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 300)
      .map((r) => ({ ...r, authorName: name(r.authorId), craftsmanName: name(r.craftsmanId), authorBlocked: isBlocked(r.authorId) }));
    return send(res, 200, list);
  }
  if ((m = p.match(/^\/api\/admin\/reviews\/([a-f0-9]+)$/)) && M === 'DELETE') {
    if (!db.reviews.some((r) => r.id === m[1])) throw fail(404, 'التقييم مش موجود');
    db.reviews = db.reviews.filter((r) => r.id !== m[1]); save();
    return send(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/admin\/works\/([a-f0-9]+)\/([a-f0-9]+)$/)) && M === 'DELETE') {
    const u = findUser(m[1]); const works = u.profile?.works || [];
    const w = works.find((x) => x.id === m[2]);
    if (!w) throw fail(404, 'الشغلانة مش موجودة');
    u.profile.works = works.filter((x) => x.id !== w.id); deleteWorkImage(w); save();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/backup' && M === 'GET') {
    const day = new Date().toISOString().slice(0, 10);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="sanay3y-backup-${day}.json"`,
    });
    return res.end(JSON.stringify({ ...db, sessions: {} }, null, 2));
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
