import { $, h, bus, toast } from './util.js';
import { api } from './api.js';
import { authUser } from './auth.js';
import { speak, stopSpeech } from './tts.js';
import { playLinePreview, stopLinePreview } from './player.js';
import { jumpToLine } from './line-jump.js';
import { kanaGroups, lessons } from './study-content.js';
import { dayNumber, makeRound, modes, readProfile, recordAnswer, reviewPlan, schedule, shuffle, stats, wordBank } from './study-core.js';

const paths = {
  arrow:'M5 12h14m-6-6 6 6-6 6', right:'m9 6 6 6-6 6', back:'m15 6-6 6 6 6',
  sound:'M11 5 6 9H3v6h3l5 4zM15 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12',
  reading:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  meaning:'M4 3h12a3 3 0 0 1 3 3v15H6a3 3 0 0 1-3-3V4zm-1 15q0-3 3-3h13M8 7h6m-6 4h4',
  lyrics:'M9 17V5l12-2v12M9 9l12-2M9 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0',
  listening:'M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2zm18 0h-4v7h2q2 0 2-2z',
  errors:'M5 4h14v17l-7-5-7 5zM10 8l4 4m0-4-4 4',
  review:'M3 5v6h6M3 11a9 9 0 1 1 2 7m7-10v5l3 2',
  target:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5m0 5 8-8m-3-1v4h4',
  grammar:'M6 4h12v16H6zM3 8h5M3 16h5m3-8h4m-4 4h4m-4 4h2',
  check:'m5 12 4 4L19 6', close:'m6 6 12 12M6 18 18 6', star:'m12 3 2.8 6 6.4.8-4.7 4.6 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.7-4.6L9.2 9z',
  fire:'M12 22c-7 0-11-7-7-14q0 4 3 4-2-6 5-11c-1 7 9 8 6 16q-2 5-7 5z',
  chart:'M5 19V9m7 10V4m7 15v-7', play:'M7 4v16l13-8z',
};
const icon = id => h('span', {class:'s-icon', 'aria-hidden':'true', html:
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[id]+'"/></svg>'});
const el = (tag, cls, ...children) => h(tag,{class:cls},...children);
const div = (cls, ...children) => el('div',cls,...children);
const jp = (cls,text) => h('span',{class:cls,lang:'ja',text});
const caption = text => el('span','s-muted',text);
const btn = (cls, onclick, ...children) => h('button',{type:'button',class:'s-btn '+cls,onclick},...children);
const action = (label, onclick) => btn('s-primary',onclick,label,icon('arrow'));
const tile = (...children) => div('s-tile', ...children);
const row = (...children) => div('s-row',...children);
const panel = () => $('#study');
const storageKey = () => 'jls-study-v1:' + (authUser()?.id || 'guest');
let active, navigate, controller, profile, bank = [], currentKey, round;
let kanaType = 'h', kanaGroup = 0, showReading = true, lessonIndex = 0;
const fallback = new Map();
// Share one local scan across dashboard, quizzes and idle prefetch.
let cached, warmTimer, dashboard;
function prepareBank(){
  if(cached) return cached;
  const task=api.vocab('all',{study:true}).then(async result=>
    result.bank || wordBank(result.entries,(await api.settings()).vocabNotes));
  cached=task;
  task.catch(()=>{if(cached===task)cached=null;});
  return task;
}
export function primeStudyBank(){
  if(!document.hidden && typeof Worker!=='undefined') prepareBank().catch(()=>{});
}
export function warmStudy(){
  if(active || dashboard || document.hidden || typeof Worker==='undefined')return;
  const task=prepareBank();
  task.then(prepared=>{
    const warm=()=>{
      if(active || dashboard || document.hidden || task!==cached)return;
      // Build the view without navigating or recording progress.
      dashboardFor(prepared,load(),currentKey);
      const art=new Image();
      art.src=new URL('../art/study-coast.webp',import.meta.url);
      art.decode?.().catch(()=>{});
    };
    if(window.requestIdleCallback) requestIdleCallback(warm);
    else setTimeout(warm,80);
  }).catch(()=>{});
}
function invalidate(){
  dashboard=null;
  cached=null;
  clearTimeout(warmTimer);
  warmTimer=setTimeout(warmStudy,2000);
}
bus.on('local:dirty',e=>{
  if(e?.type==='settings' && e.keys && !e.keys.some(k=>['songOrder','vocabNotes'].includes(k)))return;
  invalidate();
});
// The bank is built exclusively from local songs and notes. Session validation
// changes the profile, not these inputs. Actual sync writes still invalidate it.
for(const name of ['cloud:config-applied','cloud:songs-applied','vocab:notes-changed','song:changed','study:dirty'])bus.on(name,invalidate);

