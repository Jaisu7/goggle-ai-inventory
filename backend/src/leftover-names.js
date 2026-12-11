// Leftover names (field review, 8 Dec 2026): the name says what the piece is, so it can be
// written on the steel with a marker and read without a phone or a QR sticker.
//   FT-<material><thickness>-<n>   e.g. FT-SS05-1 (SS304 0.5 mm), FT-SS1P2-4 (1.2 mm), FT-MS1-3, FT-SS316-12-1 (12 mm)
// Each prefix counts on its own, and a number is never given twice, even after a piece is used.
const MATERIAL_CODES = {SS304: 'SS', SS316: 'SS316', MS: 'MS', ALUMINIUM: 'AL', ALUMINUM: 'AL', GALVANIZED: 'GI', GI: 'GI'};

export const materialCode = m => MATERIAL_CODES[String(m).toUpperCase()] || String(m).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'X';
// 0.5 -> 05, 1 -> 1, 1.2 -> 1P2, 2.5 -> 2P5, 12 -> 12. The P keeps 1.2 mm and 12 mm apart.
export const thicknessCode = t => String(Number(t)).replace(/^0\./, '0').replace('.', 'P');
// A code that ends in a digit (SS316) gets a hyphen, so the thickness stays readable: FT-SS316-12-1.
export const leftoverPrefix = (m, t) => { const c = materialCode(m); return `FT-${c}${/\d$/.test(c) ? '-' : ''}${thicknessCode(t)}`; };

// What people type: "ft ss05 1", "FT SS05 - 1", "FTSS05-1" all mean FT-SS05-1. Old names (FT-12) still work.
export function normaliseLeftoverName(raw) {
  let s = String(raw || '').trim().toUpperCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (/^FT[A-Z0-9]/.test(s)) s = 'FT-' + s.slice(2);
  // A thickness typed with a dot means the same as the P on the piece: FT-SS1.2-4 is FT-SS1P2-4, FT-SS0.5-1 is FT-SS05-1.
  s = s.replace(/(\d+)\.(\d+)/g, (_, a, b) => a === '0' ? '0' + b : a + 'P' + b);
  // "FT-SS05 1" became FT-SS05-1 above; "FT-SS051" cannot be split safely, so it is left as typed.
  return s;
}

// The next free name for this material and thickness. Runs inside the caller's transaction:
// the counter row is locked until it commits, so two people naming pieces at once get different numbers.
export async function nextLeftoverName(c, material, thickness) {
  const prefix = leftoverPrefix(material, thickness);
  for (;;) {
    const n = (await c.query('INSERT INTO leftover_counters(prefix,last) VALUES($1,1) ON CONFLICT(prefix) DO UPDATE SET last=leftover_counters.last+1 RETURNING last', [prefix])).rows[0].last;
    const name = `${prefix}-${n}`;
    if (!(await c.query('SELECT 1 FROM leftovers WHERE name=$1', [name])).rowCount) return name;
  }
}
