// Isolated browser profile. Even the optional dev smoke test permits only static GET requests.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { preview } from './preview.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dev = process.argv.includes('--dev');
const server = dev ? null : preview().listen(0,'127.0.0.1');
if (server) await new Promise(done=>server.once('listening',done));
const origin = dev ? 'https://dev.jpop.nepqaq.asia/' : 'http://127.0.0.1:'+server.address().port+'/';
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
try {
  const page = await browser.newPage({hasTouch:true,isMobile:true,locale:'zh-CN',viewport:{width:764,height:610}});
  const errors = [];
  page.on('pageerror',err=>errors.push(err.stack));
  await page.route('**/*', route=>{
    const req = route.request();
    if (req.method() === 'GET' && req.url().startsWith(origin) && !req.url().includes('/api/')) return route.continue();
    return route.abort();
  });
  // 模拟静态站点仅返回整首音频（HTTP 200），即使浏览器请求指定的字节区间。
  if (!dev) await page.route('**/music/*.mp3', route=>{
    const file = new URL(route.request().url()).pathname;
    if (!/^\/music\/[0-5]\.mp3$/.test(file)) return route.abort();
    const path = fileURLToPath(new URL('../public'+file, import.meta.url));
    return route.fulfill({status:200,contentType:'audio/mpeg',path});
  });
  page.setDefaultTimeout(dev ? 24000 : 6000);
  const loc = s=>page.locator(s).first();
  const tap = s=>loc(s).tap();
  const home = async()=>{ await tap('.app-tabs [data-app=learn]'); await page.waitForSelector('.s-hero'); };
  async function bounds(width,height) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(100);
    const overflow = await page.evaluate(()=>{
      const rect = el=>el.getBoundingClientRect();
      const tabs=rect(document.querySelector('.app-tabs'));
      const top=rect(document.querySelector('.top-actions'));
      const left=rect(document.querySelector('#study-back'));
      const bad=[...document.querySelectorAll('.topbar,.app-tabs,#study,.s-content,.s-tile,.s-btn,.vb-toolbar,.pr-toolbar')]
        .filter(e=>e.clientWidth && (e.scrollWidth > e.clientWidth+2 || rect(e).right>innerWidth+1))
        .map(e=>[e.className || e.id,e.textContent.slice(0,15),e.scrollWidth,e.clientWidth]);
      if (tabs.top<top.bottom-2 && tabs.right>top.left+1) bad.push('top actions overlap');
      if (tabs.top<left.bottom-2 && tabs.left<left.right-1) bad.push('back button overlap');
      return bad;
    });
    assert.deepEqual(overflow,[],width+'×'+height+': '+JSON.stringify(overflow));
  }
  async function capture(name) {
    if (!process.env.STUDY_SHOTS) return;
    await page.waitForTimeout(340);
    await page.screenshot({path:resolve(process.env.STUDY_SHOTS,name+'.png')});
  }
  const layouts = [[320,640],[390,844],[720,360],[764,610],[860,800],[1360,900]];
  await page.goto(origin);
  await page.waitForSelector('.line.active');
  await page.waitForFunction(()=>document.querySelector('#audio').readyState>=2);
  await tap('#btn-next');
  await page.waitForFunction(()=>document.querySelector('.line.active')?.dataset.idx==='1');
  assert.ok(await page.locator('#audio').evaluate(a=>a.currentTime>1 && a.seekable.end(0)>a.currentTime));
  console.log('✓ 示例音频在整文件响应下可跳转至第二句');
  await home();
  assert.equal(page.url(),origin+'#/learn');
  assert.equal(await page.isVisible('#library'),false);
  assert.equal(await page.isVisible('.player'),false);
  for (const [width,height] of layouts) {
    await bounds(width,height);
    if ([390,860,1360].includes(width)) await capture('日语学习-'+width);
  }
  await bounds(390,844);
  await tap('#study-plan');
  await page.selectOption('[name=goal]','5');
  await page.selectOption('#dlg-study-plan [name=source]','starter');
  await tap('#dlg-study-plan [value=save]');
  await tap('.s-hero .s-primary');
  assert.equal(await loc('.s-session>.s-row .s-muted').textContent(),'1 / 5');
  for(let i=0;i<5;i++){
    await tap('.s-footer .s-primary');
    await tap(i===0?'.s-rate':'.s-rate:last-child');
    await tap('.s-footer .s-primary');
  }
  await page.waitForSelector('.s-finish');
  assert.equal(await page.locator('.s-result').count(),5);
  await home();
  await page.reload();
  await page.waitForSelector('.s-hero');
  assert.equal(await loc('.s-ring strong').textContent(),'5');
  await tap('.s-record .s-subtle');
  assert.equal(await page.locator('.s-calendar button').count(),28);
  assert.match(await loc('.s-day-info').textContent(),/共 5 题/);
  await tap('.s-calendar button');
  assert.match(await loc('.s-day-info').textContent(),/没有答题记录/);
  await tap('.s-history .s-circle');
  assert.match(await loc('.s-errors').textContent(),/1 道/);
  await tap('.s-errors');
  await tap('.s-footer .s-primary');
  await tap('.s-rate:last-child');
  await tap('.s-footer .s-primary');
  await home();
  assert.doesNotMatch(await loc('.s-errors').textContent(),/待巩固/);
  console.log('✓ 目标保存、每日复习、跨刷新进度、错题重练及内外屏布局');
  await tap('[data-app=kana]');
  await page.waitForSelector('.s-kana-grid');
  assert.equal(await page.locator('.s-kana-key').count(),46);
  await tap('.s-tabs .s-choices:first-child button:last-child');
  await tap('.s-tabs .s-choices:nth-child(2) button:last-child');
  assert.equal(await page.locator('.s-kana-key').count(),33);
  assert.match(await loc('.s-kana-key').textContent(),/キャ/);
  await bounds(764,610);
  await capture('五十音');
  await tap('.s-title .s-primary');
  await page.waitForSelector('.s-option');
  assert.match(await loc('.s-prompt').textContent(),/^[ァ-ヶ]{2}$/u);
  await tap('.s-option');
  await tap('.s-footer .s-primary');
  await tap('[data-app=grammar]');
  await page.waitForSelector('.s-detail');
  for (const args of layouts) await bounds(...args);
  await bounds(390,844);
  await capture('语法小课');
  await tap('.s-detail .s-primary');
  await page.getByRole('button',{name:'は',exact:true}).tap();
  assert.ok(await page.isVisible('.s-good'));
  await tap('.s-footer .s-primary');
  await tap('.s-finish .s-primary');
  await page.waitForSelector('.s-lessons .s-icon');
  console.log('✓ 五十音切换与拗音测验、语法课练习和掌握标记');
  await tap('[data-app=vocab]');
  await page.waitForSelector('.vb-row');
  await tap('#vb-add');
  await page.fill('#dlg-study-word [name=surface]','飛行機');
  await page.fill('#dlg-study-word [name=kana]','ヒコウキ');
  await page.fill('#dlg-study-word [name=meaning]','飞机');
  await tap('#dlg-study-word [type=submit]');
  await page.waitForSelector('.vb-row[data-t="飛行機"]');
  assert.equal(await page.inputValue('#vb-scope'),'starred');
  await tap('#vb-train');
  await page.waitForSelector('#pr-front .pr-word');
  assert.equal(await page.inputValue('#pr-scope'),'starred');
  assert.match(await loc('#pr-front').textContent(),/飛/);
  await tap('#pr-card');
  await page.waitForSelector('.pr-back .pr-mean-text');
  assert.match(await loc('.pr-back .pr-mean-text').textContent(),/飞机/);
  await page.goBack();
  await page.waitForSelector('.vb-row[data-t="飛行機"]');
  await page.reload();
  await page.waitForSelector('.vb-row[data-t="飛行機"]');
  console.log('✓ 手动加词、收藏、指定词库闪卡、返回和独立网址刷新');
  for(const key of ['meaning','reading','listening','lyrics']){
    await home();
    await tap('.s-skill.s-'+key);
    await page.waitForSelector('.s-option');
    assert.equal(await page.locator('.s-option').count(),4);
    if(key==='listening') {
      await tap('.s-task .s-subtle');
      assert.ok(await loc('.s-listen-hint').textContent());
    }
    if(key==='lyrics') {
      assert.match(await loc('.s-prompt').textContent(),/＿＿/);
      await bounds(764,610);
      await capture('歌词填空');
      await page.evaluate(()=>{
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function(...args){
          if (this instanceof HTMLAudioElement && this.id !== 'audio') window.exampleAudio = this;
          return play.apply(this,args);
        };
      });
      await tap('.s-task .s-subtle');
      await page.waitForFunction(()=>{
        const a = window.exampleAudio;
        return a && !a.paused && a.currentTime>0 && a.seekable.length && a.seekable.end(0)>a.currentTime;
      });
      assert.doesNotMatch(await loc('#toast').textContent(),/没有音频|播放失败|找不到/);
    }
    await tap('.s-option');
    await page.waitForSelector('.s-explanation');
    assert.ok(await page.isVisible('.s-option.s-correct'));
  }
  await tap('.s-explanation .s-example');
  await page.waitForSelector('.line.flash-line');
  assert.equal(page.url(),origin);
  await page.waitForSelector('.player');
  await page.waitForSelector('#library');
  assert.deepEqual(errors,[]);
  console.log('✓ 词义、读音、听力提示、歌词填空、播放原句、返回歌词定位',origin);
} finally {
  await browser.close();
  server?.close();
}
