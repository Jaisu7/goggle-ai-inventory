import {useEffect, useState} from 'react';
import {Search} from 'lucide-react';
import Tabs from './dashboard/Tabs';
import {fmtDate} from './JobQueue';
import NoticeView from './NoticeView';

type Api = (path: string, method?: string, body?: object) => Promise<any>;
type Job = {id: string; name: string; company: string | null; dispatch_date: string | null; closed_at: string | null; designer: string | null;
  programs: {quantity: number; cut_done: number; status: string}[] | null};

const when = (t: string) => new Date(t).toLocaleString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true});
const today = () => new Date().toLocaleDateString('en-CA');

/** Is my job cut yet? One list for the designers, and the same list for the office. */
export default function JobDonePage({api, can, role, tick = 0, onChanged, navigate}: {api: Api; can: (p: string) => boolean; role: string; tick?: number; onChanged: () => void; navigate: (p: string) => void}) {
  const designer = role === 'designer';
  const [tab, setTab] = useState<'done' | 'open'>('done'), [mine, setMine] = useState(designer), [who, setWho] = useState(''), [search, setSearch] = useState('');
  const [jobs, setJobs] = useState<Job[] | null>(null), [counts, setCounts] = useState({open: 0, done: 0}), [err, setErr] = useState(''), [view, setView] = useState<string | null>(null);
  useEffect(() => {
    const q = (state: string) => api(`/jobs?state=${state}&q=${encodeURIComponent(search)}${mine ? '&mine=1' : ''}`).then(r => r.items as Job[]);
    setErr('');
    Promise.all([q('open'), q('done')]).then(([o, d]) => { setCounts({open: o.length, done: d.length}); setJobs(tab === 'open' ? o : d); }).catch(e => setErr((e as Error).message));
  }, [api, tab, mine, search, tick]);
  const designers = [...new Set((jobs || []).map(j => j.designer).filter(Boolean))].sort() as string[];
  const list = (jobs || []).filter(j => !who || j.designer === who), t0 = today();

  return <section className="panel jobDone">
    <h2>{designer ? 'Are my jobs cut?' : 'Are the jobs cut?'}</h2>
    <p>{tab === 'done' ? 'Every sheet of these jobs is cut. Newest first.' : 'These jobs are still at the laser. The bar shows how many sheets are cut so far.'}</p>
    <div className="tableTools jobTools">
      <Tabs label="Job Done" value={tab} onChange={setTab} options={[['done', `Job done (${counts.done})`], ['open', `Not cut yet (${counts.open})`]] as const}/>
      <label className="toolSearch"><Search size={16} aria-hidden="true"/><span className="sr">Search jobs</span><input placeholder="Search job name" value={search} onChange={e => setSearch(e.target.value)}/></label>
      {designer
        ? <label className="mineToggle"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)}/> Only my jobs</label>
        : <label><span className="sr">Designer</span><select value={who} onChange={e => setWho(e.target.value)}><option value="">All designers</option>{designers.map(d => <option key={d}>{d}</option>)}</select></label>}
    </div>
    {err && <p className="error">{err}</p>}
    {jobs === null ? <p className="quiet">Loading…</p> : list.length === 0
      ? <p className="emptyState">{tab === 'done' ? (mine ? 'None of your jobs is finished yet.' : 'No finished jobs yet.') : (mine ? 'None of your jobs is waiting at the laser.' : 'Nothing is waiting at the laser.')}</p>
      : <div className="scroll"><table><thead><tr><th>Job</th><th>Designer</th><th>Dispatch</th><th>Sheets cut</th><th>{tab === 'done' ? 'Finished' : 'Status'}</th><th aria-label="Actions"></th></tr></thead><tbody>
        {list.map(j => {
          const ps = j.programs || [], cut = ps.reduce((n, p) => n + p.cut_done, 0), all = ps.reduce((n, p) => n + p.quantity, 0), pct = all ? Math.round(cut / all * 100) : 0;
          const late = !j.closed_at && !!j.dispatch_date && j.dispatch_date <= t0;
          return <tr key={j.id}>
            <td><b>{j.name}</b>{j.company && <> <span className="statusChip">{j.company}</span></>}</td>
            <td>{j.designer || '-'}</td>
            <td>{fmtDate(j.dispatch_date)}{late && <> <span className="statusChip bad">{j.dispatch_date === t0 ? 'Due today' : 'Late'}</span></>}</td>
            <td><span className="cutCell"><span className="cutBar" role="img" aria-label={`${cut} of ${all} sheets cut`}><span style={{width: pct + '%'}}/></span><small><b>{cut}</b> of {all}</small></span></td>
            <td>{j.closed_at ? <span className="statusChip done">✓ Job done · {when(j.closed_at)}</span> : <span className={'statusChip ' + (cut ? 'progress' : 'waiting')}>{cut ? 'Being cut' : 'Not started'}</span>}</td>
            <td><button onClick={() => setView(j.id)}>View</button></td>
          </tr>;
        })}</tbody></table></div>}
    {view && <NoticeView notice={{id: 0, message: '', job_id: view, problem_id: null}} api={api} can={can} onClose={() => setView(null)} onChanged={onChanged} navigate={navigate} onJobDone/>}
  </section>;
}
