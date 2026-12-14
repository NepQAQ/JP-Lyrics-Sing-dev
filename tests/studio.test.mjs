import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { studySongs, coverIndex, isStudy } from '../public/js/studies.js';
import { fmtTime } from '../public/js/util.js';
import { lineStart, findActiveLineIdx, retimeLines } from '../public/js/timing.js';

test('显示时间在舍入后正确进位',()=>{
  assert.equal(fmtTime(59.96),'01:00.0');
  assert.equal(fmtTime(119.8,0),'02:00');
  assert.equal(fmtTime(59.91),'00:59.9');
});

test('示例 ID 不会与普通曲库混淆，封面映射确定',()=>{
  assert.equal(isStudy('261212-431739'),false);
  assert.equal(isStudy('studio-11'),false);
  for (const s of studySongs()) {
    assert.ok(isStudy(s.id));
    assert.equal(coverIndex(s.id),Number(s.id.at(-1)));
    assert.equal(statSync(new URL('../public/'+s.audio.file, import.meta.url)).size,s.audio.size);
  }
});

test('练习曲全句覆盖，字符轴与节拍一致',()=>{
  for (const {lines,duration,lang} of studySongs()) {
    for (const [i,l] of lines.entries()) {
      assert.ok(l.zh);
      if (lang==='ja') {
        assert.equal(l.words.map(w=>w.t).join(''),l.text);
        assert.ok(l.words.every(w=>w.k && w.r));
      }
      assert.equal(l.wordTiming.map(w=>w.text).join(''),l.text);
      assert.equal(findActiveLineIdx(lines,lineStart(l)+0.01),i);
      assert.ok(l.wordTiming.at(-1).endtime<=duration*1000);
      assert.ok(l.wordTiming.every((w,i,ws)=>w.endtime>=w.starttime && (!i || ws[i-1].endtime<=w.starttime)));
    }
  }
});

test('不同设备初始化时示例行不共用可编辑对象',()=>{
  const first = studySongs()[0];
  first.lines[0].words[0].k = '';
  assert.ok(studySongs()[0].lines[0].words[0].k);
});

test('部分打轴保留后续句和逐字时间，缩短间隔不会挤到下一句',()=>{
  const {lines} = studySongs()[0];
  const moved = retimeLines(lines,[1,3]);
  assert.equal(lineStart(moved[0]),1);
  assert.equal(moved[0].wordTiming.at(-1).endtime,3000);
  assert.equal(lineStart(moved[1]),3);
  assert.deepEqual(moved.slice(2),lines.slice(2));
  assert.equal(lineStart(lines[0]),0);
  assert.equal(lineStart(retimeLines(lines,[8])[1]),13);
  assert.throws(()=>retimeLines(lines,[4,3]), /递增/);
  assert.throws(()=>retimeLines(lines,[1,1]), /递增/);
});
