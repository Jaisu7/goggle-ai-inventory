import {useEffect, useState} from 'react';
import StockDrawer from './dashboard/StockDrawer';
import {STATUS_LABEL, fmtDate} from './JobQueue';

type Api = (path: string, method?: string, body?: object) => Promise<any>;
export type NoticeRef = {id: number; message: string; job_id: string | null; problem_id: number | null};
type Problem = {id: number; label: string; note: string | null; reported_at: string; reported_by: string; solved_at: string | null; solved_by: string | null; solution: string | null;
  program_no: string; material: string; thickness_mm: string; sheet_size: string; quantity: number; cut_done: number; status: string;
  job_name: string; company: string | null; dispatch_date: string | null; designer: string | null; cancelled_at: string | null};
type Job = {id: string; name: string; company: string | null; dispatch_date: string | null; remarks: string | null; closed_at: string | null; cancelled_at: string | null; cancel_reason: string | null; designer: string | null;
  programs: {id: string; program_no: string; material: string; thickness_mm: string; sheet_size: string; quantity: number; cut_done: number; status: string}[] | null};

const when = (t: string) => new Date(t).toLocaleString('en-GB', {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true});

/** "View" on a notice: what stopped the laser and whether it is solved, or how far a job is. */
export default function NoticeView({notice, api, can, onClose, onChanged, navigate, onJobDone = false}: {notice: NoticeRef; api: Api; can: (p: string) => boolean; onClose: () => void; onChanged: () => void; navigate: (p: string) => void; onJobDone?: boolean}) {
  const [problem, setProblem] = useState<Problem | null>(null), [job, setJob] = useState<Job | null>(null), [err, setErr] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const load = () => {
    setErr('');
    if (notice.problem_id && can('jobs.cut')) api(`/jobs/problems/${notice.problem_id}`).then(setProblem).catch(e => setErr(e.message));
    else if (notice.job_id) api(`/jobs/${notice.job_id}`).then(r => setJob(r.job)).catch(e => setErr(e.message));
  };
  // Another notice or job: clear the old one first so its drawer never shows under the new title.
  useEffect(() => { setProblem(null); setJob(null); load(); }, [notice.id, notice.job_id, notice.problem_id]); // eslint-disable-line
  const go = (p: string) => { onClose(); navigate(p); };

  if (problem) {
    const solved = !!problem.solved_at;
    return <StockDrawer title={`Laser stopped: ${problem.label}`} sub={`Job ${problem.job_name} · program ${problem.program_no}`} onClose={onClose}
      footer={<>{!solved && can('jobs.edit') && <button type="button" className="primary" disabled={busy} onClick={async () => {
        setBusy(true); setErr('');
        try { await api(`/jobs/problems/${problem.id}/solve`, 'POST', {note: note.trim()}); load(); onChanged(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Mark solved</button>}
        {can('jobs.edit') && <button type="button" onClick={() => go('Job Queue')}>Open queue</button>}</>}>
      <div className={'noticeState ' + (solved ? 'solved' : 'open')} role="status">
        <b>{solved ? 'Solved' : 'Still stopped'}</b>
        <span>{solved ? `${problem.solved_by || 'The office'} marked it solved ${when(problem.solved_at!)}` : 'The office has not marked this solved yet.'}</span>
      </div>
      <h3 className="noticeH">What happened</h3>
      <dl className="noticeFacts">
        <div><dt>Problem</dt><dd><b>{problem.label}</b></dd></div>
        <div><dt>Operator's note</dt><dd>{problem.note ? `“${problem.note}”` : <span className="quiet">No note</span>}</dd></div>
        <div><dt>Reported by</dt><dd>{problem.reported_by}, {when(problem.reported_at)}</dd></div>
        {solved && <div><dt>How it was solved</dt><dd>{problem.solution || <span className="quiet">No note</span>}</dd></div>}
      </dl>
      <h3 className="noticeH">The job</h3>
      <dl className="noticeFacts">
        <div><dt>Job</dt><dd><b>{problem.job_name}</b>{problem.company && <> · {problem.company}</>}{problem.cancelled_at && <span className="statusChip bad"> Cancelled</span>}</dd></div>
        <div><dt>Program</dt><dd>{problem.program_no} · {problem.material} {Number(problem.thickness_mm)} mm {problem.sheet_size}</dd></div>
        <div><dt>Sheets cut</dt><dd><b>{problem.cut_done}</b> of {problem.quantity} · {STATUS_LABEL[problem.status] || problem.status}</dd></div>
        <div><dt>Dispatch</dt><dd>{fmtDate(problem.dispatch_date)}</dd></div>
        <div><dt>Designer</dt><dd>{problem.designer || '-'}</dd></div>
      </dl>
      {!solved && can('jobs.edit') && <label className="noticeNote">What did you do? (optional, the operator is told)
        <input value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="e.g. sheets moved to rack C3"/></label>}
      {err && <p className="error">{err}</p>}
    </StockDrawer>;
  }

  if (job) {
    const ps = job.programs || [], cut = ps.reduce((n, p) => n + p.cut_done, 0), all = ps.reduce((n, p) => n + p.quantity, 0);
    const state = job.cancelled_at ? 'Cancelled' : job.closed_at ? 'Job done' : cut > 0 ? 'Being cut' : 'Not started';
    return <StockDrawer title={job.name} sub={[job.company, job.designer && `Designer ${job.designer}`].filter(Boolean).join(' · ')} onClose={onClose}
      footer={onJobDone ? undefined : <button type="button" onClick={() => go('Job Done')}>Open Job Done</button>}>
      <div className={'noticeState ' + (job.closed_at ? 'solved' : job.cancelled_at ? 'open' : 'busy')} role="status">
        <b>{state}</b>
        <span>{job.closed_at ? `All ${all} sheet(s) cut, ${when(job.closed_at)}` : job.cancelled_at ? job.cancel_reason || 'Cancelled by the office' : `${cut} of ${all} sheet(s) cut so far`}</span>
      </div>
      <dl className="noticeFacts">
        <div><dt>Dispatch</dt><dd>{fmtDate(job.dispatch_date)}</dd></div>
        {job.remarks && <div><dt>Remarks</dt><dd>{job.remarks}</dd></div>}
      </dl>
      <h3 className="noticeH">Programs</h3>
      <table className="drawerTable nocards"><thead><tr><th>Program</th><th>Sheet</th><th className="num">Cut</th><th aria-label="Actions"></th></tr></thead><tbody>
        {ps.map(p => <tr key={p.id}><td><b>{p.program_no}</b></td><td>{p.material} {Number(p.thickness_mm)} mm {p.sheet_size}</td><td className="num"><b>{p.cut_done}</b> / {p.quantity}</td>
          <td><span className={'statusChip' + (p.status === 'pending' ? ' waiting' : p.status === 'in_progress' ? ' progress' : '')}>{p.status === 'completed' ? 'Done' : STATUS_LABEL[p.status]}</span></td></tr>)}
      </tbody></table>
      {err && <p className="error">{err}</p>}
    </StockDrawer>;
  }

  return <StockDrawer title="Notice" onClose={onClose}><p>{notice.message}</p>{err ? <p className="error">{err}</p> : (notice.problem_id || notice.job_id) && <p className="quiet">Loading…</p>}</StockDrawer>;
}
