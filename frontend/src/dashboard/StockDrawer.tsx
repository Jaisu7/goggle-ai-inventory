import {useEffect, useRef, type ReactNode} from 'react';
import {X} from 'lucide-react';

/** A panel that slides in from the right with the detail behind a shelf or a stock line. */
export default function StockDrawer({title, sub, onClose, children, footer}: {title: string; sub?: string; onClose: () => void; children: ReactNode; footer?: ReactNode}) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); back?.focus?.(); };
  }, [onClose]);
  return <>
    <div className="drawerBackdrop" aria-hidden="true" onClick={onClose}/>
    <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">
      <div className="drawerHead">
        <div><h2 id="drawerTitle">{title}</h2>{sub && <p>{sub}</p>}</div>
        <button type="button" ref={closeBtn} className="tbIconBtn" aria-label="Close" onClick={onClose}><X size={20} aria-hidden="true"/></button>
      </div>
      <div className="drawerBody">{children}</div>
      {footer && <div className="drawerFoot">{footer}</div>}
    </div>
  </>;
}
