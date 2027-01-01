import { useEffect, useState } from 'react';
import { api } from './api';
import { hotelPath, type HotelDetail, type Rate, type Room, type Stay } from './hotels';

/** Reads each hotel once for one stay (rooms, sizes, beds, breakfast, free cancel), for the offer list and the compare view. */
export function useHotelDetails(ids: string[], stay: Stay | null | undefined) {
  const [got, setGot] = useState<Record<string, HotelDetail>>({});
  const key = stay ? `${[...new Set(ids)].sort().join(',')}|${stay.checkIn}|${stay.checkOut}|${stay.adults}` : '';
  useEffect(() => {
    if (!key || !stay) return;
    let alive = true;
    const want = [...new Set(ids)];
    Promise.all(want.map((id) => api<HotelDetail>(hotelPath(id, { checkIn: stay.checkIn, checkOut: stay.checkOut, adults: stay.adults })).catch(() => null))).then((list) => {
      if (!alive) return;
      const out: Record<string, HotelDetail> = {};
      list.forEach((d) => {
        if (d) out[d.id] = d;
      });
      setGot(out);
    });
    return () => {
      alive = false;
    };
    // `key` already holds the ids and the stay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got;
}

/** The room and the rate an answer is for, from the hotel's own details. */
export function roomAndRate(d: HotelDetail | undefined, room: string, rate: 'low' | 'flex'): { room?: Room; rate?: Rate } {
  const r = d?.rooms.find((x) => x.id === room);
  return { room: r, rate: r?.rates.find((x) => x.rate === rate) };
}
