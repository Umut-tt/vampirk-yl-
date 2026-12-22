// Mevsim ve hava gerçek takvime bağlıdır: ay mevsimi, gün havayı belirler. Oyun sırasında turdan tura
// değişmez; aynı gün oynayan herkes aynı havayı görür.

export type Season = "kis" | "ilkbahar" | "yaz" | "sonbahar";
export type Weather = "kar" | "yagmur" | "bulut" | "acik";

export interface SeasonInfo {
  season: Season;
  weather: Weather;
  label: string;
}

const WEATHER_BY_MONTH: Record<number, { season: Season; weathers: readonly Weather[] }> = {
  1: { season: "kis", weathers: ["kar", "kar", "bulut"] },
  2: { season: "kis", weathers: ["kar", "kar", "bulut"] },
  3: { season: "ilkbahar", weathers: ["yagmur", "bulut"] },
  4: { season: "ilkbahar", weathers: ["yagmur", "bulut"] },
  5: { season: "ilkbahar", weathers: ["acik"] },
  6: { season: "yaz", weathers: ["acik"] },
  7: { season: "yaz", weathers: ["acik"] },
  8: { season: "yaz", weathers: ["acik"] },
  9: { season: "sonbahar", weathers: ["acik"] },
  10: { season: "sonbahar", weathers: ["yagmur", "bulut"] },
  11: { season: "sonbahar", weathers: ["yagmur", "bulut"] },
  12: { season: "kis", weathers: ["kar", "kar", "bulut"] },
};

const SEASON_NAMES: Record<Season, string> = { kis: "Kış", ilkbahar: "İlkbahar", yaz: "Yaz", sonbahar: "Sonbahar" };
const WEATHER_NAMES: Record<Weather, string> = { kar: "kar yağıyor", yagmur: "yağmurlu", bulut: "bulutlu", acik: "güneşli" };

export function seasonFor(date: Date): SeasonInfo {
  // Gün ve ay İstanbul'a göre; telefonun saat dilimi farklı olsa da masadakiler aynı havayı görür.
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(date).split("-").map(Number);
  const { season, weathers } = WEATHER_BY_MONTH[month];
  const weather = weathers[(year * 372 + month * 31 + day) % weathers.length];
  return { season, weather, label: `${SEASON_NAMES[season]}, ${WEATHER_NAMES[weather]}` };
}

/** Mevsime göre köy zemini görseli. */
export function groundArt(season: Season, night: boolean) {
  return `${night ? "koyZeminGece" : "koyZeminGunduz"}${season === "kis" ? "Kis" : season === "sonbahar" ? "Guz" : ""}`;
}
