// عاوز صنايعي — الواجهة
const SUPPORT_NUMBER = '01555052461';
const ICONS = {
  'سباك': '🚰', 'كهربائي': '💡', 'نجار': '🪚', 'نقاش': '🖌️', 'محارة': '🧱', 'سيراميك وبلاط': '🔲',
  'حداد': '⚒️', 'ألوميتال': '🪟', 'تكييف وتبريد': '❄️', 'فني غسالات وثلاجات': '🧺', 'فني ستالايت': '📡',
  'جبس بورد': '🏗️', 'رخام': '🪨', 'زجاج ومرايات': '🪞', 'عزل أسطح': '🏠', 'تنجيد': '🛋️', 'نقل عفش': '🚚',
  'تنظيف': '🧽', 'فني كاميرات مراقبة': '📹', 'فني سخانات': '🔥', 'مبيدات ومكافحة حشرات': '🪳',
};
const SOCIALS = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب' };

const $app = document.getElementById('app');
let me = null;
let crafts = [];
let selectedCraft = '';
let meta = { governorates: [], activeGovernorates: [], areas: {} };
const filters = { gov: '', area: '', minRating: '', minContacts: '', sort: 'rating' };
const SORTS = { rating: 'الأعلى تقييمًا', contacts: 'الأكثر اتصالات', reviews: 'الأكثر تقييمات', newest: 'الأحدث اشتراكًا' };
const place = (c) => [c.city, c.governorate].filter(Boolean).join(' - ');

// ---------- أدوات ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '');
const stars = (n) => {
  const full = Math.round(n);
  return `<span class="stars" aria-label="${n} من 5">${'★'.repeat(full)}<span class="off">${'★'.repeat(5 - full)}</span></span>`;
};
const badge = (c) => (c.verified ? ' <span class="verified" title="الإدارة راجعت بيانات الصنايعي ده">✔ موثّق</span>' : '');
const fmtDate = (t) => new Date(t).toLocaleDateString('ar-EG');
const initial = (name) => esc((name || '؟').trim().charAt(0));
const waLink = (num) => `https://wa.me/${num.replace(/^0/, '20').replace(/^\+/, '')}`;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'حصل خطأ');
  return data;
}
function toast(msg, isErr = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast' + (isErr ? ' err' : ''); t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 2800);
}
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }

// تصغير الصورة قبل الرفع
function resizeImage(file, max = 1200) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('الصورة مش مقروءة'));
    img.src = URL.createObjectURL(file);
  });
}

// ---------- القائمة العلوية ----------
function renderNav() {
  const route = location.hash || '#/';
  const link = (href, text, cls = '') => `<a href="${href}" class="${cls} ${route === href ? 'active' : ''}">${text}</a>`;
  let html = link('#/', 'دوّر على صنايعي', 'nav-search') + link('#/help', '❓ الشرح');
  if (me) {
    if (me.role === 'craftsman') html += link('#/profile', 'ملفي');
    if (me.isAdmin) html += link('#/admin', '🛡️ الأدمن');
    html += `<button id="logout">خروج</button>`;
  } else {
    html += link('#/login', 'دخول') + link('#/register', 'حساب جديد');
  }
  const nav = document.getElementById('nav');
  nav.innerHTML = html;
  nav.querySelector('#logout')?.addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST' }); me = null; location.hash = '#/login';
  });
}

// ---------- تسجيل الدخول ----------
function viewLogin() {
  $app.innerHTML = `
    <div class="card auth">
      <h1 class="center">أهلًا بيك 👋</h1>
      <p class="muted center">سجّل دخولك عشان تقدر تقيّم الصنايعية أو تعدّل ملفك</p>
      <form id="f">
        <label>رقم الموبايل</label><input name="phone" inputmode="tel" required>
        <label>كلمة السر</label><input name="password" type="password" required>
        <button class="btn block">دخول</button>
        <div class="error" id="err"></div>
      </form>
      <p class="center">معندكش حساب؟ <a href="#/register">اعمل حساب جديد</a></p>
    </div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    try {
      me = await api('/api/login', { method: 'POST', body: formData(e.target) });
      location.hash = me.role === 'craftsman' ? '#/profile' : '#/';
    } catch (err) { document.getElementById('err').textContent = err.message; }
  };
}

function viewRegister() {
  $app.innerHTML = `
    <div class="card auth">
      <h1 class="center">حساب جديد</h1>
      <form id="f">
        <div class="role-toggle">
          <input type="radio" name="role" id="r1" value="customer" checked>
          <label for="r1"><span>🏠</span>بدوّر على صنايعي</label>
          <input type="radio" name="role" id="r2" value="craftsman">
          <label for="r2"><span>🛠️</span>أنا صنايعي</label>
        </div>
        <label>الاسم</label><input name="name" required>
        <label>رقم الموبايل</label><input name="phone" inputmode="tel" required>
        <label>كلمة السر</label><input name="password" type="password" minlength="6" required>
        <button class="btn block">تسجيل</button>
        <div class="error" id="err"></div>
      </form>
      <p class="center">عندك حساب؟ <a href="#/login">سجّل دخول</a></p>
    </div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    try {
      me = await api('/api/register', { method: 'POST', body: formData(e.target) });
      toast('تم التسجيل بنجاح 🎉');
      location.hash = me.role === 'craftsman' ? '#/profile' : '#/';
    } catch (err) { document.getElementById('err').textContent = err.message; }
  };
}

