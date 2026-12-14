// DawnUI · https://github.com/csuyincs-creator/dawnui
// Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
// PolyForm Noncommercial 1.0.0 · https://polyformproject.org/licenses/noncommercial/1.0.0
// Adapted for real controls. No demo timers, state changes, or requests to the gallery.
import { bus } from '../../js/util.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const motion = () => !reduced.matches && !document.documentElement.classList.contains('motion-off');
const element = (tag, cls) => {
  const node = document.createElement(tag);
  node.className = cls;
  node.setAttribute('aria-hidden','true');
  return node;
};

// Leaf Tabs, set 04. Stretch the leading edge, then let the trailing edge catch up.
// Measure actual label widths in both layouts. Resizing must snap, not animate.
function leafTabs(group, selected) {
  const indicator = element('i','lt-ind');
  // Measure direct children. A caption's offset is relative to its label.
  const tabs = [...group.querySelectorAll(':scope > button, :scope > label')];
  group.prepend(indicator);
  group.classList.add('lt-seg');
  let previous;
  function align(animate) {
    const tab = tabs.find(selected);
    indicator.hidden = !tab?.offsetWidth;
    if (indicator.hidden) { previous = undefined; return; }
    const {offsetLeft:left, offsetTop:top, offsetHeight:height} = tab;
    const right = group.clientWidth - left - tab.offsetWidth;
    if (previous && previous.left === left && previous.right === right &&
        previous.top === top && previous.height === height) return;
    const [lead,trail] = left > previous?.left ? ['right','left'] : ['left','right'];
    indicator.style.transition = animate && previous && motion()
      ? lead+' .21s cubic-bezier(.5,0,.2,1), '+trail+' .33s cubic-bezier(.34,1.24,.64,1) .045s'
      : 'none';
    indicator.style.left = left+'px';
    indicator.style.right = right+'px';
    indicator.style.top = top+'px';
    indicator.style.height = height+'px';
    previous = {left,right,top,height};
  }
  const resize = new ResizeObserver(() => align(false));
  const active = new MutationObserver(() => align(true));
  resize.observe(group);
  for (const tab of tabs) {
    resize.observe(tab);
    if (tab.tagName === 'BUTTON') active.observe(tab,{attributes:true,attributeFilter:['class']});
  }
  align(false);
  return align;
}
document.querySelectorAll('.app-tabs,.views,.seg.source,.auth-tabs,.pl-tabs,.sr-tabs').forEach(group => {
  leafTabs(group, button => button.classList.contains('active'));
});
const settingTabs = [...document.querySelectorAll('#settings .seg')].map(group =>
  leafTabs(group, label => label.querySelector('input').checked)
);
bus.on('settings:rendered', () => settingTabs.forEach(align => align(true)));

// Rubber Search · focus either half of the same field.
const search = document.querySelector('.lib-filter-row');
search.classList.add('rs');
search.addEventListener('click', e => {
  if (!e.target.closest('input,select')) search.querySelector('input').focus();
});

// Sidebar Toggle and Fullscreen, set 08. The app owns aria-expanded and aria-pressed.
const side = element('span','e8-sb-top');
side.append(element('i',''));
document.getElementById('btn-sidebar').append(side);
const corners = element('span','e8-fs');
for (let i = 0; i < 4; i++) corners.append(element('i',''));
document.getElementById('btn-focus').append(corners);

// Equalizer, set 05. Move one small indicator when the library is filtered or sorted.
const list = document.getElementById('lib-list');
const eq = element('span','du-eq');
[.9,1.15,.75,1.3,.85].forEach((duration,i) => {
  const bar = element('i','');
  bar.style.animationDuration = duration+'s';
  bar.style.animationDelay = -i*.23+'s';
  eq.append(bar);
});
function markPlaying() { list.querySelector('.current .lib-more')?.append(eq); }
new MutationObserver(markPlaying).observe(list,{childList:true});
markPlaying();

// Squash Play and Next Track. Animate only the presentation layer.
const play = document.getElementById('btn-play');
play.addEventListener('click', () => {
  if (motion()) play.animate([
    {transform:'none'}, {transform:'translateY(2px) scale(1.05,.93)',offset:.3},
    {transform:'translateY(-1px) scale(.97,1.04)',offset:.65}, {transform:'none'}
  ],{duration:310,easing:'ease-out'});
});
const art = document.getElementById('track-art');
let last;
let slide;
bus.on('song:opened', ({id}) => {
  if (id === last) return;
  slide?.cancel();
  if (last && motion()) slide = art.animate([
    {transform:'translateX(12px) scale(.86) rotate(5deg)',opacity:0},
    {transform:'none',opacity:1}
  ],{duration:360,easing:'cubic-bezier(.2,.9,.3,1.12)'});
  last = id;
});
