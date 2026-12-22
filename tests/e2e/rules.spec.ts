import { expect, test } from "@playwright/test";
import { createRoom, exportRoomState, importRoomState, joinRoom, mutateRoom, readRoom, type ExtraRole, type Role } from "../../src/lib/game";
import { didWin, levelFor, xpForLevel } from "../../src/lib/progress";
import { seasonFor } from "../../src/lib/season";

// Kurallar tarayıcısız sınanır: oyun mantığı doğrudan çağrılır.
type Member = { id: string; token: string; role: Role };

/** Rolleri elle dağıtılmış, ilk gecesi başlamış bir oda. members[0] kurucudur. */
function startGame(roles: Role[], settings: Record<string, unknown> = {}) {
  const extraRoles = roles.filter((role): role is ExtraRole => !["VAMPIRE", "DOCTOR", "VILLAGER"].includes(role));
  const created = createRoom({
    name: "Kural Bir", vampireCount: roles.filter((role) => role === "VAMPIRE").length, doctorCount: roles.filter((role) => role === "DOCTOR").length,
    reward: "garlic", isPro: true, extraRoles, avatar: "villager-01",
  });
  const code = created.room.code;
  const members: Member[] = [{ id: created.room.me.id, token: created.token, role: roles[0] }];
  roles.slice(1).forEach((role, index) => {
    const joined = joinRoom(code, `Kural ${"ABCDEFGHIJ"[index]}`, `villager-${String(index + 2).padStart(2, "0")}`);
    members.push({ id: joined.room.me.id, token: joined.token, role });
  });
  members.forEach((member) => mutateRoom(code, member.token, "lock-avatar"));
  mutateRoom(code, members[0].token, "configure-room", JSON.stringify(settings));
  mutateRoom(code, members[0].token, "start");
  const state = exportRoomState(code);
  state.players.forEach((player, index) => { player.role = roles[index]; });
  importRoomState(state);
  mutateRoom(code, members[0].token, "begin-night");
  const act = (index: number, action: string, value?: string | number) => mutateRoom(code, members[index].token, action, value);
  return { code, members, act, view: (index: number) => readRoom(code, members[index].token) };
}

test("two doctors protect independently and do not see each other's choice", () => {
  const { act, members, view } = startGame(["VAMPIRE", "DOCTOR", "DOCTOR", "VILLAGER", "VILLAGER"]);
  act(1, "night-action", members[3].id);
  act(2, "night-action", members[4].id);
  expect(view(1).myActionTarget).toBe(members[3].id);
  expect(view(2).myActionTarget).toBe(members[4].id);
  act(0, "night-action", members[3].id);
  act(0, "end-night");
  expect(view(0).nightResult).toMatchObject({ saved: true, killedPlayerIds: [] });
  act(0, "start-vote");
  act(0, "finish-vote");
  act(0, "next-night");
  expect(() => act(1, "night-action", members[3].id)).toThrow(/art arda/);
  expect(() => act(2, "night-action", members[3].id)).not.toThrow();
});

test("a vampire who picks nobody does not block the attack, a disagreement does", () => {
  const idle = startGame(["VAMPIRE", "VAMPIRE", "VILLAGER", "VILLAGER", "VILLAGER"]);
  idle.act(0, "night-action", idle.members[2].id);
  idle.act(0, "end-night");
  expect(idle.view(0).nightResult?.killedPlayerIds).toEqual([idle.members[2].id]);

  const split = startGame(["VAMPIRE", "VAMPIRE", "VILLAGER", "VILLAGER", "VILLAGER"]);
  split.act(0, "night-action", split.members[2].id);
  split.act(1, "night-action", split.members[3].id);
  split.act(0, "end-night");
  expect(split.view(0).nightResult?.killedPlayerIds).toEqual([]);
});

