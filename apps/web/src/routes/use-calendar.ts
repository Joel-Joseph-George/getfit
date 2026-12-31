import { useEffect, useState } from "react";
import { loadCalendar, type CalendarData } from "../data/calendar.ts";
import type { GritleafDB } from "../data/db.ts";

/** Everything on this device by day, for the calendar and the weekly summary; undefined while loading. */
export function useCalendar(db: GritleafDB): CalendarData | "error" | undefined {
  const [data, setData] = useState<CalendarData | "error">();
  useEffect(() => {
    let live = true;
    loadCalendar(db).then(
      (loaded) => live && setData(loaded),
      (cause: unknown) => {
        console.error("Loading the days failed", cause);
        if (live) setData("error");
      },
    );
    return () => {
      live = false;
    };
  }, [db]);
  return data;
}
