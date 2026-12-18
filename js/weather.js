/* Kashkha · weather from Open-Meteo (free, no key) */
import { S, saveCache } from './store.js';
import { dayKey } from './util.js';

const CODES = [
  [[0], 'Clear', 'sun'], [[1], 'Mostly sunny', 'sun'], [[2], 'Partly cloudy', 'psun'], [[3], 'Cloudy', 'cloud'],
  [[45, 48], 'Fog', 'fog'], [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain', 'rain'],
  [[71, 73, 75, 77, 85, 86], 'Snow', 'snow'], [[95, 96, 99], 'Storm', 'storm'],
];
export const describe = code => { for (const [cs, t, i] of CODES) if (cs.includes(code)) return { text: t, icon: i }; return { text: '', icon: 'sun' }; };

export async function getWeather(force) {
  const w = S.settings.weather;
  const key = `${w.lat.toFixed(2)},${w.lon.toFixed(2)}`;
  const c = S.cache.wx;
  if (!force && c && c.key === key && Date.now() - c.at < 45 * 60e3) return c.data;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=auto&forecast_days=2`;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const data = {
      city: w.name, now: Math.round(j.current.temperature_2m), feels: Math.round(j.current.apparent_temperature),
      code: j.current.weather_code, max: Math.round(j.daily.temperature_2m_max[0]), min: Math.round(j.daily.temperature_2m_min[0]),
      rain: j.daily.precipitation_probability_max ? j.daily.precipitation_probability_max[0] : 0, day: dayKey(),
      tomorrow: { max: Math.round(j.daily.temperature_2m_max[1]), min: Math.round(j.daily.temperature_2m_min[1]), code: j.daily.weather_code[1] },
    };
    S.cache.wx = { key, at: Date.now(), data };
    saveCache();
    return data;
  } catch (e) {
    // offline: yesterday's numbers are better than none
    return c && c.key === key ? { ...c.data, stale: true } : null;
  }
}
export async function searchCity(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return (j.results || []).map(x => ({ name: x.name, country: x.country || '', admin: x.admin1 || '', lat: x.latitude, lon: x.longitude }));
}
export function hereNow() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) { rej(new Error('Location is not available.')); return; }
    navigator.geolocation.getCurrentPosition(p => res({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4) }), e => rej(new Error(e.code === 1 ? 'Location is off for this app.' : 'Could not find your location.')), { timeout: 10000, maximumAge: 3600e3 });
  });
}