function load() {
  currentKey = storageKey();
  if (fallback.has(currentKey)) return fallback.get(currentKey);
  try { return readProfile(JSON.parse(localStorage.getItem(currentKey))); }
  catch { return readProfile(); }
}

function save() {
  dashboard=null;
  if (currentKey !== storageKey()) return;
  try {
    localStorage.setItem(currentKey, JSON.stringify(profile));
    fallback.delete(currentKey);
  } catch {
    fallback.set(currentKey,profile);
    toast('浏览器存储不可用，进度仅临时保留', {error:true});
  }
}

export function showPlan() {
  const dlg = $('#dlg-study-plan');
  const fields = dlg.querySelector('form').elements;
  profile = load();
  const owner = currentKey;
  fields.goal.value = String(profile.goal);
  fields.source.value = profile.source;
  dlg.returnValue = '';
  dlg.onclose = () => {
    if (dlg.returnValue !== 'save' || owner !== storageKey()) return;
    profile = load();
    profile.goal = Number(fields.goal.value);
    profile.source = fields.source.value;
    save();
    if (active?.page === 'learn') home();
    else if (active?.page === 'quiz' && !round) navigate('learn');
    toast('每日目标已调整为 ' + profile.goal + ' 题');
  };
  dlg.showModal();
}

function voice(text) {
  return speak(text,{onStatus:(msg,error)=>{if(error) toast(msg,{error:true});}});
}
function sound(text) {
  const button = btn('s-circle',()=>voice(text),icon('sound'));
  button.setAttribute('aria-label','朗读日语');
  return button;
}
function pageTitle(title, sub, ...actions) {
  return div('s-title', div('',el('h1','',title),caption(sub)), ...actions);
}
function paint(cls,...nodes) {
  panel().replaceChildren(div('s-content '+cls,...nodes));
}

export function leaveStudy() {
  active = null;
  controller?.abort();
  controller = null;
  round = null;
  bank = [];
  panel().replaceChildren();
}

export async function openStudy(page, detail, go) {
  navigate = go;
  active = {page,detail};
  profile = load();
  if (page === 'kana') return kanaPage();
  if (page === 'grammar') {
    if (detail) lessonIndex = Math.max(0,lessons.findIndex(l=>l.id===detail));
    return grammarPage();
  }
  const mode = detail.split('/')[0];
  if (page === 'quiz' && ['kana','grammar'].includes(mode)) return begin(detail);
  controller = new AbortController();
  const {signal} = controller;
  let prepared;
  try {
    let task;
    do {
      task=prepareBank();
      prepared=await task;
      if(signal.aborted)return;
    } while(task!==cached);
  } catch {
    if (signal.aborted) return;
    prepared=wordBank([], (await api.settings()).vocabNotes);
    toast('单词本暂时无法读取，仍可练习基础词汇', {error:true});
  }
  if (signal.aborted) return;
  bank = prepared;
  if (page === 'quiz' && Object.hasOwn(modes,mode)) begin(detail);
  else home();
}

bus.on('auth:changed', () => {
  if (!currentKey || currentKey === storageKey()) return;
  dashboard=null;
  if(active?.page==='learn'){
    // Keep a pending read alive. Its continuation renders the current profile.
    profile=load();
    if(panel().querySelector('.s-dashboard')) home();
  }else if(active) navigate('learn');
  else warmStudy();
});

