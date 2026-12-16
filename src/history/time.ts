const MIN = 60_000;
const HOUR = 60 * MIN;

/** Tempo relativo em pt-BR: "agora", "há 5 min", "há 2 h", "ontem" ou a data. */
export function relativeTime(ms: number, now = Date.now()): string {
  const diff = now - ms;
  if (diff < MIN) return "agora";
  if (diff < HOUR) return `há ${Math.floor(diff / MIN)} min`;
  if (diff < 24 * HOUR) return `há ${Math.floor(diff / HOUR)} h`;

  const date = new Date(ms);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "ontem";

  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
