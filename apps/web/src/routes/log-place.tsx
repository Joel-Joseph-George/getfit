import { Input, Label } from "../components/ui/input.tsx";
import { Select } from "../components/ui/select.tsx";
import type { LogPlace } from "../data/food-log.ts";
import { isPastOrToday } from "../lib/dates.ts";

/** Which meal and day an entry is at, to move it when it's logged at the wrong one (#102). */
export function LogPlaceFields({
  place,
  meals,
  today,
  onChange,
}: {
  place: LogPlace;
  meals: readonly string[];
  today: string;
  onChange: (place: LogPlace) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <Label htmlFor="log-meal">Meal</Label>
          <Select
            id="log-meal"
            value={place.meal}
            onChange={(e) => onChange({ ...place, meal: e.target.value })}
          >
            {meals.map((meal) => (
              <option key={meal}>{meal}</option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="log-day">Day</Label>
          <Input
            id="log-day"
            type="date"
            max={today}
            value={place.date}
            onChange={(e) => onChange({ ...place, date: e.target.value })}
          />
        </div>
      </div>
      {!isPastOrToday(place.date, today) && (
        <p role="alert" className="m-0 mt-2 text-secondary">
          Choose a day up to today.
        </p>
      )}
    </div>
  );
}