function historyDialog() {
  const today = dayNumber();
  const s = stats(profile,today);
  const dlg = h('dialog',{class:'dlg s-history','aria-label':'学习记录'});
  const date = day => new Date(day*86400000).toLocaleDateString('zh-CN',{month:'short',day:'numeric',timeZone:'UTC'});
  const selection = div('s-day-info');
  const calendar = div('s-calendar');
  const explain = day => {
    const {total=0,correct=0} = profile.days[day] || {};
    selection.replaceChildren(el('strong','',date(day)),caption(total ? '共 '+total+' 题 · 记住或答对 '+correct+' 题' : '当天还没有答题记录'));
  };
  for (let day=today-27;day<=today;day++) {
    const count = profile.days[day]?.total || 0;
    const b = btn(count?'has-activity':'',()=>{
      calendar.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      b.setAttribute('aria-pressed','true');
      explain(day);
    },new Date(day*86400000).getUTCDate());
    b.setAttribute('aria-pressed',String(day===today));
    b.setAttribute('aria-label',date(day)+' · '+count+' 题');
    b.style.setProperty('--amount',Math.min(46,10+count*3)+'%');
    calendar.append(b);
  }
  explain(today);
  const close = btn('s-circle',()=>dlg.close(),icon('close'));
  close.setAttribute('aria-label','关闭');
  dlg.append(div('dlg-head',el('h3','','学习记录'),close),div('dlg-body',
    div('s-summary',[[s.streak+' 天','连续学习'],[s.total,'累计答题'],[s.correct,'记住或答对']]
      .map(([value,label])=>div('',el('b','',value),caption(label)))),
    row(el('strong','','最近 28 天'),caption('颜色越深，答题越多')),calendar,selection,
    caption('当天完成一题就会计入连续学习。点选日期可查看当天记录。')));
  dlg.addEventListener('close',()=>dlg.remove(),{once:true});
  document.body.append(dlg);
  dlg.showModal();
}

function home() {
  panel().replaceChildren(dashboardFor(bank,profile,currentKey));
}
function dashboardFor(bank,profile,owner) {
  const today = dayNumber();
  if(dashboard?.day===today && dashboard.bank===bank && dashboard.owner===owner) return dashboard.node;
  const {due,fresh,later} = reviewPlan(bank,profile,today,false);
  const s = stats(profile,today);
  const done = s.count >= profile.goal;
  const date = new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date());
  const lesson = lessons[today % lessons.length];
  const start = due.length + fresh.length;
  const text = start ? (done ? '再学一组' : s.count ? '继续学习' : '开始学习') : '专项练习';
  const hero = div('s-hero', div('s-hero-copy',
    div('s-date',date, el('i',''), '日本語'),
    el('h1','',done ? '今日目标达成' : '今日学习'),
    div('s-intro',start ? '待复习 '+due.length+' 词　·　可学新词 '+fresh.length+' 个' :
      later.length ? '今日词汇已复习完，试试听力吧' : '当前词源为空，可在计划中更换',
    ),row(action(text,()=>start ? navigate('quiz','review') : navigate('quiz','listening')),
      btn('s-plan',showPlan,icon('target'),'目标 '+profile.goal+' 题'))));
  const record = div('s-record s-tile',
    row(el('h2','','学习记录'),btn('s-subtle',historyDialog,'查看详情',icon('right'))),
    div('s-overview', div('s-ring',h('strong',{text:s.count}),caption('/ '+profile.goal)),
      div('s-metrics',row(icon('fire'),'连续学习',el('b','',s.streak+' 天')),
        row(icon('chart'),'累计答题',el('b','',s.total+' 题')))),
    div('s-week',s.week.map(({day,label,total})=>{
      const dayBox = div(day===today?'s-today':'',caption(label),el('b', total?'has-activity':'',total||'·'));
      dayBox.title = '近七天 · '+total+' 题';
      return dayBox;
    })));
  const donePercent=Math.min(100,100*s.count/profile.goal);
  record.querySelector('.s-ring').insertAdjacentHTML('afterbegin',
    '<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke-width="9">'+
    '<circle cx="50" cy="50" r="45" stroke="var(--lit)"/>'+
    '<circle cx="50" cy="50" r="45" stroke="var(--accent)" pathLength="100" stroke-dasharray="'+donePercent+' 100" transform="rotate(-90 50 50)"/></svg>');
  const exercises = [
    ['meaning','看日语选中文'],['reading','匹配假名读音'],['listening','听发音辨单词'],
    ['lyrics','用你的歌曲练习'],['grammar','把句子补完整'],['errors',s.wrong ? s.wrong+' 道待巩固' : '复盘答错的题'],
  ];
  const skills = div('s-skills',
    row(el('h2','','专项练习'),caption('每组最多 10 题')),
    div('s-skill-grid',exercises.map(([key,desc])=>btn('s-skill s-'+key,()=>navigate('quiz',key),
      icon(key),div('',el('strong','',modes[key]),caption(desc)),icon('right')))));
  const phrase = div('s-tile s-phrase',
    row(el('h2','','每日一句'),sound(lesson.example)),
    jp('s-phrase-jp',lesson.example),caption(lesson.translation),
    btn('s-rule',()=>navigate('grammar',lesson.id),el('b','',lesson.form),lesson.title,icon('right')));
  const songs = bank.filter(e=>!e.starter);
  const book = div('s-tile s-book',
    row(el('h2','','我的词汇'),btn('s-subtle',()=>navigate('vocab','all'),'打开单词本',icon('right'))),
    div('s-counts',[['all',songs.length,'日语词条'],['starred',songs.filter(e=>e.starred).length,'已收藏'],
      ['mistakes',songs.filter(e=>e.mistake).length,'闪卡错词']].map(([scope,num,title])=>
      btn('',()=>navigate('vocab',scope),el('b','',num),caption(title)))));
  const node=div('s-content s-dashboard',hero,record,skills,div('s-aside',phrase,book));
  dashboard={day:today,bank,owner,node};
  return node;
}

