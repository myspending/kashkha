/* Kashkha · colour names the AI and the outfit engine share */
export const COLORS = [
  ['white', 'White', '#F6F5F1', 1, 'white'], ['cream', 'Cream', '#EDE5D6', 1, 'white'], ['beige', 'Beige', '#D4BF9A', 1, 'beige'],
  ['khaki', 'Khaki', '#BDAE82', 1, 'beige'], ['camel', 'Camel', '#C19A6B', 1, 'brown'], ['tan', 'Tan', '#A9805A', 1, 'brown'],
  ['brown', 'Brown', '#6E4426', 1, 'brown'], ['olive', 'Olive', '#6A6E44', 1, 'green'], ['sage', 'Sage', '#A3B18A', 1, 'green'],
  ['green', 'Green', '#3F7A4A', 0, 'green'], ['navy', 'Navy', '#23304D', 1, 'blue'], ['lightblue', 'Light blue', '#A9C3DE', 1, 'blue'],
  ['blue', 'Blue', '#2F5DA8', 0, 'blue'], ['indigo', 'Indigo denim', '#2C3B5A', 1, 'denim'], ['denim', 'Light denim', '#5B7BA6', 1, 'denim'],
  ['grey', 'Grey', '#A3A5A8', 1, 'grey'], ['charcoal', 'Charcoal', '#3B3D42', 1, 'grey'], ['black', 'Black', '#1E1E1E', 1, 'black'],
  ['burgundy', 'Burgundy', '#7B2F3B', 0, 'red'], ['red', 'Red', '#C8323C', 0, 'red'], ['pink', 'Pink', '#E79AB8', 0, 'pink'],
  ['yellow', 'Yellow', '#E9C84A', 0, 'yellow'], ['mustard', 'Mustard', '#C99A2E', 0, 'yellow'], ['orange', 'Orange', '#E07A3A', 0, 'orange'],
  ['purple', 'Purple', '#6A4C93', 0, 'purple'], ['teal', 'Teal', '#2E7D7A', 0, 'teal'], ['multi', 'Multicolour', '#9A8F86', 0, 'multi'],
].map(([key, name, hex, neutral, family]) => ({ key, name, hex, neutral: !!neutral, family }));
export const COLOR = Object.fromEntries(COLORS.map(c => [c.key, c]));
export const colorOf = key => COLOR[key] || COLOR.grey;

const hx = h => { const c = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
const toHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = hx(a), y = hx(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
export function luminance(h) {
  const [r, g, b] = hx(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}
export const lightness = key => luminance(colorOf(key).hex);

/* tile background for a piece of clothing, by theme */
export function tint(hexOrKey, theme) {
  const hex = hexOrKey && hexOrKey[0] === '#' ? hexOrKey : colorOf(hexOrKey).hex;
  const L = luminance(hex);
  if (theme === 'dark') {
    if (L < .03) return '#1B1B1E';
    if (L > .75) return '#1D1D20';
    return mix(hex, '#0D0D0F', .8);
  }
  if (L > .75) return '#F1F1EE';
  if (L < .03) return '#EDEDEB';
  return mix(hex, '#FFFFFF', .84);
}

/* nearest named colour for a hex (used when a photo's colour is picked by hand or an AI returns only a hex) */
export function nearest(hex) {
  const [r, g, b] = hx(hex);
  let best = COLORS[0], d0 = Infinity;
  for (const c of COLORS) {
    if (c.key === 'multi') continue;
    const [R, G, B] = hx(c.hex);
    const d = (r - R) ** 2 * .3 + (g - G) ** 2 * .59 + (b - B) ** 2 * .11;
    if (d < d0) { d0 = d; best = c; }
  }
  return best.key;
}
