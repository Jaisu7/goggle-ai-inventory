import {Cell, Pie, PieChart, ResponsiveContainer, Tooltip} from 'recharts';

export type Slice = {name: string; value: number};
// Colours that differ in lightness as well as hue, so they still read apart for colour-blind eyes.
export const SERIES = ['#008B50', '#2F6FAE', '#C27A12', '#7B8781', '#7A4FA0', '#0E6E6E'];

/** Share of full sheets by material, both companies together. Loaded only with the dashboard. */
export default function MaterialDonutChart({data}: {data: Slice[]}) {
  const total = data.reduce((n, d) => n + d.value, 0);
  if (!total) return <p className="chartEmpty">No full sheets in stock.</p>;
  const pct = (v: number) => `${Math.round((v / total) * 100)}%`;
  return <div className="donutWrap">
    <div className="donutBox" role="img" aria-label={'Full sheets by material: ' + data.map(d => `${d.name} ${d.value} (${pct(d.value)})`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="96%" paddingAngle={data.length > 1 ? 2 : 0} stroke="none" isAnimationActive={!matchMedia('(prefers-reduced-motion: reduce)').matches}>
            {data.map((d, i) => <Cell key={d.name} fill={SERIES[i % SERIES.length]}/>)}
          </Pie>
          <Tooltip formatter={(v: number, n: string) => [`${v} sheets (${pct(v)})`, n]} contentStyle={{borderRadius: 10, border: '1px solid #E4EAE6', fontSize: 13}}/>
        </PieChart>
      </ResponsiveContainer>
      <span className="donutCenter" aria-hidden="true"><b>{total}</b><small>sheets</small></span>
    </div>
    <ul className="chartLegend">{data.map((d, i) => <li key={d.name}>
      <span className="swatch" style={{background: SERIES[i % SERIES.length]}} aria-hidden="true"/>
      <span className="lgName">{d.name}</span><span className="lgNum">{d.value}</span><span className="lgPct">{pct(d.value)}</span>
    </li>)}</ul>
  </div>;
}