function choices(items,index,select) {
  return div('s-choices',items.map((name,i)=>{
    const b=btn('',()=>select(i),name);
    b.setAttribute('aria-pressed',String(i===index));
    return b;
  }));
}

function kanaPage() {
  const group = kanaGroups[kanaGroup];
  const script = kanaType==='h' ? '平假名' : '片假名';
  const rows = group.rows;
  const chars = rows.flat().filter(Boolean);
  const mastered = chars.filter(k=>profile.cards['kana:'+k[kanaType]]?.step).length;
  const head = pageTitle('五十音',script+' · '+group.label+'　已答对 '+mastered+' / '+chars.length,
    action('开始测验',()=>navigate('quiz','kana/'+kanaType+'-'+kanaGroup)));
  const tabs = div('s-tabs',
    choices(['平假名','片假名'],kanaType==='h'?0:1,i=>{kanaType=i?'k':'h';kanaPage();}),
    choices(kanaGroups.map(g=>g.label),kanaGroup,i=>{kanaGroup=i;kanaPage();}),
    btn('s-subtle',()=>{showReading=!showReading;kanaPage();},showReading?'隐藏罗马音':'显示罗马音'));
  const board = div('s-kana-grid');
  board.style.setProperty('--cols',rows[0].length);
  const focus = div('s-kana-focus s-tile');
  function select(item,button) {
    board.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    button.setAttribute('aria-pressed','true');
    focus.replaceChildren(caption('平假名　 /　 片假名'),jp('s-big-kana', item.h+'　'+item.k),
      el('strong','',item.r),btn('s-subtle',()=>voice(item.h),icon('sound'),'再听一遍'),
      caption('点选假名听发音，隐藏罗马音后可自测。'));
  }
  for (const item of rows.flat()) {
    if (!item) {board.append(div('s-kana-gap'));continue;}
    const b = btn('s-kana-key',()=>{
      select(item,b);
      voice(item.h);
    },jp('',item[kanaType]),showReading && caption(item.r));
    b.setAttribute('aria-pressed','false');
    if (profile.cards['kana:'+item[kanaType]]?.step) b.classList.add('learned');
    board.append(b);
  }
  select(chars[0],board.firstElementChild);
  paint('s-room',head,tabs,div('s-study-grid',board,focus));
}

