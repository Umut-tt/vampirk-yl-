import type { Weather } from "@/lib/season";

/** Sahnenin üstünden geçen kar, yağmur, bulut gölgesi ya da güneş ışığı. Dokunmaları engellemez. */
export function WeatherLayer({ weather }: { weather: Weather }) {
  return <span className={`weather weather-${weather}`} aria-hidden="true"><span /><span /></span>;
}
