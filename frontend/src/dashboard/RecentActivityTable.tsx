import {Fragment, useMemo, useState} from 'react';
import {ArrowDown, ArrowUp, ArrowUpDown, Search} from 'lucide-react';

export type Tx = {id: number; action: string; qty: number; created_at: string; display_name: string; company: string; material: string; location_code: string;
  voided_at: string | null; void_reason: string | null; thickness_mm: string; sheet_size: string; note: string | null; job_number: string | null};

// What each stock event is called on screen, and which badge colour it gets.
export const EVENT: Record<string, [string, string, string]> = {
  RECEIPT: ['Received', 'in', 'received'], OPENING: ['Opening stock', 'in', 'received'],
  CUT_COMPLETE: ['Cut', 'cut', 'cut'], SCRAP: ['Ruined', 'bad', 'ruined'], RETURN: ['Returned to rack', 'neutral', 'other'],
  LOAN_OUT: ['Lent out', 'loan', 'loan'], LOAN_IN: ['Borrowed in', 'loan', 'loan'], REPAY_OUT: ['Paid back', 'loan', 'loan'], REPAY_IN: ['Repayment in', 'loan', 'loan'],
  COUNT_UP: ['Count corrected', 'neutral', 'other'], COUNT_DOWN: ['Count corrected', 'neutral', 'other'], RECEIPT_VOID: ['Receipt corrected', 'neutral', 'other'],
};
const FILTERS: [string, string][] = [['all', 'All events'], ['received', 'Received'], ['cut', 'Cut'], ['ruined', 'Ruined'], ['loan', 'Loans'], ['other', 'Corrections and returns']];
const PER = 8;
type Key = 'when' | 'sheet' | 'qty';

export default function RecentActivityTable({items, onViewAll}: {items: Tx[]; onViewAll?: () => void}) {
  const [q, setQ] = useState(''), [kind, setKind] = useState('all'), [co, setCo] = useState('all');
  const [sort, setSort] = useState<{key: Key; dir: 1 | -1}>({key: 'when', dir: -1}), [page, setPage] = useState(0), [open, setOpen] = useState<number | null>(null);
  // "Taken for cutting" is an inside step of one-step cutting; the cut itself is what people look for.
  const events = useMemo(() => items.filter(t => EVENT[t.action]), [items]);
  const companies = useMemo(() => [...new Set(events.map(t => t.company))].sort(), [events]);
  const shown = useMemo(() => {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    const sheet = (t: Tx) => `${t.material} ${Number(t.thickness_mm)} ${t.sheet_size}`;
    return events.filter(t => (kind === 'all' || EVENT[t.action]![2] === kind) && (co === 'all' || t.company === co)
      && ws.every(w => `${sheet(t)} ${t.location_code} ${t.company} ${t.display_name} ${t.job_number || ''} ${t.note || ''} ${EVENT[t.action]![0]}`.toLowerCase().includes(w)))
      .sort((a, b) => sort.dir * (sort.key === 'qty' ? a.qty - b.qty : sort.key === 'sheet' ? sheet(a).localeCompare(sheet(b)) : a.created_at.localeCompare(b.created_at)));
  }, [events, q, kind, co, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PER)), at = Math.min(page, pages - 1), slice = shown.slice(at * PER, at * PER + PER);
  const reset = () => { setPage(0); setOpen(null); };
  const head = (key: Key, label: string, cls = '') => {
    const on = sort.key === key, I = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return <th scope="col" className={cls} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sortBtn" onClick={() => { setSort({key, dir: on ? (sort.dir === 1 ? -1 : 1) : key === 'when' ? -1 : 1}); reset(); }}>{label}<I size={13} aria-hidden="true"/></button></th>;
  };
  const when = (iso: string) => new Date(iso).toLocaleString('en-GB',{day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',hour12:true});
  return <section className="card activityCard" aria-labelledby="actTitle">
    <div className="cardHead">
      <h3 id="actTitle">Recent stock activity</h3>
      {onViewAll && <button type="button" className="linkBtn" onClick={onViewAll}>View all</button>}
    </div>
    <div className="tableTools">
      <label className="toolSearch"><Search size={16} aria-hidden="true"/><span className="sr">Search activity</span>
        <input type="search" placeholder="Search sheet, rack, job, person" value={q} onChange={e => { setQ(e.target.value); reset(); }}/></label>
      <label><span className="sr">Event</span><select value={kind} onChange={e => { setKind(e.target.value); reset(); }}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {companies.length > 1 && <label><span className="sr">Company</span><select value={co} onChange={e => { setCo(e.target.value); reset(); }}><option value="all">Both companies</option>{companies.map(c => <option key={c}>{c}</option>)}</select></label>}
    </div>
    {events.length === 0 ? <p className="emptyState">No stock movements yet. Deliveries, cuts and loans show up here.</p>
      : shown.length === 0 ? <p className="emptyState">Nothing matches. Clear the search or pick another event.</p>
      : <div className="scroll"><table className="activityTable">
        <thead><tr>{head('when', 'When')}<th scope="col">Event</th>{head('sheet', 'Sheet')}<th scope="col">Company</th><th scope="col">Rack</th>{head('qty', 'Qty', 'num')}<th scope="col">By</th><th scope="col"><span className="sr">Details</span></th></tr></thead>
        <tbody>{slice.map(t => {
          const [label, tone] = EVENT[t.action]!;
          return <Fragment key={t.id}>
            <tr className={t.voided_at ? 'voided' : ''}>
              <td className="nowrap">{when(t.created_at)}</td>
              <td><span className={'evBadge ' + tone}>{label}</span></td>
              <td><b>{t.material}</b> {Number(t.thickness_mm)} mm {t.sheet_size}</td>
              <td>{t.company}</td><td>{t.location_code}</td><td className="num"><b>{t.qty}</b></td><td>{t.display_name}</td>
              <td><button type="button" className="linkBtn" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? 'Hide' : 'Details'}</button></td>
            </tr>
            {open === t.id && <tr className="detailRow"><td colSpan={8}>
              <dl>
                <div><dt>Time</dt><dd>{new Date(t.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</dd></div>
                {t.job_number && <div><dt>Job</dt><dd>{t.job_number}</dd></div>}
                {t.note && <div><dt>Note</dt><dd>{t.note}</dd></div>}
                {t.voided_at && <div><dt>Corrected</dt><dd>{t.void_reason}</dd></div>}
                {!t.job_number && !t.note && !t.voided_at && <div><dt>Note</dt><dd>None recorded</dd></div>}
              </dl>
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table></div>}
    {shown.length > PER && <div className="pager">
      <span>{at * PER + 1}–{Math.min(shown.length, at * PER + PER)} of {shown.length}</span>
      <div className="actions"><button type="button" disabled={at === 0} onClick={() => { setPage(at - 1); setOpen(null); }}>Previous</button>
        <button type="button" disabled={at >= pages - 1} onClick={() => { setPage(at + 1); setOpen(null); }}>Next</button></div>
    </div>}
  </section>;
}
