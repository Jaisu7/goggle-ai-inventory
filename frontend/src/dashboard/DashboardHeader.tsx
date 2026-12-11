import type {ReactNode} from 'react';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function DashboardHeader({name, sub, actions}: {name: string; sub: string; actions?: ReactNode}) {
  const first = name.split(/\s+/)[0] || name;
  return <section className="dashHeader">
    <div><h2>{greeting()}, {first}</h2><p>{sub}</p></div>
    {actions && <div className="dashActions">{actions}</div>}
  </section>;
}
