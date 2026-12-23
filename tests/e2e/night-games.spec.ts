import { expect, test } from "@playwright/test";
import { FARM_MIN_PLANTED, FARM_MIN_PROTECTED, farmBeaverCount } from "../../src/lib/farm-config";
import { createRoom, exportRoomState, importRoomState, joinRoom, mutateRoom, readRoom } from "../../src/lib/game";
import { BED_COUNT, beaverRuns, cropStage, fieldGameMs, hitPoints, MAX_POINTS_PER_CROP, ripeCrops, seedBedStage, shuffledBeds, THIRST_WINDOW_MS } from "../../src/lib/night-games";
import { villageLayout } from "../../src/lib/village-layout";

// Tarla oyunlarının kuralları tarayıcısız sınanır.
test("every beaver and crop fits inside the game for each night length", () => {
  for (const nightSeconds of [30, 45, 60]) {
    const duration = fieldGameMs(nightSeconds);
    expect(duration).toBeLessThan(nightSeconds * 1000 - 8_000);
    for (let seed = 1; seed < 40; seed += 1) {
      for (let count = 1; count <= BED_COUNT; count += 1) {
        const runs = beaverRuns(seed, count, farmBeaverCount(count), duration);
        expect(new Set(runs.map((run) => run.bed)).size).toBe(runs.length);
        for (const run of runs) expect(run.spawnAt < run.arriveAt && run.arriveAt < run.eatAt && run.eatAt <= duration).toBe(true);
        const crops = ripeCrops(seed, count, duration);
        expect(crops).toHaveLength(count);
        for (const crop of crops) expect(crop.crowAt).toBeLessThan(duration);
      }
    }
  }
});

test("beds, thirst, ripeness and points follow the clock", () => {
  expect([...shuffledBeds(7, BED_COUNT)].sort((a, b) => a - b)).toEqual(Array.from({ length: BED_COUNT }, (_, index) => index));
  const bed = { sownAt: 0, thirstAt: 1000, attempt: 0 };
  expect([seedBedStage(null, 0), seedBedStage(bed, 999), seedBedStage(bed, 1000), seedBedStage(bed, 1000 + THIRST_WINDOW_MS)]).toEqual(["empty", "sown", "thirsty", "dry"]);
  const crop = { bed: 0, ripeAt: 100, crowAt: 200, eatenAt: 300 };
  expect([0, 100, 200, 300].map((now) => cropStage(crop, now))).toEqual(["green", "ripe", "crow", "eaten"]);
  expect(hitPoints(1, 0)).toBe(10);
  expect(hitPoints(99, 1)).toBe(MAX_POINTS_PER_CROP);
});

test("the farm award goes to the highest points and impossible scores are refused", () => {
  const created = createRoom({ name: "Tarla A", vampireCount: 1, doctorCount: 0, reward: "garlic", avatar: "villager-01" });
  const code = created.room.code;
  const tokens = [created.token, ...["B", "C", "D"].map((name, index) => joinRoom(code, `Tarla ${name}`, `villager-0${index + 2}`).token)];
  const act = (index: number, action: string, value?: string | number) => mutateRoom(code, tokens[index], action, value);
  tokens.forEach((_, index) => act(index, "lock-avatar"));
  act(0, "start");
  act(0, "begin-night");
  expect(() => act(1, "score", "2/900")).toThrow();
  act(1, "score", "12/150");
  const nextNight = () => { act(0, "end-night"); act(0, "start-vote"); act(0, "finish-vote"); act(0, "next-night"); };
  nextNight();
  expect(readRoom(code, tokens[1]).farm.planted).toBe(12);
  expect(readRoom(code, tokens[2]).farm.planted).toBe(FARM_MIN_PLANTED);
  // Aynı sayıda kunduz kovan iki oyuncudan çok puan alan kazanır.
  act(1, "score", "3/40");
  act(2, "score", "3/55");
  expect(readRoom(code, tokens[1]).players[2].score).toBeNull();
  const result = act(0, "end-night").nightResult!;
  const ids = exportRoomState(code).players.map((player) => player.id);
  expect(result.awardedPlayerIds).toEqual([ids[2]]);
  expect(result.farmRanking?.map((item) => item.id)).toEqual([ids[2], ids[1]]);
  act(0, "start-vote"); act(0, "finish-vote"); act(0, "next-night");
  expect(readRoom(code, tokens[3]).farm.cropCount).toBeGreaterThanOrEqual(FARM_MIN_PROTECTED);
  importRoomState(exportRoomState(code));
});

test("villagers stand at different spots of the square for every table size", () => {
  for (let count = 2; count <= 20; count += 1) {
    expect(new Set(villageLayout(count).map((slot) => `${slot.px.toFixed(2)}`)).size, `${count} oyuncu`).toBe(count);
  }
});
