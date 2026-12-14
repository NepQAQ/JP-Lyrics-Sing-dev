import { idbGet, idbGetAll } from './storage.js';
import { buildVocab } from './vocab-core.js';
import { supplyStudyMeaning } from './studies.js';

// 在统计所在的线程直接读取 IndexedDB，避免在主线程复制整库歌词和时间轴。
export async function collectWords({ songId, order, notes, includeExcluded }) {
  const single = songId && songId !== 'all';
  const rows = single ? [await idbGet('songs', songId)].filter(Boolean) : await idbGetAll('songs');
  const pos = new Map((order || []).map((id, i) => [id, i]));
  rows.sort((a, b) => (pos.get(a.id) ?? 1e12) - (pos.get(b.id) ?? 1e12)
    || (b.updatedAt || 0) - (a.updatedAt || 0));
  const entries = buildVocab(rows, notes || {}, 3, { includeSaved: !single, includeExcluded });
  entries.forEach(supplyStudyMeaning);
  return { entries };
}
