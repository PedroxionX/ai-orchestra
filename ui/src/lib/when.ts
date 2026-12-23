/** «hoy 11:42», «ayer 18:05», «18 de diciembre». */
export function when(at: number, now = new Date()): string {
  const date = new Date(at);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (day(date) === day(now)) return `hoy ${time}`;
  if (day(date) === day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return `ayer ${time}`;
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("es-MX", { day: "numeric", month: "long", year });
}
