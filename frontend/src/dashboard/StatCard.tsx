import type {LucideIcon} from 'lucide-react';
import {TrendingDown, TrendingUp, Minus} from 'lucide-react';
import {LiveNum} from '../Motion';

export type Trend = {text: string; dir: 'up' | 'down' | 'flat'};
type Props = {icon: LucideIcon; label: string; value: number | string; caption: string; trend?: Trend; tone?: 'warn' | 'bad'; onClick?: () => void};

/** One summary number. Clickable cards are real buttons, so they work from the keyboard too. */
export default function StatCard({icon: Icon, label, value, caption, trend, tone, onClick}: Props) {
  const T = trend?.dir === 'up' ? TrendingUp : trend?.dir === 'down' ? TrendingDown : Minus;
  const body = <>
    <span className="scTop"><span className="scLabel">{label}</span><span className="scIcon" aria-hidden="true"><Icon size={18} strokeWidth={1.9}/></span></span>
    <strong className="scValue">{typeof value === 'number' ? <LiveNum n={value}/> : value}</strong>
    <span className="scCaption">{caption}</span>
    {trend && <span className={'scTrend ' + trend.dir}><T size={14} aria-hidden="true"/>{trend.text}</span>}
  </>;
  const cls = 'statCard' + (tone ? ' ' + tone : '');
  return onClick ? <button type="button" className={cls + ' clickable'} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>;
}
