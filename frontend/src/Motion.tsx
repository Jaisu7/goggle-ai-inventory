import {useEffect, useRef, useState} from 'react';

/* Small animation pieces shared by the screens (5 Dec 2026).
   All of them step aside when the device asks for reduced motion, and none blocks a tap. */

export const reducedMotion = () =>
 typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ease = (k: number) => 1 - Math.pow(1 - k, 3);

/** A number that counts up when the page opens, then rolls to each new value and
    glows green (went up) or amber (went down) when it changes live. */
export function LiveNum({n}: {n: number}) {
 const [v, setV] = useState(n), [flash, setFlash] = useState(''), prev = useRef<number | null>(null);
 useEffect(() => {
  const from = prev.current ?? 0, first = prev.current === null;
  prev.current = n;
  if (reducedMotion() || (!first && from === n) || (first && n <= 0)) { setV(n); return; }
  let raf = 0; const t0 = performance.now(), dur = first ? 650 : 450;
  const step = (t: number) => { const k = Math.min(1, (t - t0) / dur); setV(Math.round(from + (n - from) * ease(k))); if (k < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
  let timer = 0;
  if (!first) { setFlash(n > from ? 'up' : 'down'); timer = window.setTimeout(() => setFlash(''), 1300); }
  return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
 }, [n]);
 return <span className={'liveNum' + (flash ? ' ' + flash : '')}>{v}</span>;
}

/** Grey placeholder cards that shimmer while a page loads, instead of the word "Loading". */
export function Skeleton({cards = 4, panels = 2}: {cards?: number; panels?: number}) {
 return <div className="skeleton" aria-busy="true" aria-label="Loading">
  <div className="skRow">{Array.from({length: cards}, (_, i) => <div key={i} className="skCard"/>)}</div>
  <div className="skRow wide">{Array.from({length: panels}, (_, i) => <div key={i} className="skPanel"/>)}</div>
 </div>;
}

/** The moment after "Cut done" at the laser: a ring fills to the new count and a tick draws.
    When the last sheet of the job is cut it says so with a short burst. About 1.5 seconds. */
export function CutMoment({cut, total, jobDone, ruined, onDone}: {cut: number; total: number; jobDone?: boolean; ruined?: boolean; onDone: () => void}) {
 useEffect(() => { const t = window.setTimeout(onDone, reducedMotion() ? 1200 : jobDone ? 2200 : 1500); return () => clearTimeout(t); }, [onDone, jobDone]);
 const R = 44, C = 2 * Math.PI * R, was = ruined ? cut : Math.max(0, cut - 1);
 return <div className={'cutMoment' + (jobDone ? ' done' : '') + (ruined ? ' ruined' : '')} role="status" aria-live="polite">
  <div className="cmCard">
   <svg viewBox="0 0 110 110" width="110" height="110" aria-hidden="true">
    <circle cx="55" cy="55" r={R} className="cmTrack"/>
    <circle cx="55" cy="55" r={R} className="cmRing" strokeDasharray={C}
     style={{['--from' as string]: C * (1 - was / total), ['--to' as string]: C * (1 - cut / total)}}/>
    {ruined ? <path className="cmTick" d="M40 40 L70 70 M70 40 L40 70"/> : <path className="cmTick" d="M37 56 L50 69 L74 44"/>}
   </svg>
   <b>{ruined ? 'Ruined sheet recorded' : jobDone ? 'Job finished' : `${cut} of ${total} cut`}</b>
   <small>{ruined ? `Still ${cut} of ${total}. Cut a replacement.` : jobDone ? 'Ready for bending. The office has been told.' : 'Stock updated'}</small>
   {jobDone && <div className="cmBurst">{Array.from({length: 12}, (_, i) => <i key={i} style={{['--a' as string]: `${i * 30}deg`}}/>)}</div>}
  </div>
 </div>;
}
