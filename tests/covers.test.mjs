import test from 'node:test';
import assert from 'node:assert/strict';
import { coverRequest, matchAlbum, thumbnail } from '../public/js/covers.js';

test('网易云编号和后绑定歌词的编号优先于歌名，示例不联网', () => {
  assert.deepEqual(coverRequest({source:'netease', sourceId:42}), {id:'42',key:'n:42'});
  assert.equal(coverRequest({source:'local', lyricSource:{source:'netease',sourceId:'87'}}).id, '87');
  assert.equal(coverRequest({id:'studio-5', title:'示例'}), null);
  assert.equal(coverRequest({title:'https://example.org/music'}), null);
});

test('本地歌曲优先匹配同名同歌手的指定专辑，排除翻唱和同名误配', () => {
  const hits = [
    {id:1,title:'Blue Sky',artist:'other'},
    {id:2,title:'Blue Sky',artist:'ABC（別名）',album:'One'},
    {id:3,title:'Blue Sky',artist:'ABC',album:'Two'},
  ];
  const local = {title:'Ｂｌｕｅ Sky', artist:'ABC', source:'lrclib', sourceId:'555'};
  assert.equal(matchAlbum(coverRequest(local),hits).id,2);
  assert.equal(matchAlbum(coverRequest({...local,album:'Two'}),hits).id,3);
  assert.equal(matchAlbum(coverRequest({...local,artist:''}),hits),null);
  assert.equal(matchAlbum(coverRequest({...local,title:'Blue Sky Live'}),hits),null);
});

test('缩略图限定网易云 HTTPS 图片域名及尺寸', () => {
  assert.equal(thumbnail('https://p2.music.126.net/abc/cover.jpg?param=999y999'),
    'https://p2.music.126.net/abc/cover.jpg?param=192y192');
  for (const bad of ['file:///tmp/a','https://p1.music.126.net.example.org/a','http://p2.music.126.net/a','data:image/png;base64,','']) {
    assert.equal(thumbnail(bad),'');
  }
});
