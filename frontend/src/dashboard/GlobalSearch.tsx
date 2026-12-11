import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Search, X} from 'lucide-react';
import {useDismiss} from './useDismiss';

type Api = (path: string, method?: string, body?: object) => Promise<any>;
type StockRow = {company: string; material: string; thickness_mm: string; sheet_size: string; location_code: string; available: number};
type Piece = {name: string; material: string; thickness_mm: string; width_mm: number; length_mm: number; section: string; status: string};
type QueueItem = {job_name: string; program_no: string; material: string; thickness_mm: string; sheet_size: string; job_company?: string | null};
type Done = {name: string; company: string | null; closed_at: string | null};
type Hit = {group: string; title: string; sub: string; page: string};

type Props = {pages: {id: string; label: string}[]; rows: StockRow[]; api: Api; canJobs: boolean; onGo: (page: string) => void; tick: number};

// Every word typed must appear somewhere in the result: "ss304 1.2" finds SS304 1.2 mm lines.
const words = (q: string) => q.toLowerCase().replace(/\bmm\b/g, ' ').split(/\s+/).filter(Boolean);
const matches = (hay: string, ws: string[]) => { const h = hay.toLowerCase(); return ws.every(w => h.includes(w)); };

export default function GlobalSearch({pages, rows, api, canJobs, onGo, tick}: Props) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [sheet, setSheet] = useState(false), [idx, setIdx] = useState(0);
  const [pieces, setPieces] = useState<Piece[] | null>(null), [queue, setQueue] = useState<QueueItem[] | null>(null), [done, setDone] = useState<Done[] | null>(null);
  const ref = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => { setOpen(false); setSheet(false); }, []);
  useDismiss(ref, open || sheet, close);

  // Leftovers and the queue are fetched when the person starts searching, then reused.
  const load = () => {
    if (!pieces) api('/leftovers?state=open').then(r => setPieces(r.items)).catch(() => setPieces([]));
    if (canJobs && !queue) api('/jobs/queue').then(r => setQueue(r.items)).catch(() => setQueue([]));
    // Finished jobs too, so a job that has gone for bending can still be found.
    if (canJobs && !done) api('/jobs?state=done').then(r => setDone(r.items)).catch(() => setDone([]));
  };
  // Something changed (live tick): refresh what is on screen now, otherwise forget it so the next search fetches fresh.
  useEffect(() => {
    if (!open && !sheet) { setPieces(null); setQueue(null); setDone(null); return; }
    if (pieces) api('/leftovers?state=open').then(r => setPieces(r.items)).catch(() => {});
    if (queue) api('/jobs/queue').then(r => setQueue(r.items)).catch(() => {});
    if (done) api('/jobs?state=done').then(r => setDone(r.items)).catch(() => {});
  }, [tick]); // eslint-disable-line
  // Ctrl+K (Cmd+K on a Mac) jumps to the search box from anywhere.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSheet(true); setOpen(true); load(); setTimeout(() => input.current?.focus(), 0); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });

  const hits = useMemo<Hit[]>(() => {
    const ws = words(q); if (!ws.length) return [];
    const out: Hit[] = [];
    out.push(...pages.filter(p => matches(p.label, ws)).slice(0, 3).map(p => ({group: 'Pages', title: p.label, sub: 'Open page', page: p.id})));
    if (queue) {
      const seen = new Set<string>();
      for (const p of queue) {
        const k = p.job_name + '|' + p.program_no; if (seen.has(k)) continue;
        if (matches(`${p.job_name} program ${p.program_no} ${p.material} ${Number(p.thickness_mm)} ${p.sheet_size} ${p.job_company || ''}`, ws)) {
          seen.add(k); out.push({group: 'Laser queue', title: `${p.job_name}, program ${p.program_no}`, sub: `${p.material} ${Number(p.thickness_mm)} mm ${p.sheet_size}${p.job_company ? ', ' + p.job_company : ''}`, page: 'Job Queue'});
        }
        if (out.filter(x => x.group === 'Laser queue').length >= 4) break;
      }
    }
    if (done) out.push(...done.filter(j => matches(`${j.name} ${j.company || ''} finished`, ws)).slice(0, 3)
      .map(j => ({group: 'Finished jobs', title: j.name, sub: `Cutting completed${j.closed_at ? ' ' + new Date(j.closed_at).toLocaleDateString('en-GB',{day: 'numeric', month: 'short'}) : ''}${j.company ? ', ' + j.company : ''}`, page: 'Jobs'})));
    if (pieces) out.push(...pieces.filter(l => matches(`${l.name} ${l.material} ${Number(l.thickness_mm)} ${l.section} leftover`, ws)).slice(0, 4)
      .map(l => ({group: 'Leftovers', title: l.name, sub: `${l.material} ${Number(l.thickness_mm)} mm, ${l.width_mm} × ${l.length_mm} mm, section ${l.section}${l.status === 'reserved' ? ', kept for a job' : ''}`, page: 'Leftovers'})));
    const lines = new Map<string, StockRow[]>();
    rows.forEach(r => { const k = `${r.material} ${Number(r.thickness_mm)} mm ${r.sheet_size}`; lines.set(k, [...(lines.get(k) || []), r]); });
    [...lines].filter(([k, rs]) => matches(k + ' ' + rs.map(r => r.location_code + ' ' + r.company).join(' '), ws)).slice(0, 4).forEach(([k, rs]) => {
      const cos = [...new Set(rs.map(r => r.company))].sort().map(c => `${c} ${rs.filter(r => r.company === c).reduce((n, r) => n + r.available, 0)}`).join(', ');
      out.push({group: 'Full sheets', title: k, sub: `${cos}; racks ${[...new Set(rs.map(r => r.location_code))].join(', ')}`, page: 'Full Sheets'});
    });
    return out.slice(0, 12);
  }, [q, pages, rows, pieces, queue, done]);

  useEffect(() => setIdx(0), [q]);
  const go = (h: Hit) => { onGo(h.page); setQ(''); close(); input.current?.blur(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && hits[idx]) { e.preventDefault(); go(hits[idx]); }
  };
  let last = '';
  return <div className={'tbSearch' + (sheet ? ' sheet' : '')} ref={ref}>
    <button type="button" className="tbIconBtn searchOpenBtn" aria-label="Search" onClick={() => { setSheet(true); setOpen(true); load(); setTimeout(() => input.current?.focus(), 0); }}><Search size={19} aria-hidden="true"/></button>
    <div className="searchBox" role="combobox" aria-expanded={open && q.length > 0} aria-haspopup="listbox" aria-owns="searchResults">
      <Search size={17} className="searchIcon" aria-hidden="true"/>
      <input ref={input} type="search" value={q} placeholder="Search jobs, leftovers, sheets, pages…" aria-label="Search" aria-autocomplete="list"
        aria-controls="searchResults" aria-activedescendant={hits[idx] ? `sr-${idx}` : undefined}
        onFocus={() => { setOpen(true); load(); }} onChange={e => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey}/>
      <kbd className="searchKbd" aria-hidden="true">Ctrl K</kbd>
      <button type="button" className="tbIconBtn searchCloseBtn" aria-label="Close search" onClick={() => { setQ(''); close(); }}><X size={18} aria-hidden="true"/></button>
    </div>
    {open && q.trim() && <div className="tbDrop searchDrop">
      {hits.length === 0
        ? <p className="tbEmpty">Nothing matches “{q.trim()}”. Try a job number, an FT name, a material or a rack.</p>
        : <ul id="searchResults" role="listbox" aria-label="Search results">{hits.map((h, i) => {
            const head = h.group !== last; last = h.group;
            return <li key={h.group + h.title + i} role="presentation">
              {head && <span className="srGroup">{h.group}</span>}
              <button type="button" id={`sr-${i}`} role="option" aria-selected={i === idx} className={i === idx ? 'srHit on' : 'srHit'}
                onMouseEnter={() => setIdx(i)} onClick={() => go(h)}><b>{h.title}</b><small>{h.sub}</small></button>
            </li>;
          })}</ul>}
    </div>}
  </div>;
}