function grammarPage() {
  const groups = [...new Set(lessons.map(l=>l.group))];
  const lesson = lessons[lessonIndex];
  const complete = lessons.filter(l=>profile.cards['grammar:'+l.id]?.step).length;
  const nav = div('s-lessons',lessons.map((item,i)=>{
    const learned = profile.cards['grammar:'+item.id]?.step;
    const b=btn(i===lessonIndex?'is-current':'',()=>navigate('grammar',item.id),
      el('small','',String(i+1).padStart(2,'0')),jp('',item.form),caption(item.title),learned&&icon('check'));
    b.hidden = item.group !== lesson.group;
    return b;
  }));
  const more = lessonIndex+1 < lessons.length;
  const panel = div('s-detail s-tile',
    caption(lesson.group+'　·　第 '+(lessonIndex+1)+' 课'),
    jp('s-form',lesson.form),el('h2','',lesson.title),el('p','',lesson.note),
    div('s-example',row(jp('',lesson.example),sound(lesson.example)),caption(lesson.translation)),
    row(action('练一练',()=>navigate('quiz','grammar/'+lesson.id)),
      more && btn('s-subtle',()=>navigate('grammar',lessons[lessonIndex+1].id),'下一课',icon('arrow'))));
  paint('s-room',pageTitle('语法小课','已通过 '+complete+' / '+lessons.length+' 课',action('综合测验',()=>navigate('quiz','grammar'))),
    choices(groups,groups.indexOf(lesson.group),i=>navigate('grammar',lessons[i*6].id)),
    div('s-course',nav,panel));
}

function begin(type, items) {
  const questions = items || makeRound(type,bank,profile,dayNumber());
  const mode = type.split('/')[0];
  if (!questions.length) {
    const reason = mode === 'errors' ? '暂时没有可重练的错题' : mode === 'review' ?
      '当前计划没有待学的词，可以更换词源或明天再来。' : '题目素材不足，请先在曲库中添加并打开一首日语歌。';
    paint('s-room s-session',tile(el('h1','',modes[mode]),el('p','',reason),
      row(btn('s-subtle',()=>navigate('learn'),'返回今日'),mode==='review' ? action('调整计划',showPlan) : action('去单词本',()=>navigate('vocab','all')))));
    return;
  }
  round = {type,mode,questions,index:0,results:[]};
  question();
}

const instructions = { meaning:'选择对应的中文释义', reading:'选择正确的假名读音', listening:'听发音，选出对应单词',
  kana:'选择正确的罗马音', grammar:'选择合适的表达补全句子', lyrics:'选择原歌词中缺少的词', review:'回想这个词的读音和意思' };

function markWord(word,button) {
  button.disabled = true;
  const change = !word.starred;
  api.settings().then(({vocabNotes})=>{
    const note = vocabNotes[word.t];
    if (note?.excluded) throw new Error('已移除的词请先在单词本恢复');
    return api.saveVocabNotes([{surface:word.t, kana:note?.kana || word.k, romaji:note?.romaji || word.r,
      ...(!note?.meaning && word.meaning ? {meaning:word.meaning,source:'user'} : {}), starred:change}]);
  }).then(()=>{
    word.starred = change;
    button.replaceChildren(icon('star'),change?'已收藏':'收藏到单词本');
    bus.emit('vocab:notes-changed',{source:'study'});
  }).catch(e=>toast(e.message,{error:true})).finally(()=>{button.disabled=false;});
}

function explanation(q) {
  const box = div('s-explanation');
  if (q.word) {
    const word = q.word;
    const saveBtn = btn('s-subtle',()=>markWord(word,saveBtn),icon('star'),word.starred?'已收藏':'收藏到单词本');
    const ex = q.ex || word.examples?.[0];
    box.append(row(jp('s-answer-jp',word.t),sound(q.read),saveBtn),
      div('s-definition',jp('',word.k),word.meaning && caption(word.meaning)));
    if (ex) box.append(btn('s-example',()=>jumpToLine(ex.songId,ex.lineId),
      jp('',ex.text),caption(ex.zh || '查看原歌词'),icon('right')));
  } else if (q.lesson) {
    box.append(jp('s-answer-jp',q.lesson.question.replace('＿',q.answer)),el('p','',q.lesson.note),
      sound(q.lesson.question.replace('＿',q.answer)));
  } else if (q.kana) {
    box.append(row(jp('s-answer-jp',q.kana.h+'　'+q.kana.k+'　'+q.answer),sound(q.read)));
  }
  return box;
}

