import { starter, kanaGroups, lessons } from './study-content.js';
import { toHiragana } from './kana.js';

export const goals = [5, 10, 15, 20, 30];
export const sources = ['mixed','library','starred','starter'];
export const intervals = [1, 3, 7, 15, 30, 60, 120];
export const modes = {
  review:'每日复习', meaning:'选词义', reading:'辨读音', listening:'听音选词',
  lyrics:'歌词填空', kana:'假名测验', grammar:'语法测验', errors:'错题重练',
};

// 本地日历日序号，跨时区或夏令时切换时不累计小时误差。
export function dayNumber(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export function readProfile(data) {
  const record = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  return {
    goal:goals.includes(data?.goal) ? data.goal : 10,
    source:sources.includes(data?.source) ? data.source : 'mixed',
    cards:record(data?.cards), days:record(data?.days),
  };
}

export function stats(profile, today) {
  const week = Array.from({length:7}, (_, i) => {
    const day = today - 6 + i;
    return {day, label:'日一二三四五六'[new Date(day*86400000).getUTCDay()], total:profile.days[day]?.total || 0};
  });
  let streak = 0;
  const end = week[6].total ? today : today - 1;
  while (profile.days[end - streak]?.total) streak++;
  const records = Object.values(profile.days);
  const total = records.reduce((sum,d) => sum + d.total, 0);
  const correct = records.reduce((sum,d) => sum + d.correct, 0);
  const wrong = Object.values(profile.cards).filter(c => c?.wrong).length;
  return {week, streak, total, correct, wrong, count:week[6].total};
}

export function schedule(card, grade, today) {
  let step = card?.step || 0;
  if (!grade) step = 0;
  else if (grade === 1) step = 1;
  else if (card?.day !== today || !step) step = Math.min(intervals.length,step + grade - 1);
  // 同一天重复答对不会反复拉长间隔。
  const due = grade >= 2 && card?.day === today && card.step ? card.due : today + (intervals[step - 1] || 0);
  return { day:today, step, due, wrong:!grade };
}

export function recordAnswer(profile, id, grade, today) {
  profile.cards[id] = schedule(profile.cards[id], grade, today);
  const d = profile.days[today] ||= {total:0, correct:0};
  d.total++;
  if (grade) d.correct++;
  return profile.cards[id];
}

const dictionary = new Map(starter.map(e=>[e.t,e]));
export function wordBank(entries, notes = {}) {
  const merged = new Map();
  for (const e of entries) {
    if (!e.t || e.excluded || notes[e.t]?.excluded || !/[ぁ-ヿ㐀-鿿々]/u.test(e.t)) continue;
    const basic = dictionary.get(e.t);
    const k = e.k || basic?.k || (/^[ぁ-ヿー]+$/u.test(e.t) ? e.t : '');
    const meaning = e.meaning || (basic && toHiragana(k) === basic.k ? basic.meaning : '');
    if (k || meaning || e.examples?.length) merged.set(e.t, {...e, k, meaning, starter:false});
  }
  for (const e of starter) if (!merged.has(e.t) && !notes[e.t]?.excluded) merged.set(e.t, e);
  return [...merged.values()];
}

export function reviewPlan(bank, profile, today, sorted=true) {
  const due = [], fresh = [], later = [];
  for (const word of bank) {
    if (!word.k && !word.meaning) continue;
    if (profile.source === 'library' && word.starter) continue;
    if (profile.source === 'starred' && !word.starred) continue;
    if (profile.source === 'starter' && !dictionary.has(word.t)) continue;
    const card = profile.cards['review:'+word.t];
    if (!card) fresh.push(word);
    else if (card.due <= today) due.push(word);
    else later.push(word);
  }
  if(!sorted)return {due,fresh,later};
  const priority = e => e.mistake ? 0 : e.starred ? 1 : e.starter ? 4 : e.meaning ? 2 : 3;
  fresh.sort((a,b)=>priority(a)-priority(b));
  const byDue = (a,b)=>profile.cards['review:'+a.t].due - profile.cards['review:'+b.t].due;
  due.sort(byDue);
  later.sort(byDue);
  return {due, fresh, later};
}

export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i=copy.length-1;i>0;i--) {
    const j = Math.floor(random()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

function questions(mode, bank, detail) {
  if (mode === 'grammar') return lessons.map(lesson => ({
    mode, id:'grammar:'+lesson.id, prompt:lesson.question, hint:lesson.hint, lesson,
    answer:lesson.options[0], options:lesson.options,
  }));
  if (mode === 'kana') {
    const [script,group] = detail.split('-');
    return kanaGroups.flatMap(({rows},i) => {
      if (group && Number(group)!==i) return [];
      return rows.flat().filter(Boolean).flatMap(kana => (script ? [script] : ['h','k']).map(s=>({
        mode, id:'kana:'+kana[s], prompt:kana[s], answer:kana.r, read:kana.h, kana,
      })));
    });
  }
  const rows = [];
  for (const word of bank) {
    const {t,k,meaning,examples} = word;
    const base = {mode, id:mode+':'+t, prompt:t, word, read:k || t};
    if (mode === 'review' && (k || meaning)) rows.push({...base,answer:k || meaning});
    if (mode === 'meaning' && meaning) rows.push({...base,answer:meaning});
    if (mode === 'reading' && k && toHiragana(k)!==toHiragana(t)) rows.push({...base,answer:toHiragana(k)});
    if (mode === 'listening' && k) rows.push({...base,prompt:toHiragana(k),answer:t});
    if (mode === 'lyrics') {
      const ex = examples?.find(x=>x.form && x.text?.includes(x.form) && x.text !== x.form);
      if (ex) rows.push({...base, prompt:ex.text.replaceAll(ex.form,' ＿＿ '),answer:ex.form, hint:ex.zh, ex});
    }
  }
  return rows;
}

function choiceSet(q, pool) {
  if (q.mode === 'review') return q;
  if (q.options) return {...q, options:shuffle(q.options)};
  const choices = new Set([q.answer]);
  for (const other of pool) {
    if (q.prompt !== other.prompt && other.answer !== q.answer) choices.add(other.answer);
    if (choices.size === 4) break;
  }
  return choices.size >= 2 ? {...q, options:shuffle(choices)} : null;
}

export function makeRound(type, bank, profile, today) {
  const [mode,...args] = type.split('/');
  const detail = args.join('/');
  if (mode === 'review') {
    const {due,fresh} = reviewPlan(bank,profile,today);
    const left = profile.goal - (profile.days[today]?.total || 0);
    const limit = left > 0 ? Math.min(10,left) : 10;
    return questions(mode,[...due,...fresh].slice(0,limit),detail);
  }
  if (mode === 'errors') {
    const wanted = new Set(Object.entries(profile.cards).filter(([,s])=>s.wrong).map(([id])=>id));
    const rows = [];
    for (const key of new Set([...wanted].map(id=>id.split(':')[0]))) {
      const pool = shuffle(questions(key,bank,''));
      for (const q of pool) if (wanted.has(q.id)) rows.push(choiceSet(q,pool));
    }
    return shuffle(rows.filter(Boolean)).slice(0,10);
  }
  if (!Object.hasOwn(modes,mode)) return [];
  const pool = shuffle(questions(mode,bank,detail));
  const section = mode==='grammar' && detail ? pool.filter(q=>q.lesson.id===detail) : pool;
  const rows = [];
  for (const q of section.slice(0,10)) {
    const ready = choiceSet(q,shuffle(pool.slice(0,32)));
    if (ready) rows.push(ready);
  }
  return rows;
}
