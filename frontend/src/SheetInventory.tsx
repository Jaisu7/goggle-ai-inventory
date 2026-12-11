import {useEffect, useMemo, useState} from 'react';
import {ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Search} from 'lucide-react';
import Tabs from './dashboard/Tabs';
import StockDrawer from './dashboard/StockDrawer';
import {EVENT, type Tx} from './dashboard/RecentActivityTable';
import {LiveNum} from './Motion';
import {openFile} from './files';

type Reorder = {company: string; material: string; thickness_mm: string; sheet_size: string; available: number; need: number; min_qty: number; order: number};
// What to order (8 Dec 2026): every line that is low once the queue has its sheets. Order = queue needs
// + twice the low-stock level - in stock, so the line is not low again as soon as the delivery comes.
function ReorderPanel({api, onClose}: {api: Api; onClose: () => void}) {
  const [items, setItems] = useState<Reorder[] | null>(null), [err, setErr] = useState(''), [msg, setMsg] = useState('');
  useEffect(() => { api('/reports/reorder').then(d => setItems(d.items)).catch(e => setErr((e as Error).message)); }, [api]);
  const today = new Date().toLocaleDateString('en-CA'), total = (items || []).reduce((a, x) => a + x.order, 0);
  return <div className="reorderPanel">
    <div className="reorderHead"><div><h3>Reorder List</h3><small>Low once the queue has its sheets. Order = queue needs + 2 × low level − in stock.</small></div>
      <div className="reorderBtns"><button type="button" className="primary" disabled={!items?.length} onClick={() => { setMsg(''); openFile('/api/reports/reorder.xlsx', `reorder-${today}.xlsx`).then(setMsg).catch(e => setErr((e as Error).message)); }}>Excel for the supplier</button><button type="button" onClick={onClose}>Close</button></div></div>
    {err && <p className="error">{err}</p>}{msg && <p className="positive">{msg}</p>}
    {items && (items.length === 0 ? <p className="okLine">Nothing to order: no line is low.</p> :
      <div className="scroll"><table className="invTable nocards"><thead><tr><th>Company</th><th>Sheet</th><th className="num">To order</th><th className="num">In stock</th><th className="num">Queue needs</th><th className="num">Low at</th></tr></thead>
        <tbody>{items.map(x => <tr key={[x.company, x.material, x.thickness_mm, x.sheet_size].join('|')}><td>{x.company}</td><td><b>{x.material}</b> {Number(x.thickness_mm)} mm · {x.sheet_size}</td><td className="num"><b>{x.order}</b></td><td className="num">{x.available}</td><td className="num">{x.need || '–'}</td><td className="num">{x.min_qty}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={2}><b>Total</b></td><td className="num"><b>{total}</b></td><td colSpan={3}/></tr></tfoot></table></div>)}
  </div>;
}

type Api = (path: string, method?: string, body?: object) => Promise<any>;
export type Balance = {id: number | string; company: string; material: string; thickness_mm: string; sheet_size: string; location_code: string; available: number; issued: number};
type Catalog = {size_details?: {code: string; width_mm: number; length_mm: number}[]} | null;
type Level = {material: string; thickness_mm: string; sheet_size: string; min_qty: number};
type Line = {key: string; company: string; material: string; thickness_mm: string; sheet_size: string; total: number; racks: {code: string; n: number}[]; min: number; status: 'ok' | 'low' | 'out'};
type Sort = 'sheet' | 'company' | 'total';

const STATUS: Record<Line['status'], [string, string]> = {ok: ['In stock', 'ok'], low: ['Low', 'low'], out: ['Out', 'out']};
const sheetName = (x: {material: string; thickness_mm: string; sheet_size: string}) => `${x.material} ${x.thickness_mm} mm ${x.sheet_size}`;
const num = (s: string) => Number(s) || 0;

/** Full sheets, one line per company, material, thickness and size: how many, where, and whether it is running low. */
export default function SheetInventory({rows, transactions, catalog, api, can, navigate}: {
  rows: Balance[]; transactions: Tx[]; catalog: Catalog; api: Api; can: (p: string) => boolean; navigate: (page: string) => void;
}) {
  const [reorder, setReorder] = useState(false);
  const [levels, setLevels] = useState<{def: number; list: Level[]}>({def: 2, list: []});
  const [q, setQ] = useState(''), [co, setCo] = useState(''), [mat, setMat] = useState(''), [th, setTh] = useState('');
  const [show, setShow] = useState<'all' | 'low' | 'out'>('all'), [view, setView] = useState<'sheet' | 'rack'>('sheet');
  const [sort, setSort] = useState<{k: Sort; up: boolean}>({k: 'sheet', up: true}), [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api('/settings').then(s => setLevels({def: Number(s.low_stock_default ?? 2), list: s.levels || []})).catch(() => { /* default level */ });
  }, [api]);

  // One line per company + sheet, racks gathered under it; the low level comes from Settings.
  const lines = useMemo(() => {
    const map = new Map<string, Line>();
    for (const b of rows) {
      const key = [b.company, b.material, b.thickness_mm, b.sheet_size].join('|');
      let l = map.get(key);
      if (!l) {
        const lv = levels.list.find(x => x.material === b.material && num(x.thickness_mm) === num(b.thickness_mm) && x.sheet_size === b.sheet_size);
        l = {key, company: b.company, material: b.material, thickness_mm: b.thickness_mm, sheet_size: b.sheet_size, total: 0, racks: [], min: lv ? lv.min_qty : levels.def, status: 'ok'};
        map.set(key, l);
      }
      l.total += b.available;
      if (b.available > 0) l.racks.push({code: b.location_code, n: b.available});
    }
    for (const l of map.values()) { l.status = l.total === 0 ? 'out' : l.total <= l.min ? 'low' : 'ok'; l.racks.sort((a, b) => a.code.localeCompare(b.code)); }
    return [...map.values()];
  }, [rows, levels]);

  const companies = useMemo(() => [...new Set(rows.map(r => r.company))].sort(), [rows]);
  // SS304 is the shop's main grade: always first in the list.
  const materials = useMemo(() => [...new Set(rows.map(r => r.material))].sort((a, b) => Number(b === 'SS304') - Number(a === 'SS304') || a.localeCompare(b)), [rows]);
  const thicknesses = useMemo(() => [...new Set(rows.filter(r => !mat || r.material === mat).map(r => r.thickness_mm))].sort((a, b) => num(a) - num(b)), [rows, mat]);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const base = lines.filter(l => (!co || l.company === co) && (!mat || l.material === mat) && (!th || num(l.thickness_mm) === num(th))
    && words.every(w => `${sheetName(l)} ${l.company} ${l.racks.map(r => r.code).join(' ')}`.toLowerCase().includes(w)));
  const counts = {all: base.filter(l => l.status !== 'out').length, low: base.filter(l => l.status === 'low').length, out: base.filter(l => l.status === 'out').length};
  const shown = base.filter(l => show === 'all' ? l.status !== 'out' : l.status === show);
  const order = (a: Line, b: Line) => {
    const r = sort.k === 'total' ? a.total - b.total : sort.k === 'company' ? a.company.localeCompare(b.company) || sheetName(a).localeCompare(sheetName(b))
      : a.material.localeCompare(b.material) || num(a.thickness_mm) - num(b.thickness_mm) || a.sheet_size.localeCompare(b.sheet_size) || a.company.localeCompare(b.company);
    return sort.up ? r : -r;
  };
  const sorted = [...shown].sort(order);
  const total = shown.reduce((a, l) => a + l.total, 0);
  const byCo = companies.map(c => [c, shown.filter(l => l.company === c).reduce((a, l) => a + l.total, 0)] as const);

  // By rack: every shelf that holds sheets, in rack order.
  const rackRows = rows.filter(b => b.available > 0 && shown.some(l => l.key === [b.company, b.material, b.thickness_mm, b.sheet_size].join('|')))
    .sort((a, b) => a.location_code.localeCompare(b.location_code, undefined, {numeric: true}) || a.material.localeCompare(b.material));

  const sortBtn = (k: Sort, label: string) => {
    const on = sort.k === k, Icon = on ? (sort.up ? ArrowUp : ArrowDown) : ArrowUpDown;
    return <button type="button" className={'sortBtn' + (on ? ' on' : '')} aria-label={`Sort by ${label}`} onClick={() => setSort(s => ({k, up: s.k === k ? !s.up : k !== 'total'}))}>{label}<Icon size={14} aria-hidden="true"/></button>;
  };
  const dims = (code: string) => { const d = catalog?.size_details?.find(x => x.code === code); return d ? `${d.width_mm} × ${d.length_mm} mm` : ''; };
  const line = lines.find(l => l.key === open) || null;
  // The drawer asks the server for this sheet's own movements: the page-wide list holds only the latest 150 of all sheets.
  const [own, setOwn] = useState<{key: string; items: Tx[] | null} | null>(null);
  const canHistory = can('history.view');
  useEffect(() => {
    if (!line || !canHistory) return;
    let live = true;
    const qs = new URLSearchParams({company: line.company, material: line.material, thickness_mm: line.thickness_mm, sheet_size: line.sheet_size});
    api('/transactions?' + qs).then(r => { if (live) setOwn({key: line.key, items: r.items}); }).catch(() => { if (live) setOwn({key: line.key, items: null}); });
    return () => { live = false; };
  }, [api, line?.key, line?.total, canHistory]); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = !!line && own?.key === line.key, failed = loaded && !own!.items;
  const history = line ? (loaded && own!.items ? own!.items : transactions.filter(t => t.company === line.company && t.material === line.material && num(t.thickness_mm) === num(line.thickness_mm) && t.sheet_size === line.sheet_size))
    .filter(t => EVENT[t.action]).slice(0, 8) : [];
  const clear = () => { setQ(''); setCo(''); setMat(''); setTh(''); setShow('all'); };
  const filtered = !!(q || co || mat || th);

  return <section className="panel invPanel">
    <div className="invHead">
      <div><h2>Full-sheet stock</h2>
        <p className="invSum"><b><LiveNum n={total}/></b> sheets{byCo.map(([c, n]) => <span key={c}>{c} <b>{n}</b></span>)}<span>{shown.length} line{shown.length === 1 ? '' : 's'}</span></p></div>
      <div className="invHeadRight">{can('stock.receive') && !reorder && <button type="button" className="reorderBtn" onClick={() => setReorder(true)}>Reorder List</button>}
      <Tabs label="Show" value={show} onChange={setShow} options={[['all', `In stock (${counts.all})`], ['low', `Low (${counts.low})`], ['out', `Out (${counts.out})`]] as const}/></div>
    </div>
    {reorder && <ReorderPanel api={api} onClose={() => setReorder(false)}/>}

    <div className="tableTools invTools">
      <label className="toolSearch"><Search size={16} aria-hidden="true"/><span className="sr">Search stock</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search: SS304 1.2, 4x8, A1…"/></label>
      <label><span className="sr">Company</span><select value={co} onChange={e => setCo(e.target.value)}><option value="">Both companies</option>{companies.map(c => <option key={c}>{c}</option>)}</select></label>
      <label><span className="sr">Material</span><select value={mat} onChange={e => { setMat(e.target.value); setTh(''); }}><option value="">All materials</option>{materials.map(m => <option key={m}>{m}</option>)}</select></label>
      <label><span className="sr">Thickness</span><select value={th} onChange={e => setTh(e.target.value)}><option value="">All thicknesses</option>{thicknesses.map(t => <option key={t} value={t}>{t} mm</option>)}</select></label>
      <Tabs label="View" value={view} onChange={setView} options={[['sheet', 'By sheet'], ['rack', 'By rack']] as const}/>
    </div>

    {view === 'sheet' ? <div className="scroll"><table className="invTable">
      <thead><tr><th>{sortBtn('sheet', 'Sheet')}</th><th>{sortBtn('company', 'Company')}</th><th>Racks</th><th className="num">{sortBtn('total', 'Sheets')}</th><th>Status</th><th><span className="sr">Open</span></th></tr></thead>
      <tbody>{sorted.map(l => <tr key={l.key} className={'invRow ' + l.status} tabIndex={0} onClick={() => setOpen(l.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(l.key); } }} aria-label={`${sheetName(l)}, ${l.company}: ${l.total} sheets. Open detail`}>
        <td><b>{l.material}</b> {l.thickness_mm} mm <span className="invSize">{l.sheet_size}</span></td>
        <td><span className="coChip">{l.company}</span></td>
        <td><div className="rackChips">{l.racks.length ? l.racks.map(r => <span key={r.code}>{r.code}<b>{r.n}</b></span>) : <small>–</small>}</div></td>
        <td className="num invTotal"><LiveNum n={l.total}/></td>
        <td><span className={'invStatus ' + STATUS[l.status][1]}>{STATUS[l.status][0]}</span>{l.status !== 'ok' && <small className="invMin">level {l.min}</small>}</td>
        <td className="invGo"><ChevronRight size={18} aria-hidden="true"/></td>
      </tr>)}</tbody>
      {sorted.length > 1 && <tfoot><tr><td colSpan={3}>Total shown</td><td className="num"><b>{total}</b></td><td colSpan={2}/></tr></tfoot>}
    </table></div>
    : <div className="scroll"><table className="invTable">
      <thead><tr><th>Rack</th><th>Sheet</th><th>Company</th><th className="num">Sheets</th></tr></thead>
      <tbody>{rackRows.map(b => <tr key={b.id} className="invRow" tabIndex={0} onClick={() => setOpen([b.company, b.material, b.thickness_mm, b.sheet_size].join('|'))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen([b.company, b.material, b.thickness_mm, b.sheet_size].join('|')); } }} aria-label={`Rack ${b.location_code}: ${sheetName(b)}, ${b.company}: ${b.available} sheets. Open detail`}>
        <td><b>{b.location_code}</b></td><td><b>{b.material}</b> {b.thickness_mm} mm <span className="invSize">{b.sheet_size}</span></td><td><span className="coChip">{b.company}</span></td><td className="num invTotal"><LiveNum n={b.available}/></td></tr>)}</tbody>
    </table></div>}

    {!sorted.length && <div className="invEmpty">
      {!rows.length ? <p>No sheets registered yet.{can('stock.receive') && <> <button type="button" className="linkBtn" onClick={() => navigate('Receive Sheets')}>Receive the first sheets</button></>}</p>
        : <p>{show === 'low' ? 'Nothing is running low.' : show === 'out' ? 'Nothing is out of stock.' : 'No sheet matches.'}{(filtered || show !== 'all') && <> <button type="button" className="linkBtn" onClick={clear}>Show everything</button></>}</p>}
    </div>}

    {line && <StockDrawer title={sheetName(line)} sub={[line.company, dims(line.sheet_size)].filter(Boolean).join(' · ')} onClose={() => setOpen(null)}
      footer={<>{can('stock.receive') && <button type="button" className="primary" onClick={() => { setOpen(null); navigate('Receive Sheets'); }}>Receive sheets</button>}
        {can('count.submit') && <button type="button" onClick={() => { setOpen(null); navigate('Stock Count'); }}>Count a rack</button>}</>}>
      <div className="invBig"><b>{line.total}</b><span>sheets</span><span className={'invStatus ' + STATUS[line.status][1]}>{STATUS[line.status][0]}</span></div>
      <p className="invNote">Marked low at <b>{line.min}</b> sheet{line.min === 1 ? '' : 's'} or fewer{can('catalog.edit') ? ' (change it in Settings).' : '.'}</p>
      <h3 className="drawerSub">Where they are</h3>
      {line.racks.length ? <table className="drawerTable"><thead><tr><th>Rack</th><th className="num">Sheets</th></tr></thead>
        <tbody>{line.racks.map(r => <tr key={r.code}><td>{r.code}</td><td className="num">{r.n}</td></tr>)}</tbody></table> : <p className="invNote">None on the racks.</p>}
      {can('history.view') && <><h3 className="drawerSub">Last movements</h3>
        {history.length ? <table className="drawerTable"><thead><tr><th>When</th><th>What</th><th>Rack</th><th className="num">Qty</th></tr></thead>
          <tbody>{history.map(t => <tr key={t.id}><td>{new Date(t.created_at).toLocaleDateString('en-GB',{day: 'numeric', month: 'short'})}</td>
            <td><span className={'evBadge ' + EVENT[t.action]![1]}>{EVENT[t.action]![0]}</span>{t.job_number && <small className="invJob">{t.job_number}</small>}</td><td>{t.location_code}</td><td className="num">{t.qty}</td></tr>)}</tbody></table>
          : <p className="invNote">{!loaded ? 'Loading movements…' : failed ? 'Could not load the movements. Try again in a moment.' : 'No movements recorded yet.'}</p>}</>}
    </StockDrawer>}
  </section>;
}
