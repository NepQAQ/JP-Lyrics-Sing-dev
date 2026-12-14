// 随应用分发的短曲。每行两小节，时间以节拍为基准，不依赖外部歌词接口。
import { wordKanaToRomaji } from './kana.js';
import { charWeights } from './timing.js';

const tracks = [
  ['星降る夜に', '夜空', 'ja', 96, 320448, [
    '星降る:ほしふる 夜に:よるに 君と:きみと|在星光洒落的夜里，与你一起',
    '海沿いの:うみぞいの 坂を:さかを 下りた:おりた|走下海边的斜坡',
    '風が:かぜが 髪を:かみを ほどいて|风吹散了发丝',
    '遠くで:とおくで 汽笛が:きてきが 鳴る:なる|远处响起了汽笛声',
    '小さな:ちいさな 光を:ひかりを 集めて:あつめて|把点点微光收集起来',
    '二人の:ふたりの 地図を:ちずを 描こう:えがこう|画一张属于我们的地图吧',
    '朝が:あさが 来る:くる その 前に:まえに|在清晨来临之前',
    'もう 一度:いちど 歌おう:うたおう|再唱一次吧',
  ]],
  ['海辺の列車', '夏の旅', 'ja', 112, 274752, [
    '白い:しろい 雲を:くもを 追いかけて:おいかけて|追着白云',
    '赤い:あかい 列車が:れっしゃが 走る:はしる|红色列车一路飞驰',
    '窓を:まどを 開けたら:あけたら 夏の:なつの 匂い:におい|推开车窗，夏天的气息扑面而来',
    '海が:うみが すぐ そこに ある|大海就在眼前',
    '切符の:きっぷの 裏に:うらに 書いた:かいた|写在车票背面的',
    '短い:みじかい 君への:きみへの 手紙:てがみ|是给你的一封短信',
    '次の:つぎの 駅で:えきで 降りたら:おりたら|等我在下一站下车',
    '笑顔で:えがおで 渡そう:わたそう|就笑着交给你吧',
  ]],
  ['Last Light', 'Sunset', 'en', 80, 384384, [
    'A ribbon of red on the wire|电线上挂着一缕红霞','The last little bus rolls by|末班巴士缓缓驶过',
    'We sit on the steps in the quiet|我们静静坐在台阶上','And count the birds in the sky|数着天上的飞鸟',
    'One for the road to the river|一只飞往河畔的小路','Two for the lights on the hill|两只飞向山上的灯火',
    'Three for the words I remember|三只带着我记得的话','The evening is warm and still|夜色温暖而安静',
  ]],
  ['桜の手紙', '花便り', 'ja', 90, 341760, [
    '春の:はるの 手紙が:てがみが 届いた:とどいた|收到了春天的来信','薄い:うすい 桃色の:ももいろの 封筒:ふうとう|淡桃色的信封',
    '開けば:ひらけば 桜の:さくらの 花が:はなが|打开时樱花瓣','机の:つくえの 上に:うえに 舞う:まう|在书桌上飞舞',
    '言葉は:ことばは たった 一つ:ひとつ|信里只写了一句','また ここで 会おう:あおう|在这里再见吧',
    '去年と:きょねんと 同じ:おなじ 木の:きの 下で:したで|就在去年的那棵树下','君を:きみを 待っている:まっている|我等着你',
  ]],
  ['바람의 노래', '초여름', 'ko', 106, 290304, [
    '바람이 내게 말을 걸어|风对我说话','초록빛 잎이 춤을 춰|绿叶翩翩起舞','눈을 감고 들어 봐|闭上眼听听吧','우리만 아는 노래를|那首只有我们知道的歌',
    '가벼운 발로 길을 따라|脚步轻快地沿路走','작은 숲으로 걸어가|走进小小的树林','오늘의 따뜻한 햇살을|把今天温暖的阳光','두 손에 담아 둘 거야|捧在双手里',
  ]],
  ['月と猫', '真夜中', 'ja', 75, 410112, [
    '屋根の:やねの 上で:うえで 黒い:くろい 猫が:ねこが|屋顶上的黑猫','丸い:まるい 月を:つきを 見てる:みてる|望着圆圆的月亮',
    '銀色の:ぎんいろの 魚が:さかなが 一匹:いっぴき|一条银色的鱼','夜の:よるの 空を:そらを 泳ぐ:およぐ|游过夜空',
    '静かな:しずかな 町の:まちの 時計が:とけいが|寂静小镇的时钟','十二時を:じゅうにじを 告げたら:つげたら|敲响十二点',
    '月も:つきも 猫も:ねこも 私も:わたしも|月亮、猫和我','同じ:おなじ 夢を:ゆめを 見る:みる|做着同一个梦',
  ]],
];

