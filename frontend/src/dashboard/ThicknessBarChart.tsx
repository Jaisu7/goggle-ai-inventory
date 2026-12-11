import {Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {SERIES} from './MaterialDonutChart';

export type ThicknessRow = {thickness: string; [company: string]: number | string};

/** Full sheets per thickness, one bar per thickness, split by company. */
export default function ThicknessBarChart({data, companies}: {data: ThicknessRow[]; companies: string[]}) {
  const any = data.some(r => companies.some(c => Number(r[c]) > 0));
  if (!any) return <p className="chartEmpty">No full sheets in stock.</p>;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <div className="barBox" role="img" aria-label={'Full sheets by thickness: ' + data.map(r => `${r.thickness} mm ${companies.map(c => `${c} ${r[c]}`).join(' ')}`).join(', ')}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{top: 8, right: 4, left: -18, bottom: 0}} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="#EDF1EE"/>
        <XAxis dataKey="thickness" tickFormatter={t => `${t}`} tickLine={false} axisLine={{stroke: '#E4EAE6'}} tick={{fontSize: 12, fill: '#66716A'}} interval={0}/>
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{fontSize: 12, fill: '#66716A'}} width={44}/>
        <Tooltip cursor={{fill: 'rgba(0,139,80,.06)'}} labelFormatter={t => `${t} mm`} formatter={(v: number, n: string) => [`${v} sheets`, n]} contentStyle={{borderRadius: 10, border: '1px solid #E4EAE6', fontSize: 13}}/>
        {companies.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize: 12, color: '#66716A'}}/>}
        {companies.map((c, i) => <Bar key={c} dataKey={c} stackId="s" fill={SERIES[i % SERIES.length]} radius={i === companies.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={!still} maxBarSize={34}/>)}
      </BarChart>
    </ResponsiveContainer>
    <span className="axisNote" aria-hidden="true">mm</span>
  </div>;
}
