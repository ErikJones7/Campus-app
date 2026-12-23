// Helpers for the date and time pickers. Everything is in the phone's own time zone.
const pad = (n: number) => String(n).padStart(2, '0');

export const toTimeText = (d: Date) => {
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function atTime(day: Date, hours: number, minutes: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
}

export function addDays(d: Date, n: number) {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

/** Tomorrow at 7 PM: the starting point for a new game or event. */
export const defaultStart = () => atTime(addDays(new Date(), 1), 19, 0);