test("the host edits room settings in the lobby and vampires must be a minority", () => {
  const created = createRoom({ name: "Ayar", vampireCount: 1, doctorCount: 0, reward: "garlic", avatar: "villager-01" });
  const code = created.room.code;
  const others = ["B", "C", "D"].map((name, index) => joinRoom(code, `Ayar ${name}`, `villager-0${index + 2}`));
  [created, ...others].forEach(({ token }) => mutateRoom(code, token, "lock-avatar"));
  const configure = (value: unknown, token = created.token) => mutateRoom(code, token, "configure-room", JSON.stringify(value));
  expect(() => configure({ vampireCount: 2 }, others[0].token)).toThrow(/oda kurucusu/);
  expect(() => configure({ nightSeconds: 5 })).toThrow(/Gece süresi/);
  expect(configure({ vampireCount: 2, nightSeconds: 60, discussionSeconds: 0 }).settings).toMatchObject({ vampireCount: 2, doctorCount: 0, nightSeconds: 60, discussionSeconds: 0 });
  expect(() => mutateRoom(code, created.token, "start")).toThrow(/yarısından az/);
  configure({ vampireCount: 1 });
  expect(mutateRoom(code, created.token, "start").phase).toBe("ROLE_REVEAL");
});

test("abstaining completes the vote, and the exiled role is public only when the setting allows", () => {
  for (const revealRoles of ["exile", "none"] as const) {
    const { act, members, view } = startGame(["VILLAGER", "VAMPIRE", "VILLAGER", "VILLAGER", "VILLAGER"], { revealRoles });
    act(0, "end-night");
    act(0, "start-vote");
    act(0, "vote", members[2].id);
    act(1, "vote", members[2].id);
    act(2, "abstain");
    act(3, "abstain");
    expect(view(0).voteCount).toBe(4);
    expect(view(0).voteResult).toBeNull();
    act(4, "abstain");
    expect(view(0).voteResult).toMatchObject({ eliminatedPlayerId: members[2].id, abstained: 3 });
    expect(view(0).players[2]).toMatchObject({ alive: false, exit: "exiled", role: revealRoles === "exile" ? "VILLAGER" : null });
    expect(view(0).players[1].role).toBeNull();
    expect(view(0).history).toEqual([]);
  }
});

test("leaving, kicking and host handover keep the game moving", () => {
  const { code, act, members, view } = startGame(["VILLAGER", "VAMPIRE", "VILLAGER", "VILLAGER", "VILLAGER", "VILLAGER"]);
  act(0, "end-night");
  act(0, "start-vote");
  [1, 2, 3, 4].forEach((index) => act(index, "vote", members[1].id));
  // Oy vermeyen tek kişi masadan kalkınca oylama beklemez; kurucu ayrıldığı için yönetim devrolur.
  act(5, "vote", members[2].id);
  act(0, "leave");
  expect(view(2).winner).toBe("VILLAGERS");
  expect(view(1).isHost).toBe(true);
  act(1, "play-again");
  expect(view(1).players).toHaveLength(5);
  expect(() => readRoom(code, members[0].token)).toThrow(/oturumu bulunamadı/);
  expect(() => act(2, "kick", members[3].id)).toThrow(/oda kurucusu/);
  act(1, "kick", members[3].id);
  expect(view(1).players).toHaveLength(4);
  act(1, "transfer-host", members[2].id);
  expect(view(2).isHost).toBe(true);
});

test("another player can take over only when the host has gone quiet", () => {
  const { code, act, view } = startGame(["VILLAGER", "VAMPIRE", "VILLAGER", "VILLAGER"]);
  expect(view(1).hostAway).toBe(false);
  expect(() => act(1, "claim-host")).toThrow(/hâlâ bağlı/);
  const state = exportRoomState(code);
  state.hostSeenAt = Date.now() - 120_000;
  importRoomState(state);
  expect(view(1).hostAway).toBe(true);
  expect(act(1, "claim-host").isHost).toBe(true);
  expect(view(0).isHost).toBe(false);
});

