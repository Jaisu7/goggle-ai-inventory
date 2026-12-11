import {AlertTriangle, ChevronRight} from 'lucide-react';

export type LowLine = {company: string; material: string; thickness_mm: string; sheet_size: string; available: number; min_qty?: number};

/** Sheet lines at or below their minimum, per company. A line opens its detail. */
export default function LowStockAlert({items, fallbackMin, onOpen}: {items: LowLine[]; fallbackMin: number; onOpen: (x: LowLine) => void}) {
  return <section className="card lowCard" aria-labelledby="lowTitle">
    <div className="cardHead">
      <h3 id="lowTitle"><AlertTriangle size={18} aria-hidden="true" className={items.length ? 'warnIcon' : 'okIcon'}/>Low stock</h3>
      {items.length > 0 && <span className="countChip warn">{items.length}</span>}
    </div>
    {items.length === 0
      ? <p className="okLine">Nothing is at or below its minimum.</p>
      : <ul className="lowList">{items.map((x, i) => {
          const min = Number(x.min_qty ?? fallbackMin), out = x.available === 0;
          return <li key={i}><button type="button" className="lowRow" onClick={() => onOpen(x)}>
            <span className="lowSheet"><b>{x.material} {Number(x.thickness_mm)} mm</b><small>{x.sheet_size} · {x.company}</small></span>
            <span className="lowNums"><b className={out ? 'out' : 'low'}>{x.available}</b><small>min {min}</small></span>
            <ChevronRight size={16} aria-hidden="true" className="lowGo"/>
          </button></li>;
        })}</ul>}
  </section>;
}
