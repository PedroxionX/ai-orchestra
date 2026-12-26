// For the tests: they have to say the same on a computer that is busy with something else.
import { cpuUsage } from "node:process";

/** The milliseconds that the processor worked on it. The clock also counts the time that others took. */
export function spent(work: () => void): number {
  const start = cpuUsage();
  work();
  const { user, system } = cpuUsage(start);
  return (user + system) / 1000;
}

export async function until(what: string, happened: () => boolean) {
  for (let tries = 0; !happened(); tries++) {
    if (tries > 5000) throw new Error(`It never happened: ${what}`);
    await new Promise((r) => setTimeout(r, 1));
  }
}
