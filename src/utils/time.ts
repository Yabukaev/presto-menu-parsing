export function formatMskDateTimeForPriceList(d = new Date()): string {
  const ms = d.getTime() + 3 * 60 * 60 * 1000;
  const msk = new Date(ms);

  const pad = (n: number) => String(n).padStart(2, "0");
  const dd = pad(msk.getUTCDate());
  const mm = pad(msk.getUTCMonth() + 1);
  const yyyy = String(msk.getUTCFullYear());
  const hh = pad(msk.getUTCHours());
  const mi = pad(msk.getUTCMinutes());
  const ss = pad(msk.getUTCSeconds());
  return `${dd}.${mm}.${yyyy} ${hh}:${mi}:${ss}`;
}

export function formatMskDateTimeForOrder(d = new Date()): string {
  const ms = d.getTime() + 3 * 60 * 60 * 1000;
  const msk = new Date(ms);

  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = String(msk.getUTCFullYear());
  const mm = pad(msk.getUTCMonth() + 1);
  const dd = pad(msk.getUTCDate());
  const hh = pad(msk.getUTCHours());
  const mi = pad(msk.getUTCMinutes());
  const ss = pad(msk.getUTCSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}
