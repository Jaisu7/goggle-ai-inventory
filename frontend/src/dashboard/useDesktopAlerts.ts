import {useEffect, useRef, useState} from 'react';
import type {Notice} from './NotificationDropdown';

// Alerts for people who keep Fastrack open in a tab while they work in other programs
// (the designers, mostly). When a new notice arrives and the tab is not in front:
//  - the tab title shows the unread count and flashes the news, always;
//  - with alerts switched on: a short chime, and a Windows pop-up where the browser allows it.
// Browsers only allow pop-ups on a secure address (https, or localhost). Until the factory
// server has a certificate, the title and the chime still work.

const KEY = 'ft.alerts';
const readOn = () => { try { return localStorage.getItem(KEY) === 'on'; } catch { return false; } };
export const popupsPossible = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext;

let audio: AudioContext | null = null;
function chime() {
  try {
    audio = audio || new AudioContext();
    const t = audio.currentTime;
    [[880, 0], [1320, 0.16]].forEach(([f, d]) => {
      const o = audio!.createOscillator(), g = audio!.createGain();
      o.type = 'sine'; o.frequency.value = f!;
      g.gain.setValueAtTime(0.0001, t + d!); g.gain.exponentialRampToValueAtTime(0.18, t + d! + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d! + 0.35);
      o.connect(g).connect(audio!.destination); o.start(t + d!); o.stop(t + d! + 0.4);
    });
  } catch { /* no sound on this computer */ }
}

export function useDesktopAlerts(items: Notice[], unread: number, onOpen: () => void) {
  const [on, setOn] = useState(readOn), [permission, setPermission] = useState(() => (popupsPossible() ? Notification.permission : 'unavailable'));
  const last = useRef<number | null>(null), base = useRef(document.title.replace(/^\(\d+\)\s*/, '')), flash = useRef<ReturnType<typeof setInterval> | null>(null);
  const openRef = useRef(onOpen); openRef.current = onOpen;

  const stopFlash = () => { if (flash.current) { clearInterval(flash.current); flash.current = null; } };
  const title = (n: number) => (n ? `(${n}) ` : '') + base.current;

  // The unread count always sits in the tab title.
  useEffect(() => { if (!flash.current) document.title = title(unread); }, [unread]); // eslint-disable-line

  // Back in front: stop flashing.
  useEffect(() => {
    const back = () => { if (!document.hidden) { stopFlash(); document.title = title(unread); } };
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [unread]); // eslint-disable-line

  // A notice newer than the last one seen arrives while the tab is in the background.
  useEffect(() => {
    const newest = items.reduce((m, n) => Math.max(m, n.id), 0);
    if (last.current === null) { last.current = newest; return; }  // what was already there is not news
    const fresh = items.filter(n => n.id > last.current! && !n.read_at).sort((a, b) => b.id - a.id);
    last.current = Math.max(last.current, newest);
    if (!fresh.length || (!document.hidden && document.hasFocus())) return;
    stopFlash();
    let tick = false;
    const news = fresh.length > 1 ? `${fresh.length} new notices` : fresh[0]!.message;
    flash.current = setInterval(() => { tick = !tick; document.title = tick ? `● ${news}` : title(unread); }, 1500);
    if (!on) return;
    chime();
    if (popupsPossible() && Notification.permission === 'granted') {
      fresh.slice(0, 3).forEach(n => {
        const p = new Notification('Fastrack', {body: n.message, icon: '/fasttrack_logo.svg', tag: 'ft-notice-' + n.id});
        p.onclick = () => { window.focus(); openRef.current(); p.close(); };
      });
    }
  }, [items]); // eslint-disable-line

  useEffect(() => () => stopFlash(), []);

  /** Switched from the bell menu: a click, so the browser may ask for permission and start sound. */
  async function toggle() {
    const next = !on; setOn(next);
    try { localStorage.setItem(KEY, next ? 'on' : 'off'); } catch { /* not remembered */ }
    if (!next) return;
    try { audio = audio || new AudioContext(); await audio.resume(); } catch { /* no sound */ }
    if (popupsPossible() && Notification.permission === 'default') setPermission(await Notification.requestPermission());
  }
  return {on, toggle, permission};
}
