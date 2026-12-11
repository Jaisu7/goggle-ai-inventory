// One tab style everywhere (the Stock In look): a quiet bar, the chosen tab tinted green.
export default function Tabs<T extends string>({label,value,options,onChange}:{label:string;value:T;options:readonly (readonly [T,string])[];onChange:(v:T)=>void}){
 return <div className="tabs" role="tablist" aria-label={label}>{options.map(([k,l])=><button type="button" role="tab" key={k||'all'} aria-selected={k===value} className={k===value?'on':''} onClick={()=>onChange(k)}>{l}</button>)}</div>;
}