test("the hunter may pass and the host can move on when the hunter is absent", () => {
  const { act, members, view } = startGame(["VILLAGER", "HUNTER", "VAMPIRE", "VILLAGER", "VILLAGER", "VILLAGER"]);
  act(2, "night-action", members[1].id);
  act(0, "end-night");
  expect(view(0).phase).toBe("HUNTER_CHOICE");
  expect(() => act(3, "hunter-pass")).toThrow(/oda kurucusu/);
  act(0, "hunter-pass");
  expect(view(0).phase).toBe("DAY_RESULT");
  expect(view(0).deadline).toBeGreaterThan(Date.now());
});

test("seer notes and vampire team stay private, the witch can undo, and the summary opens at the end", () => {
  const { act, members, view } = startGame(["SEER", "WITCH", "VAMPIRE", "HUNTER", "VILLAGER", "VILLAGER"]);
  act(0, "night-action", members[2].id);
  act(1, "witch-poison", members[4].id);
  expect(act(1, "witch-cancel", "poison").witchPoisonTarget).toBeNull();
  act(2, "night-action", members[3].id);
  act(0, "end-night");
  act(3, "hunter-shot", members[5].id);
  expect(view(1).hunterShots).toEqual([{ hunterId: members[3].id, targetId: members[5].id }]);
  expect(view(1).me.witchPoisonUsed).toBe(false);
  expect(view(0).seerNotes).toEqual([{ night: 1, targetId: members[2].id, vampire: true }]);
  expect(view(1)).not.toHaveProperty("seerNotes");
  expect(view(1)).not.toHaveProperty("vampireTeamIds");
  expect(view(2).vampireTeamIds).toEqual([]);
  act(0, "start-vote");
  [0, 1, 2, 4].forEach((index) => act(index, "vote", members[2].id));
  const end = view(1);
  expect(end.winner).toBe("VILLAGERS");
  expect(end.history).toHaveLength(1);
  expect(end.history[0]).toMatchObject({ attackTargetId: members[3].id, killedIds: [members[3].id], exiledId: members[2].id });
  expect(end.history[0].votes?.[members[0].id]).toBe(members[2].id);
});

test("house choices are validated by the server", () => {
  const created = createRoom({ name: "Evci", vampireCount: 1, doctorCount: 0, reward: "garlic", house: { roof: 99 } });
  expect(created.room.me.cosmetics.house).toEqual({ roof: 0, wall: 0, garden: 0, lamp: 0, cape: 0 });
  const house = { roof: 1, wall: 2, garden: 1, lamp: 1, cape: 3 };
  expect(mutateRoom(created.room.code, created.token, "set-house", JSON.stringify(house)).me.cosmetics.house).toEqual(house);
  expect(() => mutateRoom(created.room.code, created.token, "set-house", JSON.stringify({ ...house, cape: -1 }))).toThrow(/geçersiz/);
});

test("weather follows the calendar month and stays the same all day", () => {
  const at = (iso: string) => seasonFor(new Date(iso));
  for (const month of ["12", "01", "02"]) for (let day = 10; day < 20; day += 1) {
    const { season, weather } = at(`2026-${month}-${day}T12:00:00Z`);
    expect(season).toBe("kis");
    expect(["kar", "bulut"]).toContain(weather);
  }
  for (const month of ["03", "04", "10", "11"]) expect(["yagmur", "bulut"]).toContain(at(`2026-${month}-15T12:00:00Z`).weather);
  for (const month of ["05", "06", "07", "08", "09"]) expect(at(`2026-${month}-15T12:00:00Z`).weather).toBe("acik");
  expect(at("2026-12-22T06:00:00Z")).toEqual(at("2026-12-22T19:00:00Z"));
});

test("levels and wins are counted per side", () => {
  expect(levelFor(0)).toBe(1);
  expect(levelFor(xpForLevel(3))).toBe(3);
  expect(levelFor(xpForLevel(3) - 1)).toBe(2);
  expect(didWin("JESTER", "VILLAGERS")).toBe(false);
  expect(didWin("JESTER", "JESTER")).toBe(true);
  expect(didWin("WITCH", "VILLAGERS")).toBe(true);
  expect(didWin("VAMPIRE", "VAMPIRES")).toBe(true);
});
