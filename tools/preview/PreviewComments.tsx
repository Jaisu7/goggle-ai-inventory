// Preview only: comment on one part of the app (a button, a number card, a box, a table).
// Uses the Claude page's own comment box. Each comment remembers who was signed in, which page,
// and which part, so it can be found again and so Claude knows exactly what it is about.
import {useEffect, useRef, useState} from 'react';
import {previewUsers} from './mockApi';

type View = {username: string; name: string; role: string; page: string};
type Thread = {id: string; anchor: string; resolved: boolean; active: boolean};
type Go = {username: string; page: string};

const PICK = '.statCard, button, a[href], input, select, textarea, .metric, .actionTile, .reviewLine, .statusChip, .coChip, .sticker, table, .formPanel, section, header, aside nav, aside footer, aside .brand, .loginHero, form';
const BOX = 'section, .panel, .formPanel, form, aside, .loginHero';

const view = (): View => (window as any).__previewView || {username: '-', name: 'Not signed in', role: '', page: 'Sign-in'};
const clean = (t: string | null | undefined, n = 48) => {
  const s = (t || '').replace(/\s+/g, ' ').replace(/\d+/g, '#').replace(/[|]/g, '/').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const firstLine = (el: Element) => clean((el as HTMLElement).innerText?.split('\n').find(x => x.trim()) || el.textContent);
// A box is named by its title. A title that is data (a job number) is skipped for the box's tag,
// such as "CUT THIS FIRST", so the name stays the same when the data changes.
const heading = (box: Element) => {
  if (box.matches('.dashHeader')) return 'Greeting and main buttons';
  for (const h of Array.from(box.querySelectorAll('h1, h2, h3, legend, .panelHead b, .panelHead strong, .statusChip, b, strong'))) {
    const t = clean(h.textContent);
    if (t && !t.includes('#') && /[a-z]{3}/i.test(t)) return t;
  }
  return firstLine(box);
};
function nameOf(el: Element): string {
  if (el.matches('.metric, .statCard')) {
    const lines = ((el as HTMLElement).innerText || '').split('\n').map(x => x.trim()).filter(x => x && !/^[\d.,\s%]+$/.test(x));
    return `Number card "${clean(lines[0])}"`;
  }
  if (el.matches('button, a[href]')) return `Button "${clean(el.textContent) || el.getAttribute('aria-label') || 'icon'}"`;
  if (el.matches('input, select, textarea')) {
    const lab = el.closest('label');
    const t = lab ? clean(lab.firstChild?.textContent || lab.textContent) : clean(el.getAttribute('placeholder') || el.getAttribute('aria-label'));
    return `Field "${t || 'input'}"`;
  }
  if (el.matches('.metric')) {
    const lines = ((el as HTMLElement).innerText || '').split('\n').map(x => x.trim()).filter(x => x && !/^[\d.,\s%]+$/.test(x));
    return `Number card "${clean(lines[0])}"`;
  }
  if (el.matches('table')) return `Table (${Array.from(el.querySelectorAll('th')).slice(0, 3).map(t => clean(t.textContent, 18)).join(', ') || 'rows'})`;
  if (el.matches('header')) return 'Page heading';
  if (el.matches('aside nav')) return 'Side menu';
  if (el.matches('aside footer')) return 'Signed-in box';
  if (el.matches('aside .brand')) return 'Logo';
  if (el.matches('.loginHero')) return 'Sign-in picture';
  if (el.matches(BOX)) return `Box "${heading(el)}"`;
  if (el.matches('.reviewLine')) return `Line "${firstLine(el)}"`;
  return `"${firstLine(el)}"`;
}
function keyOf(el: Element) {
  const box = el.parentElement?.closest(BOX);
  const inner = nameOf(el);
  return box && !box.matches('aside') ? `Box "${heading(box)}" › ${inner}` : inner;
}
const bytes = (s: string) => new TextEncoder().encode(s).length;
const cut = (s: string, max: number) => { while (bytes(s) > max) s = s.slice(0, -2) + '…'; return s; };
const parse = (a: string) => { const i = a.indexOf('|'), j = a.indexOf('|', i + 1); return i < 0 || j < 0 ? null : {username: a.slice(0, i), page: a.slice(i + 1, j), key: a.slice(j + 1)}; };
const nameFor = (u: string) => u === '-' ? 'the sign-in page' : (previewUsers().find(p => p.username === u)?.display_name || u);
const visible = (el: Element) => (el as HTMLElement).getClientRects().length > 0;
const root = () => document.getElementById('root');

function find(anchor: string): Element | null {
  const a = parse(anchor), v = view();
  if (!a || a.username !== v.username || a.page !== v.page) return null;
  for (const el of Array.from(root()?.querySelectorAll(PICK) || [])) if (visible(el) && keyOf(el) === a.key) return el;
  return null;
}
const point = (el: Element) => { const r = el.getBoundingClientRect(); return {x: r.right + scrollX - 12, y: r.top + scrollY + 12}; };

export default function PreviewComments() {
  const [ready, setReady] = useState(false), [picking, setPicking] = useState(false), [shellMode, setShellMode] = useState(false);
  const [note, setNote] = useState<{text: string; go?: Go} | null>(null);
  const ca = useRef<any>(null), threads = useRef<Thread[]>([]), active = useRef(false), hover = useRef<Element | null>(null), raf = useRef(0);
  active.current = picking || shellMode;

  const place = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (!ca.current) return;
      const m: Record<string, {x: number; y: number} | null> = {};
      for (const t of threads.current) { const el = find(t.anchor); m[t.id] = el ? point(el) : null; }
      try { ca.current.placed(m); } catch { /* the page keeps working without pins */ }
    });
  };
  const reveal = (id: string) => {
    const t = threads.current.find(x => x.id === id); if (!t) return;
    const el = find(t.anchor);
    if (el) { el.scrollIntoView({block: 'center', behavior: 'smooth'}); setTimeout(place, 450); return; }
    const a = parse(t.anchor); if (!a) return;
    setNote({text: a.username === '-' ? 'This comment is on the sign-in page.' : `This comment is on ${nameFor(a.username)}'s screen: ${a.page}.`, go: {username: a.username, page: a.page}});
  };

  // Connect to the Claude page's comments. Anywhere it is not offered, the preview works as before.
  useEffect(() => {
    let dead = false;
    (async () => {
      const c = (window as any).claude; if (!c?.use) return;
      const cm = await c.use('comments').catch(() => null);
      if (!cm || dead || typeof cm.customAnchors !== 'function') return;
      try {
        const h = await cm.customAnchors({
          mode: (on: boolean) => { setShellMode(on); if (!on) { threads.current = []; } place(); },
          threads: (list: Thread[]) => { threads.current = list; place(); },
          reveal: (id: string) => reveal(id),
        });
        if (dead) { h.release(); return; }
        ca.current = h; setReady(true); place();
      } catch { /* not offered in this view */ }
    })();
    return () => { dead = true; try { ca.current?.release(); } catch { /* gone */ } };
  }, []);

  // Pins follow the parts they belong to as pages change and lists refresh.
  useEffect(() => {
    const again = () => place();
    const mo = new MutationObserver(again); const r = root(); if (r) mo.observe(r, {childList: true, subtree: true});
    window.addEventListener('preview-view', again); window.addEventListener('resize', again);
    return () => { mo.disconnect(); window.removeEventListener('preview-view', again); window.removeEventListener('resize', again); };
  }, []);

  // While commenting, a click picks a part of the page instead of pressing it.
  useEffect(() => {
    const target = (e: Event) => {
      const t = e.target as Element | null;
      if (!t || !(t instanceof Element) || t.closest('[data-uncommentable]') || !root()?.contains(t)) return null;
      return t.closest(PICK);
    };
    const block = (e: Event) => { if (active.current && target(e)) { e.preventDefault(); e.stopPropagation(); } };
    const click = (e: MouseEvent) => {
      if (!active.current) return;
      const el = target(e); if (!el) return;
      e.preventDefault(); e.stopPropagation();
      const v = view(), key = keyOf(el);
      const anchor = cut(`${v.username}|${v.page}|${key}`, 250);
      const label = cut(`${v.name} · ${v.page} · ${key}`, 126);
      const detail = cut(`Clickable preview of the Fastrack app. Signed in as ${v.name}${v.role ? ` (${v.role})` : ''}, page "${v.page}". Part: ${key}. It shows: ${clean((el as HTMLElement).innerText, 260)}`, 510);
      setPicking(false); hover.current?.classList.remove('cmtHover'); hover.current = null;
      ca.current?.compose(anchor, el, {label, detail}).catch(() => {});
    };
    const move = (e: MouseEvent) => {
      const el = active.current ? target(e) : null;
      if (el === hover.current) return;
      hover.current?.classList.remove('cmtHover'); hover.current = el; el?.classList.add('cmtHover');
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicking(false); };
    document.addEventListener('click', click, true);
    for (const t of ['mousedown', 'pointerdown', 'submit']) document.addEventListener(t, block, true);
    document.addEventListener('mousemove', move, true); document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', click, true);
      for (const t of ['mousedown', 'pointerdown', 'submit']) document.removeEventListener(t, block, true);
      document.removeEventListener('mousemove', move, true); document.removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('cmtActive', picking || shellMode);
    if (!picking && !shellMode) { hover.current?.classList.remove('cmtHover'); hover.current = null; }
  }, [picking, shellMode]);

  if (!ready) return null;
  return <div className="cmtUi" data-uncommentable>
    {note && <div className="cmtNote" role="status"><span>{note.text}</span>
      {note.go && <button onClick={() => { window.dispatchEvent(new CustomEvent('preview-goto', {detail: note.go})); setNote(null); setTimeout(place, 900); }}>Go there</button>}
      <button className="cmtClose" aria-label="Close" onClick={() => setNote(null)}>×</button></div>}
    {(picking || shellMode) && <div className="cmtHint">Click the button, number, box or table you want to comment on. Press Esc to stop.</div>}
    <button className={'cmtFab' + (picking ? ' on' : '')} aria-pressed={picking} onClick={() => { setNote(null); setPicking(p => !p); }}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/></svg>
      {picking ? 'Cancel' : 'Comment on a part'}
    </button>
  </div>;
}
