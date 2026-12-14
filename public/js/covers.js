import { online, searchAlbum } from './providers.js';
import { state } from './state.js';
import { coverIndex, isStudy } from './studies.js';

const digits = /^[1-9]\d{0,19}$/;
const normalize = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s·・._-]/g, '');
const artists = s => String(s || '').split(/\s*(?:\/|,|、|&|feat\.)\s*/i)
  .map(a => normalize(a.replace(/[（(].*?[）)]/g, ''))).filter(Boolean);

export function coverRequest(song) {
  if (!song || isStudy(song.id)) return null;
  const source = [song, song.lyricSource].find(s => s?.source === 'netease' && digits.test(s.sourceId));
  if (source) return {key: 'n:' + source.sourceId, id: String(source.sourceId)};
  const title = String(song.title || '').trim();
  const artist = String(song.artist || '').trim();
  if (!title || title === '未命名歌曲' || /[\\\r\n]|:\/\//.test(title + artist)) return null;
  const query = [title, artist].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 110);
  const album = normalize(song.album);
  return {key: 'q:' + JSON.stringify([normalize(title), normalize(artist), album]), title, artist, album, query};
}

// 本地文件、LRCLIB 以及旧曲库没有可靠的网易云 ID 时，宁可留空也不使用无关的第一条结果。
export function matchAlbum(request, hits) {
  const names = artists(request.artist);
  const matches = hits.filter(t => digits.test(t.id) && normalize(t.title) === normalize(request.title)
    && (!names.length || artists(t.artist).some(a => names.includes(a))));
  const album = request.album && matches.find(t => normalize(t.album) === request.album);
  if (album) return album;
  if (!names.length && new Set(matches.map(t => normalize(t.artist))).size > 1) return null;
  return matches[0] || null;
}

export function thumbnail(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !/^p\d+\.music\.126\.net$/i.test(url.host)
        || url.username || url.password || url.pathname.length > 350) return '';
    return url.origin + url.pathname + '?param=192y192';
  } catch { return ''; }
}

// 只缓存缩略图地址，不修改歌曲、更新时间、编辑历史或云端数据。
const CACHE = 'jls-cover-cache-v1';
const HOUR = 3600000;
const cache = new Map();
try {
  for (const [key, url, expires] of JSON.parse(localStorage.getItem(CACHE) || '[]')) {
    if (expires > Date.now() && (!url || thumbnail(url))) cache.set(key, {url, expires});
  }
} catch { /* storage disabled or damaged */ }
let saveTimer;
function remember(key, url, ttl) {
  cache.delete(key);
  cache.set(key, {url, expires: Date.now() + ttl});
  while (cache.size > 512) cache.delete(cache.keys().next().value);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const rows = Array.from(cache, ([k, v]) => [k, v.url, v.expires]);
      localStorage.setItem(CACHE, JSON.stringify(rows));
    } catch { /* memory cache still works */ }
  }, 300);
}

const pending = new Map();
const bindings = new WeakMap();
const observed = new WeakMap();
let watcher;
let timer;
let searching = 0;
let fetching = false;
const enabled = () => state.settings.albumArt !== false;
const live = job => enabled() && [...job.targets].some(el => el.isConnected && bindings.get(el) === job.key);

function paint(el, key, url) {
  if (!url || bindings.get(el) !== key || !enabled()) return;
  const image = new Image();
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  image.draggable = false;
  image.onload = () => {
    if (el.isConnected && bindings.get(el) === key && enabled()) el.replaceChildren(image);
  };
  image.onerror = () => {
    if (cache.get(key)?.url === url) remember(key, '', 60000);
  };
  image.src = url;
}

function finish(job, url, ttl = url ? 7 * 24 * HOUR : 3 * HOUR) {
  pending.delete(job.key);
  if (!enabled()) return;
  remember(job.key, url, ttl);
  if (url) for (const el of job.targets) paint(el, job.key, url);
}

function queue(el, request) {
  if (!enabled()) return;
  const {key} = request;
  const saved = cache.get(key);
  if (saved?.expires > Date.now()) return paint(el, key, saved.url);
  if (navigator.onLine === false) return;
  if (!pending.has(key)) pending.set(key, {...request, targets: new Set()});
  pending.get(key).targets.add(el);
  schedule();
}

function schedule() {
  timer ??= setTimeout(flush, 42);
}

async function search(job) {
  searching++;
  job.busy = true;
  try {
    const hit = matchAlbum(job, await searchAlbum(job.query));
    if (!hit) return finish(job, '');
    const url = thumbnail(hit.cover);
    if (url) return finish(job, url);
    job.id = String(hit.id); // 有些搜索线路只返回编号，交给详情接口补图。
    job.busy = false;
  } catch { finish(job, '', 60000); }
  finally { searching--; schedule(); }
}

async function flush() {
  timer = null;
  const batch = [];
  for (const job of pending.values()) {
    if (job.busy) continue;
    if (!live(job)) { pending.delete(job.key); continue; }
    if (!job.id && searching < 2) search(job);
    else if (job.id && !fetching && batch.length < 40) {
      batch.push(job);
      job.busy = true;
    }
  }
  if (!batch.length) return;
  fetching = true;
  try {
    const ids = [...new Set(batch.map(job => job.id))];
    const {tracks} = await online.playlistTracks(ids, {artwork:true});
    const byId = new Map(tracks.map(t => [String(t.id), thumbnail(t.cover)]));
    for (const job of batch) finish(job, byId.get(job.id) || '');
  } catch {
    for (const job of batch) finish(job, '', 60000);
  } finally { fetching = false; schedule(); }
}

export function resetCoverList() {
  watcher?.disconnect();
  watcher = null;
}

export function bindCover(el, song, immediate = false) {
  const study = isStudy(song?.id);
  const request = enabled() && coverRequest(song);
  if (request && bindings.get(el) === request.key && el.childElementCount) return;
  bindings.delete(el);
  el.replaceChildren();
  el.classList.toggle('placeholder', !study);
  if (study) {
    const index = coverIndex(song.id);
    el.style.setProperty('--x', index%3*50 + '%');
    el.style.setProperty('--y', Math.floor(index/3)*50 + '%');
  }
  if (!request || typeof Image === 'undefined') return;
  bindings.set(el, request.key);
  if (immediate || typeof IntersectionObserver === 'undefined') return queue(el, request);
  if (!watcher) {
    const observer = new IntersectionObserver(changes => {
      if (watcher !== observer) return;
      for (const {target, isIntersecting} of changes) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        queue(target, observed.get(target));
      }
    }, {rootMargin:'160px 0px'});
    watcher = observer;
  }
  observed.set(el, request);
  watcher.observe(el);
}