export const isStudy = id => /^studio-[0-5]$/.test(id);
export function coverIndex(id) {
  if (isStudy(id)) return Number(id.at(-1));
  return Array.from(String(id)).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9, 0);
}

function phrase(row, lang, index, span) {
  const [raw, zh] = row.split('|');
  const words = lang === 'ja' ? raw.split(' ').map(part => {
    const [t, k = t] = part.split(':');
    return { t, k, r: wordKanaToRomaji(t, k) };
  }) : null;
  const text = words ? words.map(w => w.t).join('') : raw;
  const time = index * span;
  const weights = charWeights({ text, words });
  const unit = span * 900 / weights.reduce((a,b) => a+b);
  let ms = time * 1000;
  const wordTiming = [...text].map((ch, i) => {
    const starttime = Math.round(ms);
    ms += weights[i] * unit;
    return { text: ch, starttime, endtime: Math.round(ms) };
  });
  return { id: 'line-' + index, text, words, zh, time, end: time + span, wordTiming };
}

export function studySongs() {
  return tracks.map(([title, artist, lang, bpm, size, rows], index) => {
    const span = 480 / bpm;
    const file = 'music/' + index + '.mp3';
    return {
      id: 'studio-' + index, title, artist, lang, source: 'studio', album: '原创练习曲',
      audio: { file, name: title + '.mp3', size, mime: 'audio/mpeg', bundled: true },
      lines: rows.map((row, i) => phrase(row, lang, i, span)),
      timeline: 'synced', syncInfo: { source: '练习节拍' }, duration: span * rows.length,
      createdAt: 1, updatedAt: 1, lastOpenedAt: 0, offset: 0,
    };
  });
}

const translations = {
  星降る:'繁星如雨般落下', 夜:'夜晚', 君:'你', 海沿い:'沿海', 坂:'坡道', 下りた:'走下了', 風:'风', 髪:'头发',
  ほどいて:'解开，松开', 遠く:'远处', 汽笛:'汽笛', 鳴る:'鸣响', 小さな:'小小的', 光:'光亮', 集めて:'收集起来',
  二人:'两个人', 地図:'地图', 描こう:'一起画吧', 朝:'清晨', 来る:'到来', その:'那个', 前:'之前', もう:'再', 一度:'一次', 歌おう:'一起唱吧',
  白い:'白色的', 雲:'云朵', 追いかけて:'追赶', 赤い:'红色的', 列車:'列车', 走る:'奔跑，行驶', 窓:'窗户', 開けたら:'打开后',
  夏:'夏天', 匂い:'气味', 海:'海洋', すぐ:'马上，很近', そこ:'那里', ある:'有，在', 切符:'车票', 裏:'背面', 書いた:'写下了',
  短い:'短的', 手紙:'信件', 次:'下一个', 駅:'车站', 降りたら:'下车后', 笑顔:'笑容', 渡そう:'交给对方吧',
  春:'春天', 届いた:'送到了', 薄い:'淡的，薄的', 桃色:'桃粉色', 封筒:'信封', 開けば:'如果打开', 桜:'樱花', 花:'花朵',
  机:'桌子', 上:'上面', 舞う:'飞舞', 言葉:'话语', たった:'仅仅', 一つ:'一个', また:'再一次', ここ:'这里', 会おう:'见面吧',
  去年:'去年', 同じ:'一样的', 木:'树', 下:'下面', 待っている:'正在等候', いる:'在，有',
  屋根:'屋顶', 黒い:'黑色的', 猫:'猫', 丸い:'圆的', 月:'月亮', 見てる:'正看着', 銀色:'银色', 魚:'鱼', 一匹:'一只，一条',
  空:'天空', 泳ぐ:'游泳', 静かな:'安静的', 町:'小镇', 時計:'钟表', 十二時:'十二点', 告げたら:'宣告后', 私:'我', 夢:'梦', 見る:'看，梦见',
};

// 只用于完全来自练习曲的词条，不写入用户笔记。
export function supplyStudyMeaning(entry) {
  if (!entry.meaning && entry.meaningSource !== 'user' && entry.songs.length &&
      entry.songs.every(s => isStudy(s.id)) && Object.hasOwn(translations, entry.t)) {
    entry.meaning = translations[entry.t];
    entry.meaningSource = 'study';
  }
}
