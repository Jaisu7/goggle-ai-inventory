import {useState} from 'react';
import {m} from 'motion/react';
import {
  LayoutDashboard, ListOrdered, ClipboardList, Layers, Scissors, PackagePlus, ClipboardCheck, ArrowLeftRight,
  CheckCircle2, History, BarChart3, ScrollText, Boxes, Settings, Users, DatabaseBackup, ChevronsLeft, ChevronsRight,
  X, Crosshair, BadgeCheck, type LucideIcon,
} from 'lucide-react';

// The page ids stay as they were (the rest of the app and its records use them); people see these names.
export const PAGE_LABEL: Record<string, string> = {
  'Full Sheets': 'Sheet Inventory', Leftovers: 'Leftover Sheets', 'Receive Sheets': 'Stock In',
  History: 'Stock Movement', 'Borrowing & Returns': 'Intercompany Loans', 'Import Stock': 'Stock In',
};
export const pageLabel = (page: string, role: string) =>
  page === 'Dashboard' && role === 'operator' ? 'Laser Workspace' : PAGE_LABEL[page] || page;

const ICON: Record<string, LucideIcon> = {
  Dashboard: LayoutDashboard, 'Job Queue': ListOrdered, Jobs: ClipboardList, 'Job Done': BadgeCheck, 'Full Sheets': Layers, Leftovers: Scissors,
  'Receive Sheets': PackagePlus, 'Stock Count': ClipboardCheck, 'Borrowing & Returns': ArrowLeftRight, Approvals: CheckCircle2,
  History, Reports: BarChart3, 'Activity Log': ScrollText, Catalog: Boxes, Settings, Users, Backups: DatabaseBackup,
};
const GROUPS: [string, string[]][] = [
  ['', ['Dashboard']],
  ['Laser work', ['Job Queue', 'Jobs', 'Job Done']],
  ['Stock', ['Full Sheets', 'Leftovers', 'Receive Sheets', 'Stock Count']],
  ['Between companies', ['Borrowing & Returns', 'Approvals']],
  ['Records', ['History', 'Reports', 'Activity Log']],
  ['Setup', ['Catalog', 'Settings', 'Users', 'Backups']],
];

type Props = {
  pages: string[]; page: string; role: string; compact: boolean; open: boolean; badges: Record<string, number>;
  onNavigate: (page: string) => void; onToggle: () => void; onClose: () => void;
};

export default function Sidebar({pages, page, role, compact, open, badges, onNavigate, onToggle, onClose}: Props) {
  const [tip, setTip] = useState<{label: string; y: number} | null>(null);
  // "Import Stock" lives inside Stock In, so Stock In stays lit while it is open.
  const current = page === 'Import Stock' ? 'Receive Sheets' : page;
  const groups = GROUPS.map(([name, items]) => [name, items.filter(x => pages.includes(x))] as const).filter(([, items]) => items.length);
  const showTip = (label: string) => (e: React.SyntheticEvent<HTMLElement>) => {
    if (!compact) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({label, y: r.top + r.height / 2});
  };
  return <aside className={'sidebar' + (compact ? ' compact' : '') + (open ? ' open' : '')} aria-label="Main menu">
    <div className="sbBrand">
      {/* Like on any website: the logo takes you home (the dashboard, or the laser screen for Rahul). */}
      <button type="button" className="sbHome" aria-label={`Fastrack Metallic: go to ${pageLabel('Dashboard', role)}`}
        onMouseEnter={showTip(pageLabel('Dashboard', role))} onMouseLeave={() => setTip(null)} onClick={() => { setTip(null); onNavigate('Dashboard'); }}>
        <img src="/fasttrack_logo.svg" alt=""/>
        <span className="sbBrandText"><b>FASTRACK METALLIC</b><small>Engineered in Steel</small></span>
      </button>
      <button type="button" className="sbClose" aria-label="Close menu" onClick={onClose}><X size={20} aria-hidden="true"/></button>
    </div>
    <nav id="mainNav" onMouseLeave={() => setTip(null)}>
      {groups.map(([name, items]) => <div className="sbGroup" key={name || 'top'}>
        {name && <span className="sbGroupName">{name}</span>}
        {items.map(x => {
          const Icon = x === 'Dashboard' && role === 'operator' ? Crosshair : ICON[x] || LayoutDashboard;
          const label = pageLabel(x, role), badge = badges[x] || 0, active = x === current;
          return <button type="button" key={x} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}
            aria-label={compact ? label + (badge ? `, ${badge} waiting` : '') : undefined}
            onClick={() => { setTip(null); onNavigate(x); }} onMouseEnter={showTip(label)} onFocus={showTip(label)} onBlur={() => setTip(null)}>
            {active && <m.span layoutId="navPill" className="navPill" transition={{type: 'spring', stiffness: 520, damping: 42}}/>}
            <Icon className="sbIcon" size={19} strokeWidth={1.9} aria-hidden="true"/>
            <span className="navLabel">{label}</span>
            {badge > 0 && <span key={x + badge} className="sbBadge badgePop">{badge}</span>}
          </button>;
        })}
      </div>)}
    </nav>
    <button type="button" className="sbToggle" onClick={() => { setTip(null); onToggle(); }} aria-label={compact ? 'Expand menu' : 'Collapse menu'}>
      {compact ? <ChevronsRight size={18} aria-hidden="true"/> : <><ChevronsLeft size={18} aria-hidden="true"/><span>Collapse menu</span></>}
    </button>
    {tip && <div className="sbTip" role="tooltip" style={{top: tip.y}}>{tip.label}</div>}
  </aside>;
}
