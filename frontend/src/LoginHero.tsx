import {useEffect, useRef, useState} from 'react';
import {reducedMotion} from './Motion';

/* The laser cutting a sheet, looping beside the sign-in form. Both files are local, so nothing loads
   from the internet. Reduced motion, or a video that cannot play, shows the still poster instead. */
export default function LoginHero() {
 const video = useRef<HTMLVideoElement>(null);
 const [still, setStill] = useState(reducedMotion);

 // Pause while the tab is hidden, so an office PC left on the sign-in page does not burn CPU.
 useEffect(() => {
  if (still) return;
  const vis = () => { const v = video.current; if (!v) return; if (document.hidden) v.pause(); else v.play().catch(() => setStill(true)); };
  document.addEventListener('visibilitychange', vis);
  return () => document.removeEventListener('visibilitychange', vis);
 }, [still]);

 return <div className="loginHero" aria-hidden="true">
  {still
   ? <img className="heroMedia" src="/login-poster.webp" alt=""/>
   : <video ref={video} className="heroMedia" src="/login-laser.mp4" poster="/login-poster.webp" autoPlay loop muted playsInline preload="auto" onError={() => setStill(true)}/>}
  <div className="heroShade"/>
  <div className="heroCaption">
   <b>Precision sheet stock &amp; laser queue control.</b>
   <span>Full sheets, rack tracking, leftover reuse and inter-company accounts for Fastrack Metallic &amp; PROMED.</span>
   <div className="heroSpecs">
    <div><b>SS304 / 316 / GI / AL</b><span>Multi-grade inventory</span></div>
    <div><b>1-tap laser cut</b><span>Live stock deduction</span></div>
    <div><b>Zero-cloud LAN</b><span>Instant local sync</span></div>
   </div>
  </div>
 </div>;
}