// ---------- البحث عن صنايعي ----------
async function viewSearch() {
  [crafts, meta] = await Promise.all([api('/api/crafts'), api('/api/meta')]);
  $app.innerHTML = `
    ${tipDismissed() ? '' : `<div class="tip" id="tip">
      <span>👋 أول مرة تستخدم البرنامج؟ <a href="#/help">شوف الشرح في دقيقة</a></span>
      <button id="tipClose" aria-label="إخفاء">✕</button></div>`}
    <div class="hero">
      <h1>عاوز صنايعي إيه النهارده؟</h1>
      <p class="muted">اسحب واختار الصنعة اللي محتاجها، وهيظهرلك كل الصنايعية المشتركين</p>
      <div class="search-box"><input id="q" placeholder="🔎 دوّر بالاسم أو المنطقة..."></div>
    </div>
    <div class="crafts" id="crafts">
      <button class="craft ${selectedCraft ? '' : 'active'}" data-craft=""><span class="ico">🧰</span>الكل</button>
      ${crafts.map((c) => `
        <button class="craft ${selectedCraft === c.name ? 'active' : ''}" data-craft="${esc(c.name)}">
          <span class="ico">${ICONS[c.name] || '🔧'}</span>${esc(c.name)}<span class="cnt">${c.count} صنايعي</span>
        </button>`).join('')}
    </div>
    <div class="filters card">
      <div class="filters-grid">
        <div><label for="fGov">المحافظة</label>
          <select id="fGov"><option value="">كل المحافظات</option>
            ${meta.activeGovernorates.map((g) => `<option value="${esc(g.name)}" ${filters.gov === g.name ? 'selected' : ''}>${esc(g.name)} (${g.count})</option>`).join('')}
          </select></div>
        <div><label for="fArea">المنطقة</label><select id="fArea"></select></div>
        <div><label for="fRating">التقييم</label>
          <select id="fRating">
            ${[['', 'أي تقييم'], ['3', '★ 3 فأكثر'], ['4', '★ 4 فأكثر'], ['4.5', '★ 4.5 فأكثر']].map(([v, t]) => `<option value="${v}" ${filters.minRating === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div>
        <div><label for="fContacts">عدد الاتصالات</label>
          <select id="fContacts">
            ${[['', 'أي عدد'], ['5', '5 اتصالات فأكثر'], ['20', '20 اتصال فأكثر'], ['50', '50 اتصال فأكثر'], ['100', '100 اتصال فأكثر']].map(([v, t]) => `<option value="${v}" ${filters.minContacts === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div>
        <div><label for="fSort">ترتيب حسب</label>
          <select id="fSort">${Object.entries(SORTS).map(([v, t]) => `<option value="${v}" ${filters.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      </div>
      <button class="btn ghost small" id="fReset" hidden>✖ مسح الفلاتر</button>
    </div>
    <div id="results"></div>`;

  document.getElementById('tipClose')?.addEventListener('click', () => {
    try { localStorage.setItem('tipDismissed', '1'); } catch {}
    document.getElementById('tip').remove();
  });
  const fillAreas = () => {
    const areas = filters.gov ? meta.areas[filters.gov] || [] : [];
    if (!areas.includes(filters.area)) filters.area = '';
    const sel = document.getElementById('fArea');
    sel.disabled = !filters.gov;
    sel.innerHTML = `<option value="">${filters.gov ? 'كل المناطق' : 'اختار المحافظة الأول'}</option>` +
      areas.map((a) => `<option ${filters.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('');
  };
  fillAreas();
  const bind = (elId, key) => { document.getElementById(elId).onchange = (e) => { filters[key] = e.target.value; if (key === 'gov') fillAreas(); load(); }; };
  bind('fGov', 'gov'); bind('fArea', 'area'); bind('fRating', 'minRating'); bind('fContacts', 'minContacts'); bind('fSort', 'sort');
  document.getElementById('fReset').onclick = () => {
    Object.assign(filters, { gov: '', area: '', minRating: '', minContacts: '', sort: 'rating' });
    viewSearch();
  };

  const load = async () => {
    const q = document.getElementById('q').value;
    const params = new URLSearchParams({ craft: selectedCraft, q, ...filters });
    document.getElementById('fReset').hidden = !(filters.gov || filters.minRating || filters.minContacts || filters.sort !== 'rating');
    const list = await api('/api/craftsmen?' + params);
    document.getElementById('results').innerHTML = list.length ? `
      <p class="muted">${list.length} صنايعي ${selectedCraft ? '— ' + esc(selectedCraft) : ''}</p>
      <div class="list">${list.map((c) => `
        <a class="person" href="#/c/${c.id}">
          <div class="avatar" ${c.photo ? `style="background-image:url('${esc(c.photo)}')"` : ''}>${c.photo ? '' : initial(c.name)}</div>
          <div>
            <h3>${esc(c.name)}${badge(c)}</h3>
            <span class="tag">${esc(c.craft)}</span> ${place(c) ? `<span class="muted">📍 ${esc(place(c))}</span>` : ''}
            <div>${stars(c.avg)} <b>${c.avg || ''}</b> <span class="muted">(${c.count} تقييم) • 📞 ${c.contacts} اتصال</span></div>
          </div>
        </a>`).join('')}</div>`
      : `<div class="empty card">مفيش صنايعية بالمواصفات دي 🙁<br>جرّب تغيّر الفلاتر، ولو إنت صنايعي <a href="#/register">سجّل دلوقتي</a></div>`;
  };

  document.getElementById('crafts').onclick = (e) => {
    const b = e.target.closest('.craft'); if (!b) return;
    selectedCraft = b.dataset.craft;
    document.querySelectorAll('.craft').forEach((x) => x.classList.toggle('active', x === b));
    load();
  };
  let t; document.getElementById('q').oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  document.querySelector('.craft.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  load();
}

// ---------- صفحة الصنايعي ----------
async function viewCraftsman(id) {
  const c = await api('/api/craftsmen/' + id);
  const socials = Object.entries(c.socials || {}).filter(([, v]) => safeUrl(v));
  const myReview = me && c.reviews.find((r) => r.authorId === me.id);
  $app.innerHTML = `
    <p><a href="#/">→ رجوع للقايمة</a></p>
    ${me?.isAdmin ? `<div class="admin-bar">
      <b>🛡️ أدوات الأدمن</b>${c.blocked ? ' <span class="pill red">موقوف — مش ظاهر للناس</span>' : ''}
      <button class="btn small ghost" data-act="verify">${c.verified ? 'إلغاء التوثيق' : '✔ توثيق'}</button>
      <button class="btn small ${c.blocked ? '' : 'danger'}" data-act="block">${c.blocked ? 'تفعيل الحساب' : '⛔ إيقاف الحساب'}</button>
    </div>` : ''}
    <div class="card">
      <div class="profile-head">
        <div class="avatar big">${initial(c.name)}</div>
        <div>
          <h1>${esc(c.name)}${badge(c)}</h1>
          <span class="tag">${ICONS[c.craft] || '🔧'} ${esc(c.craft)}</span>
          ${place(c) ? `<span class="muted"> 📍 ${esc(place(c))}</span>` : ''}
          ${c.experience ? `<span class="muted"> • خبرة ${esc(c.experience)} سنة</span>` : ''}
          <div>${stars(c.avg)} <b>${c.avg || '-'}</b> <span class="muted">(${c.count} تقييم) • 📞 <span id="cCount">${c.contacts}</span> اتصال</span></div>
        </div>
      </div>
      ${c.bio ? `<p class="section">${esc(c.bio)}</p>` : ''}

      <div class="section" id="contactArea">
        <button class="btn block" id="showContact">📞 اعرض بيانات التواصل</button>
      </div>
    </div>

    ${c.works.length ? `
    <div class="card section">
      <h2>🧱 أعمال سابقة</h2>
      <div class="works">${c.works.map((w) => `
        <div class="work">
          ${w.image ? `<img src="${esc(w.image)}" alt="${esc(w.title)}" loading="lazy">` : ''}
          <div class="body"><h4>${esc(w.title)}</h4>
            ${w.description ? `<div class="muted">${esc(w.description)}</div>` : ''}
            ${safeUrl(w.link) ? `<a href="${safeUrl(w.link)}" target="_blank" rel="noopener">شوف الشغل على السوشيال ↗</a>` : ''}
            ${me?.isAdmin ? `<div><button class="btn danger small" data-del-work="${w.id}">🗑️ حذف (أدمن)</button></div>` : ''}
          </div>
        </div>`).join('')}</div>
    </div>` : ''}

    <div class="card section">
      <h2>⭐ التقييمات والتعليقات</h2>
      ${me ? (me.id === c.id ? '<p class="muted">مينفعش تقيّم نفسك 🙂</p>' : `
        <form id="rf">
          <label>${myReview ? 'عدّل تقييمك' : 'قيّم الصنايعي'}</label>
          <div class="star-input">
            ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="stars" id="s${n}" value="${n}" ${myReview?.stars === n ? 'checked' : ''}><label for="s${n}" title="${n}">★</label>`).join('')}
          </div>
          <label>تعليقك على الخدمة (كانت كويسة ولا وحشة؟)</label>
          <textarea name="comment" placeholder="احكي تجربتك مع الصنايعي...">${esc(myReview?.comment || '')}</textarea>
          <button class="btn">نشر التقييم</button>
          <div class="error" id="rerr"></div>
        </form>`) : `<p><a href="#/login">سجّل دخول</a> عشان تقدر تقيّم وتعلّق</p>`}
      <div class="section">
        ${c.reviews.length ? c.reviews.map((r) => `
          <div class="review">
            <b>${esc(r.authorName)}</b> ${stars(r.stars)}
            <span class="muted"> • ${new Date(r.createdAt).toLocaleDateString('ar-EG')}</span>
            ${r.comment ? `<div>${esc(r.comment)}</div>` : ''}
            ${me?.isAdmin ? `<button class="btn danger small" data-del-review="${r.id}">🗑️ حذف التقييم</button>` : ''}
          </div>`).join('') : '<p class="muted">لسه مفيش تقييمات، كن أول واحد يقيّم</p>'}
      </div>
    </div>`;

  document.getElementById('showContact').onclick = () => {
    api(`/api/craftsmen/${c.id}/contact`, { method: 'POST' })
      .then((r) => { document.getElementById('cCount').textContent = r.contacts; }).catch(() => {});
    const wa = c.whatsapp || c.phone;
    document.getElementById('contactArea').innerHTML = `
      <h2>📞 بيانات التواصل</h2>
      <div><b>الموبايل:</b> <span dir="ltr">${esc(c.phone)}</span></div>
      <div class="contacts">
        <a class="btn" href="tel:${esc(c.phone)}">📞 اتصل</a>
        <a class="btn wa" href="${waLink(wa)}" target="_blank" rel="noopener">💬 واتساب</a>
      </div>
      ${socials.length ? `<div class="socials">${socials.map(([k, v]) => `<a href="${safeUrl(v)}" target="_blank" rel="noopener">${SOCIALS[k] || k} ↗</a>`).join('')}</div>` : ''}
      <div class="support">
        <div>❤️ <b>لو عجبك البرنامج ادعمه للتطوير</b></div>
        <div class="muted">للتحويل إنستاباي</div>
        <div class="num">${SUPPORT_NUMBER}</div>
        <div><button class="btn ghost small" id="copy">انسخ الرقم</button></div>
      </div>`;
    document.getElementById('copy').onclick = () =>
      navigator.clipboard.writeText(SUPPORT_NUMBER).then(() => toast('تم نسخ الرقم، شكرًا لدعمك ❤️'));
  };

  if (me?.isAdmin) {
    $app.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      try {
        if (t.dataset.act === 'verify') await api('/api/admin/users/' + c.id, { method: 'PATCH', body: { verified: !c.verified } });
        else if (t.dataset.act === 'block') {
          if (!c.blocked && !confirm(`إيقاف حساب ${c.name}؟ مش هيقدر يدخل ومش هيظهر في البحث.`)) return;
          await api('/api/admin/users/' + c.id, { method: 'PATCH', body: { blocked: !c.blocked } });
        } else if (t.dataset.delWork) {
          if (!confirm('حذف الشغلانة دي نهائيًا؟')) return;
          await api(`/api/admin/works/${c.id}/${t.dataset.delWork}`, { method: 'DELETE' });
        } else if (t.dataset.delReview) {
          if (!confirm('حذف التقييم ده نهائيًا؟')) return;
          await api('/api/admin/reviews/' + t.dataset.delReview, { method: 'DELETE' });
        } else return;
        toast('تم ✅'); viewCraftsman(c.id);
      } catch (err) { toast(err.message, true); }
    };
  }

  const rf = document.getElementById('rf');
  if (rf) rf.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(rf);
    if (!d.stars) { document.getElementById('rerr').textContent = 'اختار عدد النجوم'; return; }
    try {
      await api(`/api/craftsmen/${c.id}/reviews`, { method: 'POST', body: d });
      toast('شكرًا على تقييمك ⭐');
      viewCraftsman(c.id);
    } catch (err) { document.getElementById('rerr').textContent = err.message; }
  };
}

// ---------- ملف الصنايعي (تسجيل بياناته) ----------
async function viewProfile() {
  if (!me) { location.hash = '#/login'; return; }
  if (me.role !== 'craftsman') { location.hash = '#/'; return; }
  const [mine, m2] = await Promise.all([api('/api/me'), api('/api/meta')]);
  const p = mine.profile; meta = m2;
  const s = p.socials || {};
  $app.innerHTML = `
    <div class="card">
      <h1>🛠️ بياناتي كصنايعي</h1>
      <p class="muted">كمّل بياناتك عشان تظهر للناس اللي بتدوّر على صنعتك ${p.craft ? `— <a href="#/c/${p.id}">شوف صفحتك زي ما الناس بتشوفها</a>` : ''}</p>
      <form id="pf">
        <div class="row">
          <div><label>الاسم</label><input name="name" value="${esc(p.name)}" required></div>
          <div><label>المهنة</label>
            <select name="craft" required>
              <option value="">— اختار مهنتك —</option>
              ${crafts.map((c) => `<option ${p.craft === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></div>
        </div>
        <div class="row">
          <div><label>المحافظة</label>
            <select name="governorate" required>
              <option value="">— اختار المحافظة —</option>
              ${meta.governorates.map((g) => `<option ${p.governorate === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select></div>
          <div><label>المنطقة / الحي</label><input name="city" value="${esc(p.city)}" placeholder="مثلًا: مدينة نصر"></div>
        </div>
        <div class="row">
          <div><label>سنين الخبرة</label><input name="experience" inputmode="numeric" value="${esc(p.experience)}"></div>
          <div><label>عدد الناس اللي طلبت بياناتك</label><input value="📞 ${p.contacts} اتصال" disabled></div>
        </div>
        <label>رقم الواتساب</label><input name="whatsapp" inputmode="tel" value="${esc(p.whatsapp)}">
        <label>نبذة عنك وعن شغلك</label><textarea name="bio">${esc(p.bio)}</textarea>

        <h3 class="section">🔗 لينكات السوشيال ميديا (لأعمالك السابقة)</h3>
        <div class="row">
          ${Object.entries(SOCIALS).map(([k, label]) => `<div><label>${label}</label><input name="s_${k}" dir="ltr" value="${esc(s[k])}" placeholder="https://..."></div>`).join('')}
        </div>
        <button class="btn block">حفظ البيانات</button>
        <div class="error" id="perr"></div>
      </form>
    </div>

    <div class="card section">
      <h2>🧱 أعمالي السابقة</h2>
      <form id="wf">
        <div class="row">
          <div><label>عنوان الشغلانة</label><input name="title" placeholder="مثلًا: تشطيب حمام كامل" required></div>
          <div><label>صورة (اختياري)</label><input name="image" type="file" accept="image/*"></div>
        </div>
        <label>لينك الشغلانة على السوشيال (اختياري)</label><input name="link" dir="ltr" placeholder="https://...">
        <label>وصف (اختياري)</label><textarea name="description"></textarea>
        <button class="btn">➕ أضف الشغلانة</button>
        <div class="error" id="werr"></div>
      </form>
      <div class="works section" id="works"></div>
    </div>`;

  const renderWorks = (works) => {
    document.getElementById('works').innerHTML = works.length ? works.map((w) => `
      <div class="work">
        ${w.image ? `<img src="${esc(w.image)}" alt="">` : ''}
        <div class="body"><h4>${esc(w.title)}</h4>
          ${w.description ? `<div class="muted">${esc(w.description)}</div>` : ''}
          <button class="btn danger small" data-del="${w.id}">حذف</button>
        </div>
      </div>`).join('') : '<p class="muted">لسه مضفتش أعمال سابقة</p>';
  };
  renderWorks(p.works);

  document.getElementById('pf').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const socials = {}; Object.keys(SOCIALS).forEach((k) => { socials[k] = d['s_' + k]; });
    try {
      const res = await api('/api/profile', { method: 'PUT', body: { ...d, socials } });
      me.name = res.name; renderNav();
      toast('تم حفظ بياناتك ✅');
    } catch (err) { document.getElementById('perr').textContent = err.message; }
  };
  document.getElementById('wf').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target; const d = formData(form);
    const btn = form.querySelector('button'); btn.disabled = true;
    try {
      const file = form.image.files[0];
      const image = file ? await resizeImage(file) : null;
      const res = await api('/api/works', { method: 'POST', body: { title: d.title, description: d.description, link: d.link, image } });
      form.reset(); renderWorks(res.works); toast('تمت إضافة الشغلانة ✅');
      document.getElementById('werr').textContent = '';
    } catch (err) { document.getElementById('werr').textContent = err.message; }
    btn.disabled = false;
  };
  document.getElementById('works').onclick = async (e) => {
    const id = e.target.dataset.del; if (!id || !confirm('متأكد إنك عاوز تحذف الشغلانة دي؟')) return;
    const res = await api('/api/works/' + id, { method: 'DELETE' }); renderWorks(res.works);
  };
}

// ---------- صفحة الشرح ----------
function tipDismissed() { try { return localStorage.getItem('tipDismissed') === '1'; } catch { return false; } }

function viewHelp() {
  const steps = (items) => `<ol class="steps">${items.map(([t, d]) => `<li><b>${t}</b><div class="muted">${d}</div></li>`).join('')}</ol>`;
  $app.innerHTML = `
    <div class="hero">
      <h1>❓ إزاي تستخدم "عاوز صنايعي"</h1>
      <p class="muted">البرنامج بيوصّلك بصنايعية شاطرين في منطقتك، وبيدّي للصنايعي مكان يعرض فيه شغله.</p>
      <div class="help-tabs" role="tablist">
        <button class="craft active" data-tab="customer" role="tab"><span class="ico">🏠</span>بدوّر على صنايعي</button>
        <button class="craft" data-tab="craftsman" role="tab"><span class="ico">🛠️</span>أنا صنايعي</button>
        <button class="craft" data-tab="faq" role="tab"><span class="ico">💬</span>أسئلة شائعة</button>
      </div>
    </div>

    <section class="card help-panel" data-panel="customer">
      <h2>🏠 لو بتدوّر على صنايعي</h2>
      ${steps([
        ['افتح صفحة البحث', 'مش محتاج حساب عشان تدوّر وتشوف بيانات الصنايعية.'],
        ['اختار الصنعة', 'اسحب شريط المهن بالعرض ودوس على اللي محتاجها، أو "الكل" عشان تشوف الكل.'],
        ['صفّي النتايج', 'اختار المحافظة والمنطقة، وأقل تقييم، وعدد الاتصالات، ورتّب حسب الأعلى تقييمًا أو الأكثر اتصالات. وتقدر تكتب اسم أو منطقة في خانة البحث.'],
        ['افتح صفحة الصنايعي', 'هتلاقي نبذة عنه، وخبرته، وتقييمه، وصور أعماله السابقة.'],
        ['دوس "📞 اعرض بيانات التواصل"', 'هيظهرلك رقمه وزرار اتصال وزرار واتساب ولينكات صفحاته على السوشيال.'],
        ['قيّمه بعد الشغل', 'اعمل حساب "بدوّر على صنايعي"، وارجع لصفحته، واختار من 1 لـ 5 نجوم واكتب رأيك في الخدمة. لو قيّمته تاني هيتعدّل تقييمك القديم.'],
      ])}
      <a class="btn" href="#/">🔎 ابدأ دوّر دلوقتي</a>
    </section>

    <section class="card help-panel" data-panel="craftsman" hidden>
      <h2>🛠️ لو إنت صنايعي</h2>
      ${steps([
        ['اعمل حساب', 'دوس "حساب جديد" واختار "أنا صنايعي"، واكتب اسمك ورقم موبايلك وكلمة سر 6 حروف على الأقل.'],
        ['كمّل بياناتك في "ملفي"', 'اختار <b>المهنة</b> و<b>المحافظة</b> (من غيرهم مش هتظهر في البحث)، واكتب منطقتك وسنين خبرتك ورقم الواتساب ونبذة عن شغلك.'],
        ['حط لينكات السوشيال', 'فيسبوك وإنستجرام وتيك توك ويوتيوب، عشان الناس تشوف شغلك السابق.'],
        ['ضيف أعمالك السابقة', 'لكل شغلانة: عنوان، وصورة، ولينك، ووصف. كل ما تضيف شغل أكتر، الناس هتثق فيك أكتر.'],
        ['احفظ واتفرج على صفحتك', 'دوس "حفظ البيانات"، وبعدها افتح لينك صفحتك عشان تشوفها زي ما الناس بتشوفها، وتعرف عدد اللي طلبوا بياناتك.'],
      ])}
      ${me ? (me.role === 'craftsman' ? '<a class="btn" href="#/profile">🛠️ روح لملفي</a>' : '') : '<a class="btn" href="#/register">✍️ سجّل كصنايعي</a>'}
    </section>

    <section class="card help-panel" data-panel="faq" hidden>
      <h2>💬 أسئلة شائعة</h2>
      <details><summary>هل البرنامج بفلوس؟</summary><p>لا، البرنامج مجاني للصنايعية وللناس اللي بتدوّر. ولو عجبك تقدر تدعمه للتطوير.</p></details>
      <details><summary>"عدد الاتصالات" معناه إيه؟</summary><p>عدد الناس اللي فتحت بيانات تواصل الصنايعي. بيتحسب مرة واحدة لكل زائر في اليوم، والصنايعي مش بيتحسب لنفسه.</p></details>
      <details><summary>التقييم بيتحسب إزاي؟</summary><p>متوسط النجوم اللي الناس إدتها للصنايعي. كل مستخدم له تقييم واحد بس لكل صنايعي ويقدر يعدّله.</p></details>
      <details><summary>أنا صنايعي ومش لاقي نفسي في البحث؟</summary><p>اتأكد إنك اخترت المهنة والمحافظة في "ملفي" ودوست "حفظ البيانات".</p></details>
      <details><summary>ينفع أقيّم من غير حساب؟</summary><p>لا، لازم حساب عشان التقييمات تبقى حقيقية. البحث وبيانات التواصل متاحين من غير حساب.</p></details>
      <details><summary>البرنامج مسؤول عن الشغل أو الأسعار؟</summary><p>البرنامج بيوصّلك بالصنايعي بس. الاتفاق على الشغل والسعر بيكون بينك وبينه مباشرة، فاتفق كويس قبل ما تبدأ، واقرا التقييمات.</p></details>
    </section>

    <div class="support">
      <div>❤️ <b>لو عجبك البرنامج ادعمه للتطوير</b></div>
      <div class="muted">للتحويل إنستاباي</div>
      <div class="num">${SUPPORT_NUMBER}</div>
      <div><button class="btn ghost small" id="copy">انسخ الرقم</button></div>
    </div>`;

  const tabs = $app.querySelectorAll('.help-tabs .craft');
  tabs.forEach((b) => b.addEventListener('click', () => {
    tabs.forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b); });
    $app.querySelectorAll('.help-panel').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.tab; });
  }));
  if (me?.role === 'craftsman') tabs[1].click();
  document.getElementById('copy').onclick = () =>
    navigator.clipboard.writeText(SUPPORT_NUMBER).then(() => toast('تم نسخ الرقم، شكرًا لدعمك ❤️'));
}

// ---------- لوحة تحكم الأدمن ----------
let adminTab = 'stats';
const adminState = { q: '', filter: '', maxStars: '5' };

async function viewAdmin() {
  if (!me?.isAdmin) { location.hash = '#/'; return; }
  $app.onclick = null;
  $app.innerHTML = `
    <div class="hero">
      <h1>🛡️ لوحة تحكم الأدمن</h1>
      <div class="help-tabs" role="tablist">
        ${[['stats', '📊', 'الإحصائيات'], ['users', '👥', 'المستخدمين'], ['reviews', '⭐', 'التقييمات']].map(([k, i, t]) =>
          `<button class="craft ${adminTab === k ? 'active' : ''}" data-tab="${k}" role="tab"><span class="ico">${i}</span>${t}</button>`).join('')}
      </div>
    </div>
    <div id="adminBody"></div>`;
  $app.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { adminTab = b.dataset.tab; viewAdmin(); }; });
  const body = document.getElementById('adminBody');
  if (adminTab === 'stats') return adminStats(body);
  if (adminTab === 'users') return adminUsers(body);
  return adminReviews(body);
}

async function adminStats(body) {
  const s = await api('/api/admin/stats');
  const tile = (n, t, sub = '') => `<div class="stat"><div class="n">${n}</div><div>${t}</div>${sub ? `<div class="muted small-t">${sub}</div>` : ''}</div>`;
  const bars = (rows) => {
    if (!rows.length) return '<p class="muted">لسه مفيش بيانات</p>';
    const max = rows[0].count;
    return rows.map((r) => `<div class="bar-row"><span>${esc(r.name)}</span><div class="bar"><i style="width:${(r.count / max) * 100}%"></i></div><b>${r.count}</b></div>`).join('');
  };
  body.innerHTML = `
    <div class="stats">
      ${tile(s.users, 'مستخدم', `${s.newThisWeek} جديد الأسبوع ده`)}
      ${tile(s.craftsmen, 'صنايعي', s.craftsmenIncomplete ? `${s.craftsmenIncomplete} لسه مكمّلوش بياناتهم` : '')}
      ${tile(s.customers, 'بيدوّر على صنايعي')}
      ${tile(s.reviews, 'تقييم', `${s.reviewsThisWeek} الأسبوع ده`)}
      ${tile(s.contacts, 'طلب تواصل')}
      ${tile(s.blocked, 'حساب موقوف')}
    </div>
    <div class="row section">
      <div class="card"><h3>🧰 الصنايعية حسب المهنة</h3>${bars(s.byCraft)}</div>
      <div class="card"><h3>📍 الصنايعية حسب المحافظة</h3>${bars(s.byGovernorate)}</div>
    </div>
    <div class="card section">
      <h3>💾 نسخة احتياطية</h3>
      <p class="muted">بتنزّل ملف فيه كل الحسابات والتقييمات (من غير الصور). احتفظ بيه في مكان آمن لأن فيه أرقام موبايلات الناس.</p>
      <a class="btn" href="/api/admin/backup" download>⬇️ نزّل نسخة احتياطية</a>
    </div>`;
}

async function adminUsers(body) {
  body.innerHTML = `
    <div class="filters card">
      <div class="filters-grid">
        <div><label for="aq">بحث</label><input id="aq" value="${esc(adminState.q)}" placeholder="اسم، موبايل، مهنة، منطقة..."></div>
        <div><label for="af">عرض</label><select id="af">
          ${[['', 'الكل'], ['craftsman', 'الصنايعية'], ['customer', 'اللي بيدوّروا'], ['unverified', 'صنايعية مش موثّقين'], ['verified', 'الموثّقين'], ['blocked', 'الموقوفين']]
            .map(([v, t]) => `<option value="${v}" ${adminState.filter === v ? 'selected' : ''}>${t}</option>`).join('')}
        </select></div>
      </div>
    </div>
    <div id="ulist"></div>`;
  const load = async () => {
    const list = await api(`/api/admin/users?q=${encodeURIComponent(adminState.q)}&filter=${adminState.filter}`);
    document.getElementById('ulist').innerHTML = `<p class="muted">${list.length} مستخدم</p>` + (list.map((u) => `
      <div class="admin-row ${u.blocked ? 'is-blocked' : ''}">
        <div class="who">
          <b>${esc(u.name)}</b>${badge(u)}
          ${u.isAdmin ? '<span class="pill">أدمن</span>' : ''}${u.blocked ? '<span class="pill red">موقوف</span>' : ''}
          <div class="muted"><span dir="ltr">${esc(u.phone)}</span> • ${u.role === 'craftsman' ? '🛠️ صنايعي' : '🏠 بيدوّر'} • اشترك ${fmtDate(u.createdAt)}</div>
          ${u.role === 'craftsman' ? `<div class="muted">${u.craft ? esc(u.craft) : '<span class="warn">من غير مهنة</span>'} • ${esc([u.city, u.governorate].filter(Boolean).join(' - ') || 'من غير محافظة')}
            • ${stars(u.avg)} ${u.avg || ''} (${u.count}) • 📞 ${u.contacts} • 🧱 ${u.works} شغلانة</div>`
            : `<div class="muted">كتب ${u.reviewsWritten} تقييم</div>`}
        </div>
        ${u.isAdmin ? '' : `<div class="actions">
          ${u.role === 'craftsman' ? `<a class="btn small ghost" href="#/c/${u.id}">الصفحة</a>
            <button class="btn small ghost" data-verify="${u.id}" data-v="${u.verified ? 0 : 1}">${u.verified ? 'إلغاء التوثيق' : '✔ توثيق'}</button>` : ''}
          <button class="btn small ${u.blocked ? '' : 'danger'}" data-block="${u.id}" data-v="${u.blocked ? 0 : 1}">${u.blocked ? 'تفعيل' : '⛔ إيقاف'}</button>
          <button class="btn small ghost" data-pass="${u.id}">🔑 كلمة سر</button>
          <button class="btn small danger" data-del="${u.id}" data-name="${esc(u.name)}">🗑️ حذف</button>
        </div>`}
      </div>`).join('') || '<div class="card empty">مفيش نتايج</div>');
  };
  let t; document.getElementById('aq').oninput = (e) => { adminState.q = e.target.value; clearTimeout(t); t = setTimeout(load, 250); };
  document.getElementById('af').onchange = (e) => { adminState.filter = e.target.value; load(); };
  document.getElementById('ulist').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.verify) await api('/api/admin/users/' + b.dataset.verify, { method: 'PATCH', body: { verified: b.dataset.v === '1' } });
      else if (b.dataset.block) {
        if (b.dataset.v === '1' && !confirm('إيقاف الحساب ده؟ مش هيقدر يدخل، ومش هيظهر في البحث، وتقييماته مش هتتحسب.')) return;
        await api('/api/admin/users/' + b.dataset.block, { method: 'PATCH', body: { blocked: b.dataset.v === '1' } });
      } else if (b.dataset.pass) {
        const pw = prompt('اكتب كلمة السر الجديدة (6 حروف على الأقل) وابعتها لصاحب الحساب:');
        if (!pw) return;
        await api(`/api/admin/users/${b.dataset.pass}/password`, { method: 'POST', body: { password: pw } });
      } else if (b.dataset.del) {
        if (!confirm(`حذف حساب "${b.dataset.name}" نهائيًا؟ هيتمسح معاه أعماله وكل التقييمات اللي كتبها أو اتكتبت عنه. مينفعش يرجع.`)) return;
        await api('/api/admin/users/' + b.dataset.del, { method: 'DELETE' });
      } else return;
      toast('تم ✅'); load();
    } catch (err) { toast(err.message, true); }
  };
  load();
}

async function adminReviews(body) {
  body.innerHTML = `
    <div class="filters card"><div class="filters-grid">
      <div><label for="ar">عرض</label><select id="ar">
        ${[['5', 'كل التقييمات'], ['2', 'السلبية بس (نجمتين أو أقل)']].map(([v, t]) => `<option value="${v}" ${adminState.maxStars === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></div>
    </div></div>
    <div id="rlist"></div>`;
  const load = async () => {
    const list = await api('/api/admin/reviews?maxStars=' + adminState.maxStars);
    document.getElementById('rlist').innerHTML = `<p class="muted">${list.length} تقييم (آخر 300)</p>` + (list.map((r) => `
      <div class="admin-row">
        <div class="who">
          <b>${esc(r.authorName)}</b>${r.authorBlocked ? ' <span class="pill red">موقوف</span>' : ''} ← <a href="#/c/${r.craftsmanId}">${esc(r.craftsmanName)}</a>
          <div>${stars(r.stars)} <span class="muted">• ${fmtDate(r.createdAt)}</span></div>
          ${r.comment ? `<div>${esc(r.comment)}</div>` : '<div class="muted">من غير تعليق</div>'}
        </div>
        <div class="actions"><button class="btn small danger" data-del="${r.id}">🗑️ حذف</button></div>
      </div>`).join('') || '<div class="card empty">مفيش تقييمات</div>');
  };
  document.getElementById('ar').onchange = (e) => { adminState.maxStars = e.target.value; load(); };
  document.getElementById('rlist').onclick = async (e) => {
    const b = e.target.closest('[data-del]'); if (!b || !confirm('حذف التقييم ده نهائيًا؟')) return;
    try { await api('/api/admin/reviews/' + b.dataset.del, { method: 'DELETE' }); toast('تم الحذف ✅'); load(); } catch (err) { toast(err.message, true); }
  };
  load();
}

// ---------- الموجّه ----------
async function router() {
  const h = location.hash || '#/';
  renderNav();
  $app.onclick = null;
  window.scrollTo(0, 0);
  try {
    if (!crafts.length) crafts = await api('/api/crafts');
    let m;
    if (h === '#/login') return viewLogin();
    if (h === '#/register') return viewRegister();
    if (h === '#/help') return viewHelp();
    if (h === '#/admin') return await viewAdmin();
    if (h === '#/profile') return await viewProfile();
    if ((m = h.match(/^#\/c\/([a-f0-9]+)$/))) return await viewCraftsman(m[1]);
    return await viewSearch();
  } catch (err) {
    $app.innerHTML = `<div class="card empty">${esc(err.message)}</div>`;
  }
}

window.addEventListener('hashchange', router);
api('/api/me').then((u) => { me = u; router(); });
