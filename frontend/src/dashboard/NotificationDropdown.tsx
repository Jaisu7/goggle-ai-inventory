import {useCallback, useRef, useState} from 'react';
import {AlertTriangle, Bell, BellRing} from 'lucide-react';
import {timeAgo, useDismiss} from './useDismiss';

export type Notice = {id: number; message: string; created_at: string; read_at: string | null; job_id: string | null; problem_id: number | null};

type Alerts = {on: boolean; permission: string; toggle: () => void};
type Props = {items: Notice[]; unread: number; onReadAll: () => Promise<void>; onSeeAll: () => void; onView?: (n: Notice) => void; alerts?: Alerts};

const alertText = (a: Alerts) => !a.on ? 'Off. New notices only show in the tab title.'
  : a.permission === 'granted' ? 'On. A Windows pop-up and a chime when this tab is in the background.'
  : a.permission === 'denied' ? 'On: chime and tab title. Pop-ups are blocked in this browser\'s settings for this site.'
  : a.permission === 'default' ? 'On: chime and tab title. Allow pop-ups when the browser asks.'
  : 'On: chime and tab title. Windows pop-ups need the secure (https) address, which is still to be set up on the server.';

export default function NotificationDropdown({items, unread, onReadAll, onSeeAll, onView, alerts}: Props) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null), close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  return <div className="tbMenu" ref={ref}>
    <button type="button" className="tbIconBtn" aria-haspopup="true" aria-expanded={open}
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen(o => !o)}>
      <Bell size={19} strokeWidth={1.9} aria-hidden="true"/>
      {unread > 0 && <span key={unread} className="tbCount badgePop">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <div className="tbDrop notifDrop" role="dialog" aria-label="Notifications">
      <div className="tbDropHead"><b>Notifications</b>
        {unread > 0 && <button type="button" className="linkBtn" disabled={busy}
          onClick={async () => { setBusy(true); try { await onReadAll(); } finally { setBusy(false); } }}>Mark all as read</button>}
      </div>
      {items.length === 0
        ? <p className="tbEmpty">Nothing yet. You are told here when cutting is completed on your jobs.</p>
        : <ul className="notifList">{items.slice(0, 8).map(n => <li key={n.id} className={(n.read_at ? '' : 'unread') + (n.problem_id ? ' problem' : '')}>
            {/* A problem from the laser stands out; "View" opens what happened and whether it is solved. */}
            <span>{n.problem_id && <AlertTriangle size={15} className="notifWarn" aria-label="Laser problem"/>}{n.message}</span>
            <span className="notifMeta"><small>{timeAgo(n.created_at)}</small>
              {onView && (n.problem_id || n.job_id) && <button type="button" className="notifView" onClick={() => { setOpen(false); onView(n); }}>View</button>}</span></li>)}</ul>}
      {alerts && <div className="alertRow">
        <BellRing size={17} aria-hidden="true"/>
        <span><b>Alert me in the background</b><small>{alertText(alerts)}</small></span>
        <button type="button" role="switch" aria-checked={alerts.on} aria-label="Alert me when this tab is in the background" className={'switch' + (alerts.on ? ' on' : '')} onClick={alerts.toggle}><span/></button>
      </div>}
      <button type="button" className="tbDropFoot" onClick={() => { setOpen(false); onSeeAll(); }}>See all notices</button>
    </div>}
  </div>;
}
