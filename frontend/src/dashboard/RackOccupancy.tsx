type Row = {company: string; material: string; thickness_mm: string; sheet_size: string; location_code: string; available: number};

type Props = {
  /** Full-sheet shelves only (leftover sections never appear here). */
  shelves: string[]; rows: Row[];
  /** Shelves holding a sheet line that is at or below its low-stock level. */
  lowShelves: Set<string>;
  selected?: string | null; onOpen: (code: string) => void;
};

const split = (code: string) => { const m = /^([A-Za-z]+)(\d+)$/.exec(code); return m ? {rack: m[1]!.toUpperCase(), n: Number(m[2])} : {rack: code, n: 0}; };

/** Racks A, B and C as rows of shelves. Green holds sheets, grey is empty, orange holds a low line. */
export default function RackOccupancy({shelves, rows, lowShelves, selected, onOpen}: Props) {
  const count = (code: string) => rows.filter(r => r.location_code === code).reduce((n, r) => n + r.available, 0);
  const racks = new Map<string, string[]>();
  [...shelves].sort((a, b) => { const x = split(a), y = split(b); return x.rack.localeCompare(y.rack) || x.n - y.n; })
    .forEach(c => { const r = split(c).rack; racks.set(r, [...(racks.get(r) || []), c]); });
  if (!racks.size) return <p className="chartEmpty">No racks are set up yet. The admin adds them in Catalog.</p>;
  const used = shelves.filter(c => count(c) > 0).length;
  return <div className="rackMap">
    {[...racks].map(([rack, codes]) => <div className="rackRow" key={rack}>
      <span className="rackName">Rack {rack}</span>
      <div className="rackShelves">{codes.map(code => {
        const n = count(code), state = n === 0 ? 'empty' : lowShelves.has(code) ? 'low' : 'has';
        const word = state === 'empty' ? 'empty' : state === 'low' ? `${n} sheets, includes a low-stock line` : `${n} sheets`;
        return <button type="button" key={code} className={'shelf ' + state + (selected === code ? ' on' : '')} onClick={() => onOpen(code)}
          aria-label={`Shelf ${code}: ${word}. Show what is on it.`} title={`${code}: ${word}`}>
          <span className="shelfCode">{code}</span><span className="shelfNum">{n || '–'}</span>
        </button>;
      })}</div>
    </div>)}
    <div className="rackFoot">
      <ul className="rackKey" aria-label="Colour key">
        <li><span className="key has" aria-hidden="true"/>Holds sheets</li>
        <li><span className="key low" aria-hidden="true"/>Holds a low-stock line</li>
        <li><span className="key empty" aria-hidden="true"/>Empty</li>
      </ul>
      <span className="rackUsed">{used} of {shelves.length} shelves in use</span>
    </div>
  </div>;
}
