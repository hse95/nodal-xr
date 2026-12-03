// Colors and sizes used everywhere. One place, so the look stays consistent with Nodal.
export const C = {
  ink: '#161a21', muted: '#626a76', card: '#ffffff', line: '#d9dce1', bg: '#f4f3ef', accent: '#2563eb',
  member: 0xa9b2bf, memberDark: 0x4a5568, deflected: 0x2563eb, load: 0xea7317, reaction: 0x7c3aed, support: 0x2f9e7a,
  shear: 0x0d9488, moment: 0xdb2777, axial: 0x64748b, ghost: 0x9aa3b2, steel: 0x9aa4b2, cut: 0xea7317,
};
export const css = n => '#' + n.toString(16).padStart(6, '0');
export const fmt = (x, digits = 3) => {
  if (!Number.isFinite(x)) return '–';
  if (Math.abs(x) < 5e-4) return '0';
  const a = Math.abs(x), d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  return x.toFixed(Math.min(d, digits)).replace('-', '−');
};
