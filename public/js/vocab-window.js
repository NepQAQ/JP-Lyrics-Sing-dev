// 每组占满一行网格，空组仅保留高度。12 可被布局支持的 1–4 列整除。
const PAGE = 12;
let observer;

export function releaseWordRows() {
  observer?.disconnect();
  observer = null;
}

export function mountWordRows(box, entries, makeRow) {
  releaseWordRows();
  if (entries.length <= PAGE || typeof IntersectionObserver === 'undefined') {
    box.replaceChildren(...entries.map(makeRow));
    return;
  }
  const visible = new Set();
  const render = page => {
    if (page.childElementCount) return;
    const start = Number(page.dataset.start);
    page.style.removeProperty('height');
    page.replaceChildren(...entries.slice(start, start + PAGE).map(makeRow));
  };
  function recycle(page) {
    if (!page.childElementCount || visible.has(page) || page.contains(document.activeElement)) return;
    const height = page.offsetHeight;
    if (!height) return;
    page.style.height = height + 'px';
    page.replaceChildren();
  }
  const watcher = new IntersectionObserver(changes => {
    if (observer !== watcher) return;
    for (const {target, isIntersecting} of changes) {
      if (isIntersecting) {
        visible.add(target);
        render(target);
      } else {
        visible.delete(target);
        recycle(target);
      }
    }
  }, {root: document.getElementById('vocab'), rootMargin: '520px 0px'});
  observer = watcher;
  const groups = document.createDocumentFragment();
  for (let start = 0; start < entries.length; start += PAGE) {
    const page = document.createElement('div');
    page.className = 'vb-page';
    page.dataset.start = start;
    // 保留正在编辑的输入框，失焦自动保存后才回收。
    page.addEventListener('focusout', () => setTimeout(() => recycle(page), 0));
    if (!start) render(page);
    groups.append(page);
    watcher.observe(page);
  }
  box.replaceChildren(groups);
}
