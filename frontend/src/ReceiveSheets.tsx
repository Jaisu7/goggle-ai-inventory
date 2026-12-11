import {useEffect, useRef, useState} from 'react';
import {Plus, X} from 'lucide-react';

type Api = (path: string, method?: string, body?: object, idem?: string) => Promise<any>;
type Catalog = {companies: {code: string; name: string}[]; materials: string[]; sizes: string[]; size_details?: {code: string; width_mm: number; length_mm: number}[];
  thicknesses: string[]; locations: {code: string; kind: string}[]} | null;
type Line = {id: number; material: string; thickness_mm: string; sheet_size: string; location_code: string; quantity: string};
type Sheet = Omit<Line, 'id' | 'quantity'>;

const LAST = 'ft.receive.last';
// The last sheet received is the likeliest next one; a browser that blocks storage just starts from the catalog.
const remembered = (): Partial<Sheet & {company: string}> => { try { return JSON.parse(localStorage.getItem(LAST) || '{}'); } catch { return {}; } };

let nextId = 1;
const newKey = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));

/** Receive a whole delivery: one company and delivery note, as many sheet lines as came on the truck. */
export default function ReceiveSheets({api, can, catalog, onDone}: {api: Api; can: (p: string) => boolean; catalog: Catalog; onDone: () => void}) {
  const last = remembered();
  const racks = catalog?.locations.filter(x => x.kind === 'FULL').map(x => x.code) || [];
  const pick = (v: string | undefined, list: string[] | undefined, d: string) => (v && list?.includes(v) ? v : list?.[0] || d);
  const blank = (from?: Partial<Sheet>): Line => ({id: nextId++,
    material: pick(from?.material, catalog?.materials, 'SS304'), thickness_mm: pick(from?.thickness_mm, catalog?.thicknesses, '1.2'),
    sheet_size: pick(from?.sheet_size, catalog?.sizes, '4x8'), location_code: pick(from?.location_code, racks, 'A0'), quantity: ''});
  const [company, setCompany] = useState(pick(last.company, catalog?.companies.map(c => c.code), 'FASTRACK'));
  const [note, setNote] = useState(''), [opening, setOpening] = useState(false);
  const [lines, setLines] = useState<Line[]>([{...blank(last), quantity: '1'}]);
  const [saving, setSaving] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState('');
  // One key per delivery: pressing save again after a lost reply returns the first result instead of booking it twice.
  // Any change to the delivery makes it a new request with a new key.
  const key = useRef(newKey());
  useEffect(() => { key.current = newKey(); }, [company, note, opening, lines]);
  // When the catalog changes (a rack or size retired), a line keeps no value its list no longer offers.
  useEffect(() => {
    const codes = catalog?.companies.map(c => c.code);
    setCompany(c => pick(c, codes, 'FASTRACK'));
    setLines(ls => { const next = ls.map(l => ({...l, ...blank(l), id: l.id, quantity: l.quantity}));
      return next.every((l, i) => (['material', 'thickness_mm', 'sheet_size', 'location_code'] as const).every(k => l[k] === ls[i][k])) ? ls : next; });
  }, [catalog]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, k: keyof Line, v: string) => setLines(ls => ls.map((l, j) => (j === i ? {...l, [k]: v} : l)));
  const add = () => setLines(ls => [...ls, blank(ls[ls.length - 1])]);
  const qty = (l: {quantity: string}) => Math.max(0, Math.floor(Number(l.quantity) || 0));
  const sheets = lines.reduce((a, l) => a + qty(l), 0), ready = lines.length > 0 && lines.every(l => qty(l) > 0);
  const dims = (code: string) => { const d = catalog?.size_details?.find(x => x.code === code); return d ? `${code} (${d.width_mm}×${d.length_mm} mm)` : code; };

  async function save() {
    setSaving(true); setErr(''); setDone('');
    try {
      const r = await api('/stock/receipt', 'POST', {company, note, opening, lines: lines.map(({id: _id, ...l}) => ({...l, thickness_mm: Number(l.thickness_mm), quantity: qty(l)}))}, key.current);
      const l0 = lines[lines.length - 1];
      try { localStorage.setItem(LAST, JSON.stringify({company, material: l0.material, thickness_mm: l0.thickness_mm, sheet_size: l0.sheet_size, location_code: l0.location_code})); } catch { /* storage blocked */ }
      setDone(`${opening ? 'Opening stock' : 'Received'}: ${r.sheets ?? sheets} sheet${(r.sheets ?? sheets) === 1 ? '' : 's'} in ${lines.length} line${lines.length === 1 ? '' : 's'}${note ? ` (${note})` : ''}.`);
      setLines([{...blank(l0), quantity: '1'}]); setNote(''); setOpening(false); onDone();
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  }

  return <section className="panel formPanel receivePanel"><h2>Receive full sheets</h2>
    <p className="invNote">One delivery at a time: choose the company once, then add a line for each kind of sheet on the truck.</p>
    <div className="fields">
      <label>Company<select value={company} onChange={e => setCompany(e.target.value)}>{catalog?.companies.map(x => <option value={x.code} key={x.code}>{x.name}</option>)}</select></label>
      <label>Delivery note / remark<input value={note} onChange={e => setNote(e.target.value)} placeholder="optional"/></label>
    </div>
    <div className="rcLines" role="group" aria-label="Sheets in this delivery">
      {lines.map((l, i) => <div className="rcLine" key={l.id}>
        <span className="rcNo" aria-hidden="true">{i + 1}</span>
        <label><span className={i ? 'sr' : ''}>Material</span><select value={l.material} onChange={e => set(i, 'material', e.target.value)}>{catalog?.materials.map(x => <option key={x}>{x}</option>)}</select></label>
        <label><span className={i ? 'sr' : ''}>Thickness (mm)</span><select value={l.thickness_mm} onChange={e => set(i, 'thickness_mm', e.target.value)}>{catalog?.thicknesses.map(x => <option key={x}>{x}</option>)}</select></label>
        <label><span className={i ? 'sr' : ''}>Size</span><select value={l.sheet_size} onChange={e => set(i, 'sheet_size', e.target.value)}>{catalog?.sizes.map(x => <option key={x} value={x}>{dims(x)}</option>)}</select></label>
        <label><span className={i ? 'sr' : ''}>Rack</span><select value={l.location_code} onChange={e => set(i, 'location_code', e.target.value)}>{racks.map(x => <option key={x}>{x}</option>)}</select></label>
        <label><span className={i ? 'sr' : ''}>Quantity</span><input type="number" min="1" inputMode="numeric" value={l.quantity} onChange={e => set(i, 'quantity', e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && i === lines.length - 1 && qty(l) > 0) { e.preventDefault(); add(); } }}/></label>
        {lines.length > 1 ? <button type="button" className="rcRemove" aria-label={`Remove line ${i + 1}`} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}><X size={16} aria-hidden="true"/></button> : <span/>}
      </div>)}
      <button type="button" className="rcAdd" onClick={add}><Plus size={16} aria-hidden="true"/>Add another line</button>
    </div>
    {can('stock.opening') && <label className="check"><input type="checkbox" checked={opening} onChange={e => setOpening(e.target.checked)}/> Opening stock (first count, not a delivery)</label>}
    {err && <p className="error">{err}</p>}{done && <p className="positive">{done}</p>}
    <div className="rcFoot"><button className="primary" disabled={saving || !ready} onClick={save}>{saving ? 'Saving…' : 'Add full sheets'}</button>
      <span className="invNote">{ready ? <>{sheets} sheet{sheets === 1 ? '' : 's'} in {lines.length} line{lines.length === 1 ? '' : 's'}</> : 'Every line needs a quantity'}</span></div>
  </section>;
}
