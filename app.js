const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const web = u => /^https?:\/\//i.test(u || '') ? u : '';
const THEMES = ['임팩트', '감성', '교훈', '철학', '개그'];
const SITES = [
  ['4kwallpapers.com', '4K Wallpapers', 'https://4kwallpapers.com/'],
  ['wallpapershome.com', 'WallpapersHome', 'https://wallpapershome.com/'],
  ['wallpaperflare.com', 'Wallpaper Flare', 'https://www.wallpaperflare.com/'],
  ['10wallpaper.com', '10wallpaper', 'https://www.10wallpaper.com/'],
  ['ogq.me', '그라폴리오', 'https://grafolio.ogq.me/backgrounds'],
  ['wallhaven.cc', 'Wallhaven'], ['unsplash.com', 'Unsplash'],
];
function siteOf(...list) {
  for (const u of list) {
    let h; try { h = new URL(u).hostname; } catch { continue; }
    const s = SITES.find(([d]) => h === d || h.endsWith('.' + d));
    return s ? s[1] : h.replace(/^www\./, '');
  }
  return '직접 담음';
}

/* ---------- 불러오기 ---------- */
const WH = window.WALLHAVEN || { updated: '', lists: [] };
const whItem = ([id, w, h, fav]) => {
  const p = id.slice(0, 2);
  return { key: 'w:' + id, site: 'Wallhaven', w, h, fav, thumb: `https://th.wallhaven.cc/${w > h ? 'lg' : 'orig'}/${p}/${id}.jpg`, page: 'https://wallhaven.cc/w/' + id };
};
const un = { key: LS.get('ukey', ''), q: '', order: 'latest', page: 0, list: [], end: false, busy: false, err: '' };
function unReset() { Object.assign(un, { page: 0, list: [], end: false, busy: false, err: '', run: (un.run || 0) + 1 }); }
async function unMore() {
  if (!un.key || un.busy || un.end || un.err) return;
  un.busy = true;
  const run = un.run, n = un.page + 1;
  const u = new URL('https://api.unsplash.com/' + (un.q ? 'search/photos' : 'topics/wallpapers/photos'));
  u.search = new URLSearchParams({ per_page: 30, page: n, content_filter: 'high', order_by: un.q ? 'relevant' : un.order, ...(un.q && { query: un.q }) });
  try {
    const r = await fetch(u, { headers: { Authorization: 'Client-ID ' + un.key, 'Accept-Version': 'v1' } });
    if (run !== un.run) return;
    if (r.status === 401) throw new Error('Unsplash 키가 맞지 않아요. 설정에서 다시 확인해 주세요.');
    if (r.status === 403 || r.status === 429) throw new Error('Unsplash의 시간당 50회 한도를 다 썼어요. 잠시 뒤 다시 시도해 주세요.');
    if (!r.ok) throw new Error('Unsplash 응답 오류 ' + r.status);
    const d = await r.json(), a = d.results || d;
    if (run !== un.run) return;
    un.page = n; un.end = a.length < 30;
    const ref = '?utm_source=wallpaper_bench&utm_medium=referral';
    const have = new Set(un.list.map(x => x.key));
    un.list.push(...a.map(p => ({ key: 'u:' + p.id, site: 'Unsplash', w: p.width, h: p.height, thumb: p.urls.small, full: p.urls.regular, page: p.links.html + ref, by: p.user.name, byUrl: p.user.links.html + ref })).filter(x => !have.has(x.key)));
  } catch (e) {
    if (run === un.run) un.err = e instanceof TypeError ? 'Unsplash에 연결하지 못했어요. 인터넷을 확인해 주세요.' : e.message;
  } finally {
    if (run === un.run) { un.busy = false; draw(); }
  }
}

