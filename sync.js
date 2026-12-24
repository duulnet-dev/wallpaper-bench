/* 구글 드라이브 동기화
   - 기기에 먼저 저장하고, 고치면 1초 뒤 올리고, 화면이 켜져 있으면 15초마다 바뀐 게 있는지 확인해요.
   - 모아모아와 같은 구글 클라이언트 ID를 써요. 권한은 drive.file(이 앱이 만든 파일만).
   - 내 드라이브의 「배경화면 벤치마킹」 폴더에 bench.json과 담은 이미지 파일이 저장돼요. */
const CID = '479052168598-ma64d5d88lfq4rcjdci3j5pi0gajigp5.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = '배경화면 벤치마킹', FILE = 'bench.json';
let drv = Object.assign({ on: false, folder: null, file: null, base: {} }, LS.get('drive', {}));
let token = null, tokenEnd = 0, busy = false, again = false, timer = null, ver = null, state = 'off';
const drvSave = () => LS.set('drive', drv);
const drvHasToken = () => !!token && Date.now() < tokenEnd - 60000;

function setState(s, err) {
  state = s;
  const b = document.getElementById('sync');
  b.dataset.s = drv.on ? s : 'off';
  b.textContent = !drv.on ? '이 기기에만 저장' : { login: '드라이브 다시 연결', wait: '동기화 중', ok: '드라이브 저장됨', offline: '오프라인', error: '동기화 오류' }[s] || '';
  b.title = err || '';
  document.getElementById('dstate').textContent = !drv.on ? '연결하면 PC와 휴대폰에서 같은 내용을 볼 수 있어요.' : err || (s === 'login' ? '구글 로그인은 1시간쯤 유지돼요. 다시 연결하면 이어서 맞춰요.' : '「' + FOLDER + '」 폴더에 저장하고 있어요.');
  document.getElementById('dgo').textContent = !drv.on ? '드라이브 연결' : s === 'login' ? '다시 연결' : '지금 맞추기';
  document.getElementById('doff').hidden = !drv.on;
}
let gis = null;
function loadGis() {
  return gis || (gis = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = res;
    s.onerror = () => { gis = null; rej(new Error('구글 로그인 도구를 불러오지 못했어요.')); };
    document.head.append(s);
  }));
}
async function login(first) {
  await loadGis();
  return new Promise((res, rej) => {
    google.accounts.oauth2.initTokenClient({
      client_id: CID, scope: SCOPE,
      callback: r => {
        if (r.error) return rej(new Error('구글 연결이 취소되었어요.'));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('드라이브 권한에 체크해 주셔야 저장할 수 있어요.'));
        token = r.access_token; tokenEnd = Date.now() + (r.expires_in || 3600) * 1000; res();
      },
      error_callback: e => rej(new Error(e.type === 'popup_closed' ? '로그인 창이 닫혔어요.' : '로그인 창을 열지 못했어요. 팝업 차단을 풀어 주세요.')),
    }).requestAccessToken({ prompt: first ? 'consent' : '' });
  });
}
async function call(url, o = {}) {
  const r = await fetch(url, { ...o, headers: { Authorization: 'Bearer ' + token, ...o.headers } });
  if (r.status === 401) { token = null; throw Object.assign(new Error('다시 연결해 주세요.'), { login: true }); }
  if (!r.ok) throw Object.assign(new Error('드라이브 응답 오류 ' + r.status), { status: r.status });
  return r;
}
const json = async (u, o) => (await call(u, o)).json();
const post = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const find = async q => (await json(API + '/files?spaces=drive&fields=files(id)&orderBy=createdTime&q=' + encodeURIComponent(q + ' and trashed=false'))).files?.[0]?.id;
async function create(meta, blob) {
  const f = new FormData();
  f.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  f.append('file', blob);
  return (await json(UP + '/files?uploadType=multipart&fields=id', { method: 'POST', body: f })).id;
}
const drvImage = async id => (await call(API + '/files/' + id + '?alt=media')).blob();
const alive = async id => { try { return !(await json(API + '/files/' + id + '?fields=trashed')).trashed; } catch (e) { if (e.status === 404) return false; throw e; } };

