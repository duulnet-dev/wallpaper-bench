/* 기기 저장. 같은 주소(duulnet-dev.github.io)의 다른 앱과 섞이지 않게 이름은 모두 benchgal로 시작해요. */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('benchgal.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('benchgal.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
let items = LS.get('items', []);           // 담은 이미지: {id,key,img,did,page,site,themes,series,memo,w,h,by,at,up}
let trash = LS.get('trash', []);           // 드라이브에서 지울 이미지: {did,at}
function saveItems() {
  const ok = LS.set('items', items) && LS.set('trash', trash);
  if (!ok) toast('기기 저장 공간이 부족해서 저장하지 못했어요.');
  return ok;
}

/* 이미지 파일은 IndexedDB에 보관해요. */
let dbp = null;
const db = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('benchgal', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => res(r.result);
  r.onerror = () => { dbp = null; rej(r.error); };
}));
async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('img', mode), q = fn(t.objectStore('img'));
    t.oncomplete = () => res(q.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
const blobGet = id => idb('readonly', s => s.get(id));
const blobPut = (id, b) => idb('readwrite', s => s.put(b, id));
const blobDel = id => idb('readwrite', s => s.delete(id));
const blobKeys = () => idb('readonly', s => s.getAllKeys());

const urls = new Map();
/* 담은 이미지의 화면 주소: 기기 파일 → 드라이브 파일 → 원래 주소 순서로 찾아요. */
async function itemSrc(it) {
  if (urls.has(it.id)) return urls.get(it.id);
  let b = null;
  try { b = await blobGet(it.id); } catch {}
  if (!b && it.did && drvHasToken()) {
    try { b = await drvImage(it.did); await blobPut(it.id, b).catch(() => {}); } catch {}
  }
  if (!b) return it.img || '';
  const u = URL.createObjectURL(b);
  urls.set(it.id, u);
  return u;
}
/* 긴 변 1600px로 줄여서 저장해요. */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', .86));
  return { blob: blob || file, w: bmp.width, h: bmp.height };
}