/* ---------- 화면 ---------- */
let tab = 'all', shown = 60, list = [];
const f = Object.assign({ wh: 0, shape: '', site: '', theme: '', q: '' }, LS.get('filter', {}), { q: '' });
const saved = key => items.find(x => x.key === key);
const fits = x => !f.shape || !x.w || (f.shape === 'p') === (x.h > x.w);
const whList = i => (WH.lists[i] || WH.lists[0] || { items: [] }).items.map(whItem);
function collect() {
  if (tab === 'wallhaven') return whList(f.wh).filter(fits);
  if (tab === 'unsplash') return un.list.filter(fits);
  if (tab === 'saved') {
    const q = f.q.toLowerCase();
    return items.filter(x => fits(x) && (!f.site || x.site === f.site) && (!f.theme || x.themes.includes(f.theme)) && (!q || [x.memo, x.series, x.site, x.page].join(' ').toLowerCase().includes(q)));
  }
  const own = new Set(items.map(x => x.key).filter(Boolean));
  const src = [items, whList(0).filter(x => !own.has(x.key)), un.list.filter(x => !own.has(x.key))], out = [];
  for (let i = 0; i < Math.max(...src.map(s => s.length)); i++) for (const s of src) if (s[i]) out.push(s[i]);
  return out.filter(fits);
}
const uid = x => x.id || x.key;
function card(x) {
  const own = !!x.id || !!saved(x.key), r = x.w && x.h ? Math.min(2.4, Math.max(.5, x.w / x.h)) : 1.4;
  const cap = x.id ? [x.site, x.series || x.memo].filter(Boolean).join(' · ') : x.by ? x.by + ' / Unsplash' : `${x.site} · ${x.w}×${x.h}`;
  return `<figure class="card" style="--r:${r.toFixed(3)}" data-k="${esc(uid(x))}"><button class="open" type="button" aria-label="${esc(cap)} 자세히"><img alt="" loading="lazy" ${x.id ? '' : `src="${esc(x.thumb)}"`}></button><figcaption>${esc(cap)}</figcaption>${x.id ? '' : `<button class="keep" type="button" aria-pressed="${own}">${own ? '담음' : '담기'}</button>`}</figure>`;
}
function fill(el) {   // 담은 이미지는 기기·드라이브에서 찾아 채워요
  const it = items.find(x => x.id === el.dataset.k), img = el.querySelector('img');
  if (!it || !img) return;
  itemSrc(it).then(u => u ? img.src = u : blank(img, it));
}
function blank(img, it) {
  const p = document.createElement('span');
  p.className = 'none';
  p.textContent = it?.did ? '드라이브를 연결하면 보여요' : it?.img ? '원본 사이트가 표시를 막았어요. 열어서 캡처를 붙여넣어 주세요' : it ? '이미지 없음. 열어서 캡처를 붙여넣어 주세요' : '이미지를 불러오지 못했어요';
  img.replaceWith(p);
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); fill(e.target); } }), { rootMargin: '600px' });
let drawn = [];
function draw(reset) {
  if (reset) { shown = 60; scrollTo(0, 0); }
  list = collect();
  const part = list.slice(0, shown), g = $('grid');
  const keys = part.map(x => uid(x) + (x.id ? x.up + (x.did || '') : !!saved(x.key)));
  const keep = !reset && drawn.length <= keys.length && drawn.every((k, i) => k === keys[i]) ? drawn.length : 0;
  if (!keep) { seen.disconnect(); g.innerHTML = ''; }
  g.insertAdjacentHTML('beforeend', part.slice(keep).map(card).join(''));
  [...g.children].slice(keep).forEach((el, i) => { if (part[keep + i].id) seen.observe(el); });
  drawn = keys;
  $('count').textContent = items.length;
  for (const a of $('tabs').children) a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  note();
  if (!$('view').open) requestAnimationFrame(near);
}
function near() { if ($('more').getBoundingClientRect().top < innerHeight + 900) more(); }
function more() {
  if (shown < list.length) { shown += 60; draw(); }
  else if (tab === 'unsplash' || (tab === 'all' && un.page < 5)) unMore();
}
function note() {
  const n = $('note'); let h = '';
  if (tab === 'unsplash' && !un.key) h = '<p><b>Unsplash 무료 키가 필요해요.</b> 한 번만 넣으면 배경화면 사진과 검색 결과가 여기에 나옵니다.</p><p><button class="main" type="button" data-set>키 넣기</button></p>';
  else if (un.err && (tab === 'unsplash' || tab === 'all')) h = `<p>${esc(un.err)}</p><p><button class="plain" type="button" data-retry>다시 시도</button></p>`;
  else if (tab === 'saved' && !items.length) h = '<p><b>아직 담은 이미지가 없어요.</b> 사이트에서 이미지를 끌어다 놓거나, 복사한 뒤 이 화면에서 Ctrl+V를 누르세요.</p>';
  else if (!list.length && !un.busy) h = '<p>조건에 맞는 이미지가 없어요.</p>';
  n.innerHTML = h; n.hidden = !h;
}
const opt = (v, t, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`;
function filters() {
  let h = '';
  if (tab === 'wallhaven') h += `<select id="fwh" aria-label="목록">${WH.lists.map((l, i) => opt(i, l.name, f.wh)).join('')}</select>`;
  if (tab === 'unsplash') h += `<input id="fuq" type="search" enterkeyhint="search" placeholder="검색 후 Enter (영어가 잘 나와요)" value="${esc(un.q)}"><select id="fuo" aria-label="정렬">${opt('latest', '최신', un.order)}${opt('popular', '인기', un.order)}</select>`;
  if (tab === 'saved') h += `<input id="fq" type="search" placeholder="메모·시리즈 검색" value="${esc(f.q)}"><select id="ftheme" aria-label="주제">${opt('', '모든 주제', f.theme)}${THEMES.map(t => opt(t, t, f.theme)).join('')}</select><select id="fsite" aria-label="사이트">${opt('', '모든 사이트', f.site)}${[...new Set(items.map(x => x.site).concat(f.site || []))].sort().map(s => opt(s, s, f.site)).join('')}</select>`;
  h += `<select id="fshape" aria-label="방향">${opt('', '가로·세로 모두', f.shape)}${opt('l', '가로 (PC)', f.shape)}${opt('p', '세로 (휴대폰)', f.shape)}</select>`;
  $('filters').innerHTML = h;
}
$('filters').addEventListener('change', e => {
  const { id, value } = e.target;
  if (id === 'fuq') { un.q = value.trim(); unReset(); }
  else if (id === 'fuo') { un.order = value; unReset(); }
  else if (id === 'fwh') f.wh = +value;
  else if (id === 'fshape') f.shape = value;
  else if (id === 'ftheme') f.theme = value;
  else if (id === 'fsite') f.site = value;
  LS.set('filter', f); draw(true);
});
$('filters').addEventListener('input', e => { if (e.target.id === 'fq') { f.q = e.target.value; draw(true); } });
$('note').addEventListener('click', e => {
  if (e.target.closest('[data-set]')) openSettings();
  if (e.target.closest('[data-retry]')) { un.err = ''; draw(); unMore(); }
});
function route() {
  const t = location.hash.slice(1);
  tab = ['all', 'wallhaven', 'unsplash', 'saved'].includes(t) ? t : 'all';
  filters(); draw(true);
}
function onRemote() { urls.forEach((u, id) => { if (!items.some(x => x.id === id)) { URL.revokeObjectURL(u); urls.delete(id); } }); if (tab === 'saved') { if (!$('filters').contains(document.activeElement)) filters(); } draw(); }

/* ---------- 담기 ---------- */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function addItem(o) {
  const t = Date.now(), it = { id: newId(), key: '', img: '', did: '', page: '', site: '', themes: [], series: '', memo: '', w: 0, h: 0, by: '', at: t, up: t, ...o };
  items.unshift(it); saveItems(); later(); return it;
}
const keepFeed = (x, extra) => addItem({ key: x.key, img: x.thumb, page: x.page, site: x.site, w: x.w, h: x.h, by: x.by || '', ...extra });
function removeItem(it) {
  const i = items.indexOf(it), t = { did: it.did, at: Date.now() };
  items.splice(i, 1); if (it.did) trash.push(t);
  saveItems(); draw(); later(11000);
  toast('지웠어요.', '되돌리기', () => { trash = trash.filter(x => x !== t); it.up = Date.now(); items.splice(i, 0, it); saveItems(); draw(); later(); });
}
/* 끌어 놓거나 붙여넣은 것에서 이미지 파일, 이미지 주소, 페이지 주소를 찾아요. */
function readTransfer(dt) {
  const files = [...dt.files].filter(x => x.type.startsWith('image/'));
  const text = (dt.getData('text/uri-list') || dt.getData('text/plain')).split(/\r?\n/).find(l => l && l[0] !== '#')?.trim() || '';
  const doc = new DOMParser().parseFromString(dt.getData('text/html'), 'text/html'), im = doc.querySelector('img');
  const img = web(im?.getAttribute('src')), link = web(im?.closest('a')?.getAttribute('href')) || web(text);
  return { files, img: img || (isImg(link) ? link : ''), page: link && link !== img && !isImg(link) ? link : '' };
}
const isImg = u => /\.(jpe?g|png|webp|gif|avif)([?#]|$)/i.test(u || '');
async function take({ files = [], img = '', page = '' }) {
  if (!files.length && !img && !page) return toast('이미지나 주소를 찾지 못했어요. 이미지를 복사해서 붙여넣어 주세요.');
  const cur = $('view').open && now?.id ? items.find(x => x.id === now.id) : null;
  if (cur && files.length) return attach(cur, files[0]);
  const made = [];
  for (const file of files) {
    let s; try { s = await shrink(file); } catch { toast('읽을 수 없는 이미지 형식이에요. 캡처해서 붙여넣어 주세요.'); continue; }
    const id = newId();
    try { await blobPut(id, s.blob); } catch { toast('기기 저장 공간이 부족해서 이미지를 담지 못했어요.'); continue; }
    made.push(addItem({ id, page, site: siteOf(page, img), w: s.w, h: s.h }));
  }
  if (!files.length) {
    const it = addItem({ img, page, site: siteOf(page, img) });
    if (img) await new Promise(r => { const i = new Image(); i.onload = () => { it.w = i.naturalWidth; it.h = i.naturalHeight; saveItems(); r(); }; i.onerror = r; setTimeout(r, 6000); i.src = img; });
    made.push(it);
  }
  if (!made.length) return;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (tab !== 'saved') location.hash = 'saved'; else { filters(); draw(true); }
  if (made.length === 1) openView(made[0]); else toast(made.length + '장을 담았어요.');
}
async function attach(it, file) {
  let s; try { s = await shrink(file); await blobPut(it.id, s.blob); } catch { return toast('이미지를 저장하지 못했어요.'); }
  if (urls.has(it.id)) { URL.revokeObjectURL(urls.get(it.id)); urls.delete(it.id); }
  if (it.did) trash.push({ did: it.did, at: Date.now() });
  Object.assign(it, { did: '', w: s.w, h: s.h, up: Date.now() });
  saveItems(); later(); draw(); showImage(it); toast('이미지를 넣었어요.');
}
addEventListener('paste', e => {
  const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName), t = readTransfer(e.clipboardData);
  if (typing && !t.files.length) return;
  e.preventDefault(); take(t);
});
let depth = 0;
const outside = e => e.dataTransfer && [...e.dataTransfer.types].some(t => t === 'Files' || t === 'text/uri-list' || t === 'text/html') && !inner;
let inner = false;
addEventListener('dragstart', () => inner = true);
addEventListener('dragend', () => inner = false);
addEventListener('dragenter', e => { if (outside(e)) { depth++; $('drop').hidden = false; } });
addEventListener('dragleave', e => { if (outside(e) && --depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => { if (outside(e)) e.preventDefault(); });
addEventListener('drop', e => { depth = 0; $('drop').hidden = true; if (outside(e)) { e.preventDefault(); take(readTransfer(e.dataTransfer)); } });
$('add').onclick = () => { $('aform').reset(); $('adder').showModal(); };
$('file').onchange = e => take({ files: [...e.target.files] });
$('aform').onsubmit = e => { e.preventDefault(); const u = web($('url').value.trim()); take(isImg(u) ? { img: u } : { page: u }); };

/* ---------- 자세히 ---------- */
let now = null;
$('themes').innerHTML = THEMES.map(t => `<label><input type="checkbox" value="${t}" id="th-${t}"><span>${t}</span></label>`).join('');
function openView(x) {
  now = x;
  const it = x.id ? x : saved(x.key), v = it || x;
  $('vsite').textContent = x.site;
  $('vinfo').innerHTML = [x.w ? `${x.w}×${x.h}` : '', x.by ? (x.byUrl ? `사진 <a href="${esc(web(x.byUrl))}" target="_blank" rel="noopener noreferrer">${esc(x.by)}</a> / Unsplash` : `사진 ${esc(x.by)} / Unsplash`) : '', x.fav ? `즐겨찾기 ${x.fav.toLocaleString()}` : '', it ? new Date(it.at).toLocaleDateString('ko-KR') + ' 담음' : ''].filter(Boolean).join(' · ');
  $('vlink').hidden = !web(v.page); $('vlink').href = web(v.page) || '#';
  for (const c of $('themes').querySelectorAll('input')) c.checked = !!it?.themes.includes(c.value);
  $('memo').value = it?.memo || ''; $('series').value = it?.series || ''; $('page').value = v.page || '';
  $('page').parentElement.hidden = !!v.key;
  $('serieslist').innerHTML = [...new Set(items.map(i => i.series).filter(Boolean))].map(s => `<option value="${esc(s)}">`).join('');
  $('vsave').textContent = it ? '저장' : '담기'; $('vdel').hidden = !it;
  const i = list.findIndex(y => uid(y) === uid(x));
  $('prev').hidden = i <= 0; $('next').hidden = i < 0 || i >= list.length - 1;
  showImage(x);
  if (!$('view').open) $('view').showModal();
}
async function showImage(x) {
  const im = $('vimg'), m = $('vmsg'), it = x.id ? x : null;
  m.hidden = true; im.hidden = false; im.removeAttribute('src');
  const src = it ? await itemSrc(it) : x.full || x.thumb;
  if (now !== x) return;
  im.onerror = () => { im.hidden = true; m.hidden = false; m.textContent = it ? '이미지를 표시할 수 없어요. 원본 페이지에서 이미지를 복사하거나 캡처한 뒤 여기서 Ctrl+V를 누르세요.' : '이미지를 불러오지 못했어요.'; };
  if (src) im.src = src; else im.onerror();
}
function step(d) {
  const i = list.findIndex(y => uid(y) === uid(now)) + d;
  if (!commit(true) || i < 0 || i >= list.length) return;
  if (i > shown - 5) { shown += 60; draw(); }
  openView(list[i]);
}
const formVals = () => ({ themes: [...$('themes').querySelectorAll(':checked')].map(c => c.value), memo: $('memo').value.trim(), series: $('series').value.trim() });
/* 담은 이미지는 넘기거나 닫을 때도 고친 내용을 저장해요. */
function commit(quiet) {
  const it = now && (now.id ? items.find(x => x.id === now.id) : saved(now.key)), v = formVals();
  if (it) {
    if (!it.key) { v.page = web($('page').value.trim()); if (v.page && v.page !== it.page) v.site = siteOf(v.page); }
    if (Object.keys(v).some(k => JSON.stringify(v[k]) !== JSON.stringify(it[k]))) { Object.assign(it, v, { up: Date.now() }); saveItems(); later(); }
  } else if (!quiet || v.memo || v.series || v.themes.length) { if (now?.key) keepFeed(now, v); }
  return true;
}
$('vform').onsubmit = e => { e.preventDefault(); commit(false); now = null; $('view').close(); toast('저장했어요.'); };
$('vclose').onclick = () => $('view').close();
$('view').addEventListener('close', () => { if (now) commit(true); now = null; if (tab === 'saved') filters(); draw(); });
$('vdel').onclick = () => { const it = now.id ? items.find(x => x.id === now.id) : saved(now.key); now = null; $('view').close(); if (it) removeItem(it); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('view').addEventListener('keydown', e => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft' && !$('prev').hidden) step(-1); if (e.key === 'ArrowRight' && !$('next').hidden) step(1); });
$('grid').addEventListener('click', e => {
  const el = e.target.closest('.card'); if (!el) return;
  const x = list.find(y => uid(y) === el.dataset.k); if (!x) return;
  const b = e.target.closest('.keep');
  if (!b) return openView(x);
  const it = saved(x.key);
  if (it) return openView(x);
  keepFeed(x); b.textContent = '담음'; b.setAttribute('aria-pressed', true); $('count').textContent = items.length;
  toast('담았어요.', '메모하기', () => openView(x));
});
$('grid').addEventListener('error', e => { if (e.target.tagName === 'IMG') blank(e.target, items.find(x => x.id === e.target.closest('.card').dataset.k)); }, true);

/* ---------- 설정 ---------- */
function openSettings() { $('ukey').value = un.key; $('settings').showModal(); }
$('sync').onclick = () => drv.on && state === 'login' ? sync(true) : openSettings();
$('dgo').onclick = connect; $('doff').onclick = disconnect;
$('sform').onsubmit = e => { e.preventDefault(); un.key = $('ukey').value.trim(); LS.set('ukey', un.key); unReset(); $('settings').close(); draw(true); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
let tt;
function toast(msg, label, fn) {
  const t = $('toast'); t.textContent = msg;
  if (label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { t.hidden = true; fn(); }; t.append(b); }
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(t);
  t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, label ? 7000 : 3500);
}

/* ---------- 시작 ---------- */
const siteLinks = SITES.filter(s => s[2]).map(s => `<a href="${s[2]}" target="_blank" rel="noopener noreferrer">${s[1]}</a>`).join('');
document.querySelectorAll('.sites').forEach(d => d.innerHTML = siteLinks);
new IntersectionObserver(es => es[0].isIntersecting && more(), { rootMargin: '900px' }).observe($('more'));
addEventListener('hashchange', route);
addEventListener('storage', e => { if (e.key === 'benchgal.items') { items = LS.get('items', []); draw(); } });
const q = new URLSearchParams(location.search);
if (q.has('share')) {   // 휴대폰 공유 메뉴에서 온 주소
  const u = web(q.get('url')) || (q.get('text') || '').match(/https?:\/\/\S+/)?.[0] || '';
  history.replaceState(null, '', location.pathname + '#saved');
  route(); take(isImg(u) ? { img: u } : { page: u });
} else route();
syncStart();
blobKeys().then(ks => ks.forEach(k => { if (!items.some(x => x.id === k)) blobDel(k); })).catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