async function ensure() {
  if (drv.file && drv.folder && await alive(drv.file)) return;
  drv.folder = await find(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder'`)
    || (await json(API + '/files?fields=id', post({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }))).id;
  drv.file = await find(`name='${FILE}' and '${drv.folder}' in parents`)
    || await create({ name: FILE, parents: [drv.folder], mimeType: 'application/json' }, new Blob(['{}'], { type: 'application/json' }));
  drv.base = {}; ver = null; drvSave();   // 기준을 비워야 기기 이미지가 "지운 것"으로 보이지 않아요
}
async function read() {
  const t = (await (await call(API + '/files/' + drv.file + '?alt=media')).text()).trim();
  if ((!t || t === '{}') && !Object.keys(drv.base).length) return [];
  let d; try { d = JSON.parse(t); } catch {}
  if (d?.format !== 'benchgal' || !Array.isArray(d.items)) throw new Error('드라이브의 bench.json이 손상되어 멈췄어요. 이 기기의 내용은 그대로예요.');
  return d.items;
}
const version = async () => (await json(API + '/files/' + drv.file + '?fields=version')).version;

/* 마지막으로 맞춘 모습(base)과 비교해 바뀐 쪽을 살려요. 둘 다 바뀌었으면 나중에 고친 쪽이 남아요. */
const sig = x => { const s = JSON.stringify(Object.keys(x).sort().map(k => [k, x[k]])); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };
const sigs = a => Object.fromEntries(a.map(x => [x.id, sig(x)]));
const same = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => a[x] === b[x]); };
function merge(local, remote, base) {
  const L = new Map(local.map(x => [x.id, x])), R = new Map(remote.map(x => [x.id, x])), out = [];
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(id), r = R.get(id), b = base[id], ls = l && sig(l), rs = r && sig(r);
    if (l && r) out.push(ls === rs || rs === b ? l : ls === b ? r : (r.up || 0) > (l.up || 0) ? r : l);
    else if (l ? b === undefined || ls !== b : b === undefined || rs !== b) out.push(l || r);
  }
  return out.sort((a, b) => b.at - a.at);
}

async function sync(asked) {
  if (!drv.on) return;
  if (busy) { again = true; return; }
  if (!navigator.onLine) return setState('offline');
  if (!drvHasToken()) {
    if (!asked) return setState('login');
    try { await login(false); } catch (e) { toast(e.message); return setState('login'); }
  }
  busy = true;
  try {
    await ensure();
    const dirty = !same(sigs(items), drv.base) || trash.some(t => Date.now() - t.at > 10000);
    if (!asked && !dirty && ver && await version() === ver) return setState('ok');
    setState('wait');
    // 새로 담은 이미지 파일부터 올려요
    for (const it of [...items]) if (!it.did) {
      const b = await blobGet(it.id).catch(() => null);
      if (!b) continue;
      const did = await create({ name: it.id + '.webp', parents: [drv.folder] }, b);
      const now = items.find(x => x.id === it.id);
      if (now) { now.did = did; saveItems(); } else { trash.push({ did, at: 0 }); saveItems(); }
    }
    for (let n = 0; ; n++) {
      if (n === 4) throw new Error('다른 기기가 저장 중이에요. 잠시 뒤 다시 맞출게요.');
      let v = await version();
      const remote = await read(), local = structuredClone(items), out = merge(local, remote, drv.base), os = sigs(out);
      if (!same(os, sigs(remote)) || !remote.length) {
        if (await version() !== v) continue;
        v = (await json(UP + '/files/' + drv.file + '?uploadType=media&fields=version', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'benchgal', version: 1, items: out }) })).version;
      }
      const next = merge(items, out, sigs(local));   // 올리는 동안 고친 것도 살려요
      const changed = !same(sigs(next), sigs(items));
      items = next;
      if (!saveItems()) throw new Error('기기 저장 공간이 부족해요.');
      drv.base = os; ver = v; drvSave();
      if (!same(sigs(items), os)) again = true;
      if (changed) onRemote();
      break;
    }
    // 지운 이미지 파일은 드라이브 휴지통으로 보내요 (되돌리기 시간 10초 뒤)
    for (const t of trash.filter(t => Date.now() - t.at > 10000)) {
      if (!items.some(x => x.did === t.did)) await call(API + '/files/' + t.did, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' }).catch(e => { if (e.status !== 404 && e.status !== 403) throw e; });
      trash = trash.filter(x => x !== t); saveItems();
    }
    setState('ok');
  } catch (e) {
    console.error(e);
    setState(e.login ? 'login' : navigator.onLine ? 'error' : 'offline', e.message);
    if (asked) toast(e.message);
  } finally {
    busy = false;
    if (again) { again = false; later(1500); }
  }
}
function later(ms = 1000) { clearTimeout(timer); if (drv.on) timer = setTimeout(() => sync(false), ms); }
async function connect() {
  if (drv.on) return sync(true);
  try { await login(true); } catch (e) { return toast(e.message); }
  drv = { on: true, folder: null, file: null, base: {} }; ver = null; drvSave();
  await sync(true);
  if (state === 'ok') toast('구글 드라이브에 연결했어요.');
}
function disconnect() {
  token = null; drv = { on: false, folder: null, file: null, base: {} }; ver = null; drvSave(); setState('off');
}
function syncStart() {
  addEventListener('online', () => later(500));
  addEventListener('offline', () => drv.on && setState('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && drvHasToken()) later(300); });
  setInterval(() => { if (!document.hidden && drvHasToken()) sync(false); }, 15000);
  setState(drv.on ? 'login' : 'off');
}