function question() {
  const session = round;
  const {index,questions,type} = session;
  const q = questions[index];
  const bar = row(btn('s-subtle',()=>navigate('learn'),icon('back'),'今日'),el('strong','',modes[q.mode]),caption((index+1)+' / '+questions.length));
  const meter = h('progress',{max:questions.length,value:index,'aria-label':'本组进度'});
  const task = div('s-task s-tile',caption(instructions[q.mode]));
  const options = div('s-options');
  const feedback = div('s-feedback');
  const footer = div('s-footer');
  function answer(grade,choice) {
    if (session!==round || session.results.length!==index) return;
    stopSpeech();stopLinePreview();
    session.results.push({q,grade});
    profile = load();
    const today = dayNumber();
    const result = recordAnswer(profile,q.id,grade,today);
    save();
    meter.value = index+1;
    for (const b of options.children) {
      b.disabled = true;
      if (b.textContent === q.answer) b.classList.add('s-correct');
      else if (b.textContent === choice) b.classList.add('s-missed');
    }
    const message = q.mode === 'review' ? (grade ? (result.due-today)+' 天后复习' : '已加入待复习') :
      grade ? '回答正确' : '正确答案是 '+q.answer;
    feedback.replaceChildren(h('strong',{class:grade?'s-good':'s-bad',role:'status',text:message}),explanation(q));
    const next = action(index+1===questions.length?'查看结果':'下一题',()=>{
      if (round!==session || session.index!==index) return;
      stopSpeech();stopLinePreview();
      if (++session.index===questions.length) finish();
      else question();
    });
    footer.replaceChildren(next);
    next.scrollIntoView({block:'nearest'});
  }
  if (q.mode==='listening') {
    const hint = jp('s-listen-hint','');
    const hear = btn('s-audio',async()=>{
      hear.disabled = true;
      const ok = await voice(q.read);
      if (!ok) hint.textContent = q.read;
      hear.disabled = false;
    },icon('sound'),'播放读音');
    task.append(hear,btn('s-subtle',()=>{hint.textContent=q.read;},'显示假名提示'),hint);
  } else {
    task.append(jp('s-prompt'+(q.ex || q.lesson?' is-line':''),q.prompt));
    if (q.hint) task.append(caption(q.hint));
    if (q.ex) task.append(btn('s-subtle',async()=>{
      stopSpeech();
      try { await playLinePreview(q.ex.songId,q.ex.lineId); }
      catch (e) { toast(e.message,{error:true}); }
    },icon('play'),'听原句'));
  }
  if (q.mode === 'review') {
    footer.append(action('显示答案',()=>{
      feedback.replaceChildren(explanation(q));
      const marks = ['忘记了','有点难','记得','很熟悉'].map((label,grade)=>{
        const today=dayNumber();
        const delay = schedule(profile.cards[q.id],grade,today).due - today;
        return btn('s-rate',()=>answer(grade),label,caption(delay?delay+' 天后':'再来一次'));
      });
      footer.replaceChildren(...marks);
      footer.scrollIntoView({block:'nearest'});
    }));
  } else {
    for (const choice of q.options) options.append(btn('s-option',()=>answer(choice===q.answer?2:0,choice),choice));
  }
  task.append(options,feedback,footer);
  paint('s-room s-session',bar,meter,task);
  panel().scrollTop = 0;
}

function finish() {
  const { results,type } = round;
  const missed = results.filter(x=>!x.grade).map(x=>x.q);
  const correct = results.length-missed.length;
  const score = div('s-tile s-finish',
    icon('check'),el('h1','','本组完成'),caption('记住或答对 '+correct+' / '+results.length+' 题'),
    el('p','','今日进度 '+stats(profile,dayNumber()).count+' / '+profile.goal+' 题'),
    row(btn('s-subtle',()=>navigate('learn'),'返回今日'),
      missed.length ? action('重练错题',()=>begin(type,shuffle(missed))) :
      type.startsWith('grammar/') ? action('返回课程',()=>navigate('grammar',type.split('/')[1])) :
      action('再来一组',()=>begin(type))));
  const history = results.map(({q,grade})=>div('s-result',icon(grade?'check':'close'),
    jp('',q.mode==='listening'?q.answer:q.prompt),caption(q.mode==='listening'?q.read:q.answer)));
  paint('s-room s-session',score,tile(row(el('h2','','本组回顾')),history));
  panel().scrollTop = 0;
}
