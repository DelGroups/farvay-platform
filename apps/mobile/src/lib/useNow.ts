import { useEffect, useState } from 'react';

/** The current time, refreshed every `ms`, so screens that show "in 4 min" stay right without reading the clock during render. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
