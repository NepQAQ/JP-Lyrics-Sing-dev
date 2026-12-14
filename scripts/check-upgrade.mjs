// Supply the previous release's public/ directory. Both builds run on the
// same loopback origin in a new private context, with network access blocked.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { resolve, sep } from 'node:path';
import { preview } from './preview.mjs';
import { access } from 'node:fs/promises';

if (!process.argv[2]) throw new Error('请指定旧版本的 public 文件夹');
const oldRoot = resolve(process.argv[2]);
await access(resolve(oldRoot, 'index.html'));
const server = preview().listen(0, '127.0.0.1');
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.stack)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let legacy = true;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!legacy || url.pathname === '/music/0.mp3') return route.continue();
    const file = resolve(oldRoot, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(oldRoot + sep)) return route.abort();
    try { await access(file); } catch { return route.fulfill({status:404}); }
    return route.fulfill({path:file});
  });
  await page.goto(origin);
  await page.waitForSelector('.empty-card');
  const before = await page.evaluate(async()=>{
    const {api} = await import('/js/api.js');
    await api.saveSettings({theme:'mint',autoWordTiming:false});
    const audio = new File([await (await fetch('/music/0.mp3')).blob()], 'a.mp3', {type:'audio/mpeg'});
    const song = await api.createSong({title:'迁移验证',artist:'测试',lrc:'[00:00.00]青い空を見ていた\n[00:04.00]春の風が吹く',audio});
    await api.patchLines(song.id,[{id:song.lines[0].id,zh:'保留的旧翻译'}],{record:true});
    await api.saveVocabNotes([{surface:'空',kana:'そら',starred:true,meaning:'天空',source:'user'}]);
    return {id:song.id,size:audio.size,history:(await api.history(song.id))[0].id};
  });
  legacy = false;
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#audio')?.readyState>=2);
  const after = await page.evaluate(async()=>{
    const {api} = await import('/js/api.js');
    const songs = await api.songs(), settings = await api.settings();
    const song = await api.song(songs[0].id);
    return {count:songs.length,id:song.id,size:songs[0].audioSize,title:song.title,zh:song.lines[0].zh,
      theme:settings.theme,note:settings.vocabNotes['空']?.meaning,starred:settings.vocabNotes['空']?.starred,
      history:(await api.history(song.id))[0]?.id};
  });
  assert.deepEqual(after,{...before,count:1,title:'迁移验证',zh:'保留的旧翻译',theme:'mint',note:'天空',starred:true});
  assert.deepEqual(errors,[]);
  console.log('✓ 原版升级后歌曲、音频、中文译文、历史、主题和收藏词条完整，未添加示例');
} finally {
  await browser?.close();
  server.close();
}
