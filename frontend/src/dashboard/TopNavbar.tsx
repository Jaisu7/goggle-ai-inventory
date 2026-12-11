import {Menu} from 'lucide-react';
import type {ReactNode} from 'react';

type Props = {title: string; live: boolean; menuOpen: boolean; attention: boolean; onMenu: () => void; search: ReactNode; notifications: ReactNode; profile: ReactNode};

export default function TopNavbar({title, live, menuOpen, attention, onMenu, search, notifications, profile}: Props) {
  const date = new Date().toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
  return <header className="topbar">
    <button type="button" className="menuBtn tbIconBtn" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="mainNav" onClick={onMenu}>
      <Menu size={20} aria-hidden="true"/>{!menuOpen && attention && <span className="menuDot badgePop" aria-label="something waiting"/>}
    </button>
    <div className="tbTitle"><h1>{title}</h1><span className="tbDate">{date}</span></div>
    {search}
    <span className={live ? 'connected' : 'connected offline'} title={live ? 'Connected to the factory server' : 'Not connected'}>
      <span className="liveDot" aria-hidden="true"/>{live ? 'Live' : 'Offline'}</span>
    {notifications}
    {profile}
  </header>;
}
