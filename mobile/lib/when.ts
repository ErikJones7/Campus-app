// Date and time fields typed by hand (works the same on iPhone, Android and web).
const pad = (n: number) => String(n).padStart(2, '0');
export const toDateText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeText = (d: Date) => {
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};

// "2026-12-24" + "7:30 PM" -> Date in the phone's time zone.
export function parseWhen(date: string, time: string): Date | null {
  const dm = date.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const tm = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?$/i);
  if (!dm || !tm) return null;
  let h = Number(tm[1]);
  const m = Number(tm[2] ?? 0);
  const ap = tm[3]?.toLowerCase();
  if (ap?.startsWith('p') && h < 12) h += 12;
  if (ap?.startsWith('a') && h === 12) h = 0;
  if (h > 23 || m > 59) return null;
  const d = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), h, m);
  return isNaN(d.getTime()) ? null : d;
}

