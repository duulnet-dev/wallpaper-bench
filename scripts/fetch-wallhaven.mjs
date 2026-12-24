// Wallhaven 공식 API에서 목록을 받아 data/wallhaven.js로 저장해요. 이미지는 받지 않고 번호와 크기만 남겨요.
// 전체 이용가(sfw)만, 1분 45회 제한보다 느리게 요청합니다.
import { writeFile } from 'node:fs/promises';
const LISTS = [
  ['이번 달 인기', { sorting: 'toplist', topRange: '1M' }, 5],
  ['이번 주 인기', { sorting: 'toplist', topRange: '1w' }, 3],
  ['1년 인기', { sorting: 'toplist', topRange: '1y' }, 5],
  ['최신', { sorting: 'date_added' }, 4],
  ['세로 인기 (휴대폰)', { sorting: 'toplist', topRange: '6M', ratios: 'portrait' }, 4],
  ['동물', { q: 'animals', sorting: 'favorites' }, 4],
  ['매크로', { q: 'macro', sorting: 'favorites' }, 4],
  ['우주', { q: 'space', sorting: 'favorites' }, 4],
  ['꽃', { q: 'flowers', sorting: 'favorites' }, 4],
  ['유머', { q: 'humor', sorting: 'favorites' }, 4],
  ['조각', { q: 'sculpture', sorting: 'favorites' }, 3],
  ['명화', { q: 'classic art', sorting: 'favorites' }, 3],
];
const lists = [];
for (const [name, params, pages] of LISTS) {
  const got = new Map();
  for (let page = 1; page <= pages; page++) {
    const r = await fetch('https://wallhaven.cc/api/v1/search?' + new URLSearchParams({ purity: '100', ...params, page }));
    if (!r.ok) throw new Error(`${name} ${page}쪽: ${r.status}`);
    const d = await r.json();
    for (const x of d.data) if (x.purity === 'sfw' && /^\w+$/.test(x.id)) got.set(x.id, [x.id, +x.dimension_x, +x.dimension_y, +x.favorites]);
    await new Promise(r => setTimeout(r, 1600));
    if (page >= d.meta.last_page) break;
  }
  if (got.size) lists.push({ name, items: [...got.values()] });
  console.log(name, got.size);
}
if (lists.length < LISTS.length / 2) throw new Error('받은 목록이 너무 적어 저장하지 않았어요.');
await writeFile(new URL('../data/wallhaven.js', import.meta.url), 'window.WALLHAVEN=' + JSON.stringify({ updated: new Date().toISOString(), lists }).replaceAll('{"name"', '\n{"name"') + ';\n');
