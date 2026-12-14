import test from 'node:test';
import assert from 'node:assert/strict';
import { kanaGroups, starter, lessons } from '../public/js/study-content.js';
import { dayNumber, readProfile, schedule, recordAnswer, stats, wordBank, makeRound, reviewPlan } from '../public/js/study-core.js';

test('日历用本地日期，跨月、跨年及闰日连续',()=>{
  const n = date=>dayNumber(new Date(...date));
  assert.equal(n([2026,0,1])-n([2025,11,31,23,59]),1);
  assert.equal(n([2024,2,1])-n([2024,1,28]),2);
});
test('答题结果只在次日以后推进复习间隔，遗忘会立即重新安排',()=>{
  const first = schedule(null,2,10);
  assert.equal(first.due,11);
  assert.deepEqual(schedule(first,3,10),first);
  const second = schedule(first,2,11);
  assert.equal(second.due,14);
  assert.equal(schedule(second,1,14).due,15);
  assert.equal(schedule(second,0,14).due,14);
  assert.equal(schedule(null,3,20).due,23);
});
test('目标与词源容错、连续学习、近七日统计与累计正确题数',()=>{
  const p=readProfile({goal:-1,source:'unknown'});
  assert.equal(p.source,'mixed');
  assert.equal(p.goal,10);
  for(const day of [1,8,8,9,10]) recordAnswer(p,'review:窓',day===9?0:2,day);
  const s=stats(p,11);
  assert.equal(s.streak,3);
  assert.equal(s.total,5);
  assert.equal(s.correct,4);
  assert.equal(s.wrong,0);
  assert.equal(stats(p,12).streak,0);
  assert.deepEqual(s.week.map(d=>d.total),[0,0,0,2,1,1,0]);
});
test('单词本优先，已移除词不会被内置词重新引入，保留用户释义',()=>{
  const bank=wordBank([{t:'朝',k:'あさ',meaning:'清早',starred:true},{t:'オレンジ',k:'',mistake:true},{t:'ABC'},{t:'사랑'}],{雲:{excluded:true}});
  assert.equal(bank.filter(w=>w.t==='朝').length,1);
  assert.equal(bank.find(w=>w.t==='朝').meaning,'清早');
  assert.ok(!bank.find(w=>['雲','ABC','사랑'].includes(w.t)));
  const p=readProfile({source:'library'});
  assert.deepEqual(reviewPlan(bank,p,10).fresh.map(w=>w.t),['オレンジ','朝']);
  recordAnswer(p,'review:朝',2,10);
  assert.equal(reviewPlan(bank,p,10).later[0].t,'朝');
  assert.equal(makeRound('review',bank,p,11)[0].word.t,'朝');
  p.source='starred';
  assert.equal(makeRound('review',bank,p,11).length,1);
});
test('每日学习按剩余目标出题，日目标完成后仍能加练',()=>{
  const p=readProfile({goal:5});
  recordAnswer(p,'grammar:wa',2,0);
  assert.equal(makeRound('review',starter,p,0).length,4);
  for(let i=0;i<4;i++) recordAnswer(p,'review:'+starter[i].t,2,0);
  assert.equal(makeRound('review',starter,p,0).length,10);
});
test('平片假名、浊音和拗音条目对应，专项题型有互不重复的备选答案',()=>{
  assert.deepEqual(kanaGroups.map(g=>g.rows.flat().filter(Boolean).length),[46,25,33]);
  assert.equal(starter.length,new Set(starter.map(w=>w.t)).size);
  for(const type of ['meaning','reading','listening','kana/h-0','kana/k-2','grammar']) {
    const round=makeRound(type,starter,readProfile(),1);
    assert.equal(round.length,10);
    for(const q of round) {
      assert.ok(q.options.includes(q.answer));
      assert.equal(new Set(q.options).size,4);
      if(type==='kana/k-2') assert.match(q.prompt,/^[ァ-ヶ]{2}$/u);
    }
  }
});
test('歌词挖空使用原句词形，保留歌曲与行号，题源不足时不产生假答案',()=>{
  const bank=['星','月','花','海'].map((t,i)=>({t,k:'かな',examples:[{form:t+'を',text:t+'を見た',lineId:i,songId:'song'}]}));
  const p = readProfile();
  assert.equal(makeRound('lyrics',bank,p,1).length,0);
  bank.forEach((w,i)=>w.examples[0].text+=i);
  const rows=makeRound('lyrics',bank,p,1);
  assert.equal(rows.length,4);
  for(const q of rows) {
    assert.ok(!q.prompt.includes(q.answer));
    assert.equal(q.answer,q.word.t+'を');
    assert.equal(q.ex.songId,'song');
  }
});
test('语法课程独立出题，各类型错题支持重练并在答对后移出',()=>{
  const p=readProfile();
  for(const lesson of lessons) {
    const qs=makeRound('grammar/'+lesson.id,[],p,1);
    assert.equal(qs.length,1);
    assert.equal(qs[0].answer,lesson.options[0]);
    assert.equal(new Set(qs[0].options).size,4);
  }
  const keys=['review:星','kana:キュ','grammar:mo','meaning:星'];
  for(const key of keys) recordAnswer(p,key,0,1);
  const missed=makeRound('errors',starter,p,1);
  assert.deepEqual(new Set(missed.map(q=>q.id)),new Set(keys));
  for(const q of missed) recordAnswer(p,q.id,2,2);
  assert.equal(makeRound('errors',starter,p,2).length,0);
});
