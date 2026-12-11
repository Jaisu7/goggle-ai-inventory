import {useCallback, useRef, useState, type FormEvent} from 'react';
import {ChevronDown, KeyRound, LogOut} from 'lucide-react';
import {useDismiss} from './useDismiss';

type Api = (path: string, method?: string, body?: object) => Promise<any>;
type Props = {name: string; roleLabel: string; api: Api; onLogout: () => void};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]!.toUpperCase()).join('') || '?';

export default function UserProfileDropdown({name, roleLabel, api, onLogout}: Props) {
  const [open, setOpen] = useState(false), [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({current_password: '', new_password: ''}), [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null), [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => { setOpen(false); setPwOpen(false); setMsg(null); }, []);
  useDismiss(ref, open, close);
  async function change(e: FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setMsg(null);
    try {
      await api('/auth/change-password', 'POST', pw);
      setPw({current_password: '', new_password: ''}); setPwOpen(false);
      setMsg({ok: true, text: 'Password changed. Other devices signed in as you have been signed out.'});
    } catch (err) { setMsg({ok: false, text: (err as Error).message}); } finally { setBusy(false); }
  }
  return <div className="tbMenu" ref={ref}>
    <button type="button" className="profileBtn" aria-haspopup="true" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
      <span className="avatar" aria-hidden="true">{initials(name)}</span>
      <span className="profileText"><b>{name}</b><small>{roleLabel}</small></span>
      <ChevronDown size={16} aria-hidden="true" className="profileChevron"/>
    </button>
    {open && <div className="tbDrop profileDrop" role="dialog" aria-label="Your account">
      <div className="profileHead"><span className="avatar big" aria-hidden="true">{initials(name)}</span><span><b>{name}</b><small>{roleLabel}</small></span></div>
      {msg && <p className={msg.ok ? 'tbNote ok' : 'tbNote bad'} role="status">{msg.text}</p>}
      {!pwOpen
        ? <button type="button" className="tbDropItem" onClick={() => { setPwOpen(true); setMsg(null); }}><KeyRound size={17} aria-hidden="true"/>Change password</button>
        : <form className="pwForm" onSubmit={change}>
            <label>Current password<input type="password" required autoComplete="current-password" value={pw.current_password} onChange={e => setPw({...pw, current_password: e.target.value})}/></label>
            <label>New password<input type="password" required minLength={12} autoComplete="new-password" value={pw.new_password} onChange={e => setPw({...pw, new_password: e.target.value})}/></label>
            <small>At least 12 characters.</small>
            <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button><button type="button" onClick={() => setPwOpen(false)}>Cancel</button></div>
          </form>}
      <button type="button" className="tbDropItem" onClick={() => { close(); onLogout(); }}><LogOut size={17} aria-hidden="true"/>Switch employee</button>
    </div>}
  </div>;
}
