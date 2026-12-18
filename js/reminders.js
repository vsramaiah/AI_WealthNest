// Dates are calendar dates, independent of browser timezone and daylight saving.
export function nextDueDate(start, frequency = 'once', today, end = '', scheduleDay = null) {
  const parse = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? [y, m, d] : null;
  };
  const startParts = parse(start), todayParts = parse(today);
  if (!startParts || !todayParts || (end && !parse(end))) return null;
  if (frequency === 'once') return start >= today && (!end || start <= end) ? start : null;
  if (frequency === 'weekly') {
    const startTime = Date.UTC(...[startParts[0], startParts[1] - 1, startParts[2]]);
    const todayTime = Date.UTC(...[todayParts[0], todayParts[1] - 1, todayParts[2]]);
    const week = 7 * 86400000;
    const interval = Math.max(0, Math.ceil((todayTime - startTime) / week));
    const candidateTime = startTime + interval * week;
    const candidateDate = new Date(candidateTime);
    const candidate = `${candidateDate.getUTCFullYear()}-${String(candidateDate.getUTCMonth() + 1).padStart(2, '0')}-${String(candidateDate.getUTCDate()).padStart(2, '0')}`;
    return end && candidate > end ? null : candidate;
  }
  const steps = { monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 };
  if (!steps[frequency]) return start >= today && (!end || start <= end) ? start : null;
  const [year, month, startDay] = startParts;
  const day = Number.isInteger(Number(scheduleDay)) && Number(scheduleDay) >= 1 && Number(scheduleDay) <= 31 ? Number(scheduleDay) : startDay;
  const step = steps[frequency];
  const diff = (todayParts[0] - year) * 12 + todayParts[1] - month;
  let interval = Math.max(0, Math.ceil(diff / step));
  for (let i = 0; i < 2; i++, interval++) {
    const absolute = year * 12 + month - 1 + interval * step;
    const y = Math.floor(absolute / 12), m = absolute % 12 + 1;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const candidate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
    if (candidate >= today) return end && candidate > end ? null : candidate;
  }
  return null;
}
