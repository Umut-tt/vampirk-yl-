"use client";

import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ExtraRole, MiniGameMode, PlayerView, Reward, RoomView } from "@/lib/game";
import type { AvatarConfig } from "@/lib/player-avatars";
import { DEFAULT_AVATAR_CONFIG, PLAYER_AVATARS, PLAYER_AVATAR_NAMES, type PlayerAvatarId } from "@/lib/player-avatars";
import { FARM_PLOT_POINTS } from "@/lib/farm-config";
import { validatePlayerName } from "@/lib/player-name";
import { DEFAULT_VILLAGE_NAME } from "@/lib/game-constants";
import { GameServiceError, httpGameService } from "@/lib/game-service";
import { QRCodeSVG } from "qrcode.react";
import { AvatarPicker, AvatarPreview, GarlicArtwork, PlayerAvatar, ROLE_BRIEFS, ROLE_NAMES, VillageCharacters } from "@/components/player-art";
import { subscribeToRoom } from "@/lib/supabase-browser";
import { NarratorAudioManager } from "@/lib/narrator-audio";
import type { NarratorCue } from "@/lib/narrator-assets";
import { CropGrow } from "@/components/CropGrow";
import { DayNightScene, type Scene } from "@/components/DayNightScene";
import { ExileScene } from "@/components/ExileScene";
import { FlipCard } from "@/components/FlipCard";
import { GameSummary, RewardLine } from "@/components/GameSummary";
import { HouseEditor, HouseLayers, HouseOrnaments } from "@/components/HouseDecor";
import { HowToPlay } from "@/components/HowToPlay";
import { ProgressPanel } from "@/components/ProgressPanel";
import { RolePeek } from "@/components/RolePeek";
import { WeatherLayer } from "@/components/WeatherLayer";
import { PixelImg } from "@/components/PixelImg";
import { sfx } from "@/lib/sfx";
import type { HouseConfig } from "@/lib/house-cosmetics";
import { readHousePreference, readProgress, recordGame, saveHousePreference, type GameReward } from "@/lib/progress";
import { groundArt, seasonFor } from "@/lib/season";
import { useWakeLock } from "@/lib/use-wake-lock";
import { asset } from "@/lib/game-assets";
import { villageLayout, type VillageSlot } from "@/lib/village-layout";
import { addBots, forgetBots, loadBots, stepBots, TEST_BOTS_ENABLED, type TestBot } from "@/lib/test-bots";

const STORAGE_KEY = "vampir-koylu-session";
const AVATAR_PREFERENCE_KEY = "vk:avatar-preference";
type SavedSession = { code: string; token: string };
type AvatarPreference = { avatar: string; avatarConfig: AvatarConfig };

function readAvatarPreference(): AvatarPreference {
  const fallback = { avatar: PLAYER_AVATARS[0], avatarConfig: DEFAULT_AVATAR_CONFIG };
  try {
    const stored = window.localStorage.getItem(AVATAR_PREFERENCE_KEY);
    if (!stored) return fallback;
    const parsed = JSON.parse(stored) as Partial<AvatarPreference>;
    if (typeof parsed.avatar !== "string" || !PLAYER_AVATARS.includes(parsed.avatar as typeof PLAYER_AVATARS[number])) return fallback;
    const config = parsed.avatarConfig;
    if (!config || !Object.values(config).every(Number.isInteger)) return fallback;
    if (config.skin < 0 || config.skin > 3 || config.hairStyle < 0 || config.hairStyle > 3 ||
      config.hairColor < 0 || config.hairColor > 4 || config.outfitColor < 0 || config.outfitColor > 5 ||
      config.accessory < 0 || config.accessory > 4) return fallback;
    return { avatar: parsed.avatar, avatarConfig: config };
  } catch {
    return fallback;
  }
}

function saveAvatarPreference(avatar: string, avatarConfig: AvatarConfig) {
  try {
    window.localStorage.setItem(AVATAR_PREFERENCE_KEY, JSON.stringify({ avatar, avatarConfig }));
  } catch {
    // Oda state'i sunucuda kalıcıdır; local preference opsiyoneldir.
  }
}

const EXTRA_ROLES: { id: ExtraRole; name: string; summary: string }[] = [
  { id: "SEER", name: "Gözcü", summary: "Gecede en fazla bir kişiye bakar; toplam hakkı oyuncu sayısına göre artar." },
  { id: "JESTER", name: "Soytarı", summary: "Gündüz oylamasında sürgün edilirse tek başına kazanır." },
  { id: "HUNTER", name: "Avcı", summary: "Elendiğinde seçtiğin bir oyuncuyu da yanında götürür." },
  { id: "WITCH", name: "Cadı", summary: "Oyun boyunca bir koruma iksiri ve bir zehir hakkı vardır." },
  { id: "MAYOR", name: "Muhtar", summary: "Gündüz oylamasındaki oyu iki sayılır." },
];

// Bahçe: tohum ekilene kadar çıplak toprak; ekilince filiz, korununca yeşillik.
/** Çatıdaki karga yerleri: tepe, sol saçak, sağ saçak. */
const CROW_SPOTS = [["50%", "-6%"], ["18%", "12%"], ["82%", "12%"]] as const;
const GARDEN_ART = { bare: "bahceToprak", sprout: "bahceFiliz", grown: "bahce" } as const;

// Ev kutusu: genişlik hem alan genişliğine hem yüksekliğine sığar (cqw/cqh, köy alanı bir container).
function villageHouseStyle(slot: VillageSlot): React.CSSProperties {
  return {
    "--vx": slot.x,
    "--vy": slot.y,
    "--vw": slot.w,
    "--vwh": slot.wByHeight,
    // Arka sıra önde çizilir: kapı önündeki karakterleri öndeki evlerin bahçeleri örtmesin.
    zIndex: slot.row === 1 ? 4 : 2,
  } as React.CSSProperties;
}

// Meydana yürüyüş: karakter kendi kapısından meydandaki yerine kayar.
function villageDwellerStyle(slot: VillageSlot, gathering: boolean): React.CSSProperties {
  return {
    "--dx": gathering ? slot.px - slot.x : 0,
    "--dy": gathering ? slot.py - slot.y : 0,
  } as React.CSSProperties;
}

function PlayerCard({
  player,
  selected,
  mark,
  detail,
  publicDeath = false,
  actionArt,
  garlic = false,
  mayor = false,
  voteTarget = false,
  voteSelected = false,
  village,
  onClick,
}: {
  player: PlayerView;
  selected?: boolean;
  mark?: ReactNode;
  detail?: string;
  publicDeath?: boolean;
  actionArt?: string;
  garlic?: boolean;
  mayor?: boolean;
  voteTarget?: boolean;
  voteSelected?: boolean;
  /** Köy görünümünde evin yeri ve karakterin nerede durduğu. */
  village?: { slot: VillageSlot; gathering: boolean; inside: boolean; snow: boolean; crows?: number; bloodTrail?: boolean };
  onClick?: () => void;
}) {
  // Telefonda kısa veya hafif kayan bir dokunuş da seçim sayılır: seçim parmak kalkınca yapılır,
  // tarayıcının "click" olayını üretip üretmemesine bağlı kalmaz. Liste kaydırılırken seçim yapılmaz.
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const handledAt = useRef(0);
  return (
    <div
      className={`player-card${village ? ` village-house village-row-${village.slot.row}${village.inside ? " is-inside" : ""}${village.gathering ? " is-gathering" : ""}` : ""}${player.alive ? "" : " dead"}${onClick ? " selectable" : ""}${selected ? " selected" : ""}${voteTarget ? " vote-target" : ""}${voteSelected ? " vote-selected" : ""}${publicDeath ? " fx-shake" : ""}`}
      style={village ? villageHouseStyle(village.slot) : undefined}
      onPointerDown={onClick ? (event) => {
        press.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      } : undefined}
      onPointerUp={onClick ? (event) => {
        const start = press.current;
        press.current = null;
        if (!start || start.id !== event.pointerId) return;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 16) return;
        handledAt.current = Date.now();
        onClick();
      } : undefined}
      onPointerCancel={() => { press.current = null; }}
      onClick={onClick ? () => {
        if (Date.now() - handledAt.current < 700) return;
        onClick();
      } : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-pressed={onClick ? Boolean(selected) : undefined}
      onKeyDown={onClick ? (event) => { if (event.key === "Enter" || event.key === " ") onClick(); } : undefined}
    >
      {village ? <>
        <span className="village-garden" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(`${GARDEN_ART[player.garden ?? "bare"]}${village.snow ? "Kar" : ""}`)} alt="" className="village-garden-img" draggable={false} />
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset(village.slot.variant)} alt="" className="village-house-img" draggable={false} />
        <HouseLayers variant={village.slot.variant} house={player.cosmetics.house} snow={village.snow} />
        <HouseOrnaments house={player.cosmetics.house} />
        <span className="village-window-glow" aria-hidden="true" />
        {/* Gece öldürülenin kapısından sızan kan ve uzaklaşan ayak izleri (gün boyu kalır). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {village.bloodTrail && <img src={asset("kanIzi")} alt="" className="village-blood" draggable={false} />}
        {/* Oylamada bu eve düşen her oy için çatıya bir karga konar (en çok 3, fazlası sayıyla). */}
        {(village.crows ?? 0) > 0 && <span className="village-crows" aria-hidden="true">
          {Array.from({ length: Math.min(3, village.crows ?? 0) }, (_, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={index} src={asset("karga")} alt="" className="village-crow" style={{ "--crow-i": index, "--crow-x": CROW_SPOTS[index][0], "--crow-y": CROW_SPOTS[index][1] } as React.CSSProperties} draggable={false} />
          ))}
          {(village.crows ?? 0) > 3 && <span className="village-crow-count">×{village.crows}</span>}
        </span>}
        {!player.alive && (player.exit === "exiled" || player.exit === "left"
          // Sürgün edilen ya da ayrılan oyuncu ölmedi: mezar yerine kapısı tahtalanır.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={asset("tahta")} alt="" className="village-boards" draggable={false} />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={asset("mezarTasi")} alt="" className="village-grave" draggable={false} />)}
        {/* Evin sahibi: karakterler meydandayken ya da oyuncu öldüğünde evin önünde adı yazar. */}
        {(village.gathering || !player.alive) && <span className="village-plate" aria-hidden="true">{player.name}</span>}
        <span className="village-dweller" style={villageDwellerStyle(village.slot, village.gathering)}>
          <PlayerAvatar
            player={player}
            effectClass={publicDeath ? "fx-death" : ""}
            actionArt={actionArt}
            garlic={garlic}
            mayor={mayor}
            fullBody
          />
          <span className="player-name">{player.name}</span>
        </span>
        <span className="player-meta village-sr-only">{detail ?? (player.alive ? "Köy sakini" : "Elendi")}</span>
      </> : <>
        <PlayerAvatar
          player={player}
          effectClass={publicDeath ? "fx-death" : ""}
          actionArt={actionArt}
          garlic={garlic}
          mayor={mayor}
        />
        <div style={{ minWidth: 0 }}>
          <span className="player-name">{player.name}</span>
          <span className="player-meta">{detail ?? (player.alive ? "Köy sakini" : "Elendi")}</span>
        </div>
      </>}
      {mark && <span className={`player-mark${voteSelected ? " player-vote-mark" : ""}`}>{mark}</span>}
      {publicDeath && <span className="fx-blood" />}
    </div>
  );
}

function SoundToggle({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      className="button button-secondary button-small sound-toggle"
      type="button"
      aria-label={muted ? "Ses efektlerini aç" : "Ses efektlerini kapat"}
      aria-pressed={muted}
      title={muted ? "Ses efektlerini aç" : "Ses efektlerini kapat"}
      onClick={onToggle}
    >
      {muted ? "Ses efektleri: kapalı" : "Ses efektleri: açık"}
    </button>
  );
}

function NarratorControl({ room }: { room: RoomView }) {
  const [prepared, setPrepared] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const manager = useRef<NarratorAudioManager | null>(null);
  const previousPhase = useRef<RoomView["phase"] | null>(null);
  const previousDeaths = useRef("");
  const resultTimer = useRef<number | null>(null);
  manager.current ??= new NarratorAudioManager();

  // Anlatıcı kurucu için varsayılan olarak açık. Tarayıcılar sesi ancak bir dokunuştan sonra çaldığından
  // ilk dokunuşta (ör. "Oyunu başlat") kendiliğinden hazırlanır; menüden kapatılabilir.
  useEffect(() => {
    try { if (window.localStorage.getItem("vk-narrator") === "off") setEnabled(false); } catch {}
  }, []);

  useEffect(() => {
    if (!room.isHost || !enabled || prepared) return;
    const unlock = () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      void manager.current?.prepare().then(() => setPrepared(true));
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [enabled, prepared, room.isHost]);

  useEffect(() => {
    if (!room.isHost) return;
    const deaths = room.players.filter((player) => !player.alive).map((player) => player.id).sort().join(",");
    const oldPhase = previousPhase.current;
    const phaseChanged = oldPhase !== null && oldPhase !== room.phase;
    const deathsChanged = previousDeaths.current !== deaths;
    if (oldPhase === null) {
      previousPhase.current = room.phase;
      previousDeaths.current = deaths;
      if (phaseChanged && resultTimer.current !== null) {
        window.clearTimeout(resultTimer.current);
        resultTimer.current = null;
      }
      return;
    }
    previousPhase.current = room.phase;
    previousDeaths.current = deaths;
    if (oldPhase === "GAME_OVER" && room.phase === "LOBBY") {
      manager.current?.stop();
      sfx.setDucked(false);
      if (resultTimer.current !== null) {
        window.clearTimeout(resultTimer.current);
        resultTimer.current = null;
      }
      return;
    }
    if (!phaseChanged && !(room.phase === "HUNTER_CHOICE" && deathsChanged)) return;

    let cue: NarratorCue | null = null;
    if (phaseChanged && room.phase === "ROLE_REVEAL") cue = "roleReveal";
    else if (phaseChanged && room.phase === "NIGHT") cue = "night";
    else if (phaseChanged && room.phase === "DAY_RESULT") {
      cue = room.nightResult?.saved || room.nightResult?.witchSaved || room.nightResult?.garlicSaved
        ? "daySaved"
        : room.nightResult?.attackAgreed ? "day" : "dayQuiet";
    } else if (phaseChanged && room.phase === "VOTING") cue = "voting";
    else if (phaseChanged && room.phase === "HUNTER_CHOICE") cue = "hunterChoice";
    else if (phaseChanged && room.phase === "GAME_OVER") cue = "gameOver";
    if (enabled && prepared && cue) manager.current?.play(cue, (playing) => sfx.setDucked(playing));

    if (phaseChanged && room.phase === "NIGHT") sfx.play("night");
    if (phaseChanged && room.phase === "DAY_RESULT") {
      sfx.play("dawn");
      const result = room.nightResult;
      const resultSound = result?.saved || result?.garlicSaved
        ? "protect"
        : result?.killedPlayerIds.length ? "kill" : null;
      if (resultSound) {
        resultTimer.current = window.setTimeout(() => {
          resultTimer.current = null;
          sfx.play(resultSound);
        }, 1000);
      }
    } else if (phaseChanged && room.phase === "GAME_OVER") {
      if (oldPhase === "HUNTER_CHOICE" && deathsChanged) sfx.play("kill");
      sfx.play("win");
    } else if (
      (room.phase === "HUNTER_CHOICE" && !phaseChanged && deathsChanged) ||
      (phaseChanged && oldPhase === "HUNTER_CHOICE" && room.phase !== "DAY_RESULT" && deathsChanged)
    ) {
      sfx.play("kill");
    }
  }, [enabled, prepared, room]);

  useEffect(() => () => {
    manager.current?.stop();
    if (resultTimer.current !== null) window.clearTimeout(resultTimer.current);
    sfx.setDucked(false);
  }, []);

  if (!room.isHost) return null;
  return (
    <button
      className="button button-secondary button-small"
      type="button"
      aria-pressed={enabled}
      onClick={async () => {
        const next = !enabled;
        setEnabled(next);
        try { window.localStorage.setItem("vk-narrator", next ? "on" : "off"); } catch {}
        if (!next) {
          manager.current?.stop();
          sfx.setDucked(false);
          return;
        }
        await manager.current?.prepare();
        setPrepared(true);
        manager.current?.play("roleReveal", (playing) => sfx.setDucked(playing));
      }}
    >
      {enabled ? "Anlatıcı: açık" : "Anlatıcı: kapalı"}
    </button>
  );
}

const FARM_PLOTS = FARM_PLOT_POINTS.map((_, index) => index);
const CHOICE_ACTIONS = new Set(["night-action", "witch-heal", "witch-poison", "vote", "hunter-shot"]);

function FieldGame({
  players,
  mode,
  active,
  elapsedMs,
  night,
  cropCount,
  beaverCount,
  score,
  seed,
  hostSound,
  onScore,
}: {
  players: PlayerView[];
  mode: MiniGameMode;
  active: boolean;
  elapsedMs: number;
  night: number;
  cropCount: number;
  beaverCount: number;
  score: number;
  seed: number;
  hostSound: boolean;
  onScore: (score: number) => void;
}) {
  const [markedPlots, setMarkedPlots] = useState<Set<number>>(() => new Set());
  const [displayScore, setDisplayScore] = useState(score);
  const [animationElapsedMs, setAnimationElapsedMs] = useState(elapsedMs);
  const [sweeping, setSweeping] = useState(false);
  const [pointer, setPointer] = useState({ x: 88, y: 80 });
  const [hitSpawn, setHitSpawn] = useState<number | null>(null);
  const [harvestingPlot, setHarvestingPlot] = useState<number | null>(null);
  const markedPlotsRef = useRef(new Set<number>());
  const scoredSpawnRef = useRef(-1);
  const scoreRef = useRef(score);
  const sweepingRef = useRef(false);
  const escapedSpawnRef = useRef(-1);

  useEffect(() => {
    scoreRef.current = Math.max(scoreRef.current, score);
    setDisplayScore(scoreRef.current);
  }, [score]);

  useEffect(() => {
    const timerStartedAt = Date.now() - elapsedMs;
    setAnimationElapsedMs(elapsedMs);
    if (!active) return;
    const interval = window.setInterval(() => {
      setAnimationElapsedMs(Date.now() - timerStartedAt);
    }, 100);
    return () => window.clearInterval(interval);
  }, [active, elapsedMs]);

  const spawnNumber = mode === "defend" ? Math.floor(animationElapsedMs / 1000) : -1;
  const spawnProgress = mode === "defend" ? animationElapsedMs % 1000 : 0;
  const beaverVisible = active && spawnNumber >= 0 && spawnNumber < beaverCount && spawnProgress < 760;
  const beaverEscaping = active && spawnNumber >= 0 && spawnNumber < beaverCount && spawnProgress >= 760;
  useEffect(() => {
    if (beaverEscaping && escapedSpawnRef.current !== spawnNumber) {
      escapedSpawnRef.current = spawnNumber;
      sfx.play("escape");
    }
  }, [beaverEscaping, spawnNumber]);
  const beaverPlot = (spawnNumber * 7 + seed) % FARM_PLOTS.length;
  const title = mode === "plant" ? "Hasat ek" : mode === "defend" ? "Kunduzları kov" : "Hasadı biç";
  const timeLeft = Math.max(0, Math.ceil((13_000 - animationElapsedMs) / 1000));
  const instruction = mode === "plant"
    ? "Boş tarlaya dokun: ekilen her parça sonraki gecenin kunduzlarını ve hasat miktarını artırır."
    : mode === "defend"
      ? "Görünen kunduza dokun. Vurdukların hasadı korur; ıskaladıkların kaçıp gider."
      : "Orağı basılı tutup ekinlerin üzerinden sürükle veya her ekine ayrı ayrı dokun.";

  function addPoint() {
    const next = scoreRef.current + 1;
    scoreRef.current = next;
    setDisplayScore(next);
    onScore(next);
    if (mode === "plant") sfx.play("plant");
    else if (mode === "defend") sfx.play("whack");
    else if (hostSound) sfx.play("harvest");
  }

  function markPlot(index: number) {
    if (!active) return;
    if (mode === "defend") {
      if (!beaverVisible || index !== beaverPlot || scoredSpawnRef.current === spawnNumber) return;
      scoredSpawnRef.current = spawnNumber;
      setHitSpawn(spawnNumber);
      addPoint();
      return;
    }

    if (mode === "harvest" && index >= cropCount) return;
    if (markedPlotsRef.current.has(index)) return;
    markedPlotsRef.current.add(index);
    setMarkedPlots(new Set(markedPlotsRef.current));
    if (mode === "harvest") {
      setHarvestingPlot(index);
      window.setTimeout(() => {
        setHarvestingPlot((current) => current === index ? null : current);
      }, 380);
    }
    addPoint();
  }

  function handlePointer(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setPointer({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
    const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-plot-index]") : null;
    const index = Number(target?.dataset.plotIndex);
    if (target && Number.isInteger(index)) markPlot(index);
  }

  function stopSweep() {
    sweepingRef.current = false;
    setSweeping(false);
  }

  const cropStage = Math.min(3, Math.floor(animationElapsedMs / 4000)) as 0 | 1 | 2 | 3;
  const hitCount = mode === "plant" ? FARM_PLOTS.length : mode === "harvest" ? cropCount : FARM_PLOTS.length;
  return (
    <div
      className={`field-game-overlay mode-${mode}${sweeping ? " is-sweeping" : ""}`}
      onPointerDown={(event) => {
        event.preventDefault();
        sweepingRef.current = true;
        setSweeping(true);
        handlePointer(event);
      }}
      onPointerMove={(event) => {
        if (sweepingRef.current) handlePointer(event);
      }}
      onPointerUp={stopSweep}
      onPointerCancel={stopSweep}
      onPointerLeave={stopSweep}
      role="group"
      aria-label={`Gece mini oyunu: ${title}`}
    >
      <VillageCharacters players={players} />
      <div className="field-game-heading">
        <div><span className="mini-label">Gece {night} · {mode === "plant" ? "ekim" : mode === "defend" ? "koruma" : "hasat"}</span><strong>{title}</strong></div>
        <div className="field-game-hud">
          <span className="score-chip">Süre 00:{String(timeLeft).padStart(2, "0")}</span>
          <span className="score-chip">Puan {displayScore}</span>
          {mode === "defend" && <span className="score-chip">Vurulan {Math.min(beaverCount, displayScore)}/{beaverCount}</span>}
        </div>
      </div>
      <div className="farm-board">
        {FARM_PLOTS.slice(0, hitCount).map((index) => {
          const marked = markedPlots.has(index);
          const activeBeaver = mode === "defend" && index === beaverPlot && beaverVisible;
          const escapedBeaver = mode === "defend" && index === beaverPlot && beaverEscaping && hitSpawn !== spawnNumber;
          const hitBeaver = mode === "defend" && index === beaverPlot && hitSpawn === spawnNumber;
          const { x, y } = FARM_PLOT_POINTS[index];
          return (
            <button
              type="button"
              key={index}
              data-plot-index={index}
              className={`farm-plot${marked ? " marked" : ""}${activeBeaver ? " has-beaver" : ""}${hitBeaver ? " hit-beaver" : ""}${escapedBeaver ? " escaped" : ""}`}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              aria-label={mode === "defend"
                ? hitBeaver ? "Kunduz vuruldu" : escapedBeaver ? "Kunduz kaçtı" : activeBeaver ? "Kunduza vur" : "Tarla noktası"
                : `${mode === "plant" ? "Ekin ek" : "Hasadı topla"} ${index + 1}`}
              aria-pressed={marked || activeBeaver}
              onClick={(event) => { if (event.detail === 0) markPlot(index); }}
            >
              {mode === "defend"
                ? activeBeaver || hitBeaver
                  ? <PixelImg name={hitBeaver ? "vurulmusKundur" : "kudnuz"} scale={1} alt="" />
                  : escapedBeaver
                    ? <PixelImg name="kacanKunduz" scale={1} alt="" />
                    : <span className="farm-empty-plot" />
                : mode === "plant"
                  ? marked ? <CropGrow stage={cropStage} scale={1} /> : <PixelImg name="ekinBaslangic" scale={1} alt="" />
                  : marked
                    ? harvestingPlot === index
                      ? <span className="farm-harvest-effect"><PixelImg name="ekinAnimasyon" scale={1} alt="" /><PixelImg name="ekinTopla" scale={1} alt="" /></span>
                      : <PixelImg name="ekinToplanmis" scale={1} alt="" />
                    : <CropGrow stage={3} scale={1} />}
            </button>
          );
        })}
        {mode === "harvest" && <span className="farm-sickle" style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }}>
          <PixelImg name={sweeping ? "orakAnimasyon" : "orak"} scale={1} alt="" />
        </span>}
      </div>
      <div className="field-game-footer">
        <span>{instruction}</span>
        {mode === "harvest" && <span className="score-chip">Korunan ekin {cropCount}</span>}
      </div>
    </div>
  );
}

function Home({
  onEnter,
  muted,
  onToggleMute,
}: {
  onEnter: (session: SavedSession, room: RoomView) => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const [name, setName] = useState("");
  const [villageName, setVillageName] = useState("");
  const [code, setCode] = useState("");
  const [vampires, setVampires] = useState(1);
  const [doctors, setDoctors] = useState(1);
  const [isPro, setIsPro] = useState(false);
  const [extrasUnlockedByAd, setExtrasUnlockedByAd] = useState(false);
  const [extraRoles, setExtraRoles] = useState<ExtraRole[]>([]);
  const [reward, setReward] = useState<Reward>("garlic");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mockAdOpen, setMockAdOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const nameValidation = validatePlayerName(name);

  useEffect(() => {
    const inviteCode = new URLSearchParams(window.location.search).get("room");
    if (inviteCode) setCode(inviteCode.replace(/\D/g, "").slice(0, 4));
  }, []);

  async function submit(event: FormEvent, action: "create" | "join") {
    event.preventDefault();
    setError("");
    if (nameValidation.error) {
      setError(nameValidation.error);
      return;
    }
    setBusy(true);
    try {
      const avatarPreference = readAvatarPreference();
      const result = action === "create"
        ? await httpGameService.createRoom({
          name: nameValidation.value,
          villageName,
          vampireCount: vampires,
          doctorCount: doctors,
          reward,
          isPro,
          extrasUnlockedByAd,
          extraRoles,
          avatar: avatarPreference.avatar,
          avatarConfig: avatarPreference.avatarConfig,
          house: readHousePreference(),
        })
        : await httpGameService.joinRoom(code, nameValidation.value, avatarPreference.avatar, avatarPreference.avatarConfig, readHousePreference());
      const session = { code: result.room.code, token: result.token };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      onEnter(session, result.room);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Odaya bağlanılamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell home-screen">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span><strong>Vampir Köylü</strong></div>
        <div className="home-header-actions">
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <button className="button button-secondary button-small" type="button" onClick={() => setHowToOpen(true)}>Nasıl oynanır?</button>
        </div>
      </header>
      <div className="main-wrap">
        <span className="eyebrow">Kurucunun masası</span>
        <h1>Köyünü kur.<br /><span style={{ color: "var(--gold)" }}>Masayı başlat.</span></h1>
        <p className="lead">Kurucu olarak köyü ve rolleri hazırla; diğer oyuncular davet koduyla katılsın.</p>
        <div className="home-grid">
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Yeni bir köy kur</h2><span className="tag">Kurucu</span></div>
            <form onSubmit={(event) => submit(event, "create")}>
              <div className="field"><label htmlFor="host-name">Köylü adın</label><input id="host-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required placeholder="Örn. Ayşe" />{name && nameValidation.error && <span className="form-error">{nameValidation.error}</span>}</div>
              <div className="field"><label htmlFor="village-name">Köy adı</label><input id="village-name" className="input" value={villageName} onChange={(event) => setVillageName(event.target.value)} maxLength={32} placeholder={DEFAULT_VILLAGE_NAME} /></div>
              <div className="field-label">Gizli roller</div>
              <div className="role-grid role-grid-core">
                <div className="role-setting"><label htmlFor="vampires">Vampir</label><input id="vampires" type="number" min={1} max={4} value={vampires} onChange={(event) => setVampires(Number(event.target.value))} /></div>
                <div className="role-setting"><label htmlFor="doctors">Doktor</label><input id="doctors" type="number" min={0} max={2} value={doctors} onChange={(event) => setDoctors(Number(event.target.value))} /></div>
              </div>
              <div className="field"><label htmlFor="reward">Hasat birincisi ödülü</label><select id="reward" className="select" value={reward} onChange={(event) => setReward(event.target.value as Reward)}><option value="garlic">Sarımsak — sonraki gece koruma</option><option value="vote_weight">Ek oy — sonraki oylamada +1 ağırlık</option></select></div>
              <details className="setup-extras room-settings">
                <summary>Ekstra roller<span>{extraRoles.length ? `${extraRoles.length} seçili` : "İsteğe bağlı"}</span></summary>
                <div className="extra-roles-heading">
                  <div><span className="field-label">Ekstra roller</span><p className="note">Her seçilen rol için bir oyuncu daha gerekir.</p></div>
                  <span className={`tag${isPro || extrasUnlockedByAd ? "" : " tag-locked"}`}>{isPro ? "Pro test" : extrasUnlockedByAd ? "Bu oyun açık" : "Kilitli"}</span>
                </div>
                <div className="setup-entitlements">
                  <label className="setup-pro-toggle" htmlFor="host-pro">
                    <input
                      id="host-pro"
                      type="checkbox"
                      checked={isPro}
                      onChange={(event) => {
                        setIsPro(event.target.checked);
                        if (!event.target.checked && !extrasUnlockedByAd) setExtraRoles([]);
                      }}
                    />
                    <span>Pro test erişimini aç</span>
                  </label>
                  {!isPro && !extrasUnlockedByAd && <button className="button button-secondary button-small setup-ad-button" type="button" onClick={() => setMockAdOpen(true)}>Reklam izle · bu oyunda aç</button>}
                  {!isPro && extrasUnlockedByAd && <span className="setup-ad-unlocked">Reklamla açıldı ✓</span>}
                </div>
                <div className="extra-role-grid">
                  {EXTRA_ROLES.map((role) => <label className={`extra-role-option${!isPro && !extrasUnlockedByAd ? " locked" : ""}`} key={role.id}>
                    <input
                      type="checkbox"
                      checked={extraRoles.includes(role.id)}
                      disabled={!isPro && !extrasUnlockedByAd}
                      onChange={(event) => {
                        setExtraRoles((current) => event.target.checked
                          ? [...current, role.id]
                          : current.filter((selected) => selected !== role.id));
                      }}
                    />
                    <span><strong>{role.name}</strong><small>{role.summary}</small></span>
                  </label>)}
                </div>
              </details>
              {error && <div className="form-error">{error}</div>}
              <button className="button setup-create-button" type="submit" disabled={busy}>{busy ? "Köy kuruluyor…" : "Köyü kur · davet kodu al"}</button>
            </form>
            <p className="note">Temel roller ücretsizdir. Pro test anahtarı ekstra rolleri bu odada açar; değilse kurucu lobide tek oyunluk reklam kilidini kullanabilir.</p>
          </section>
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Köye katıl</h2><span className="tag">Oyuncu</span></div>
            <p className="lead" style={{ fontSize: 12 }}>Kurucudan 4 haneli oda kodunu al veya davet bağlantısını aç.</p>
            <form onSubmit={(event) => submit(event, "join")}>
              <div className="field"><label htmlFor="join-name">Köylü adın</label><input id="join-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required placeholder="Masadaki adın" />{name && nameValidation.error && <span className="form-error">{nameValidation.error}</span>}</div>
              <div className="field"><label htmlFor="room-code">Oda kodu</label><input id="room-code" className="input" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" pattern="[0-9]{4}" required placeholder="0000" /></div>
              {error && <div className="form-error">{error}</div>}
              <button className="button button-secondary" type="submit" disabled={busy}>Köye katıl</button>
            </form>
            <div className="join-box"><span className="mini-label">Gizlilik</span><p className="note">Roller ve gece seçimleri sunucuda tutulur. Diğer oyuncular yalnızca oyun fazı sonuçlandığında gerekli bilgileri görür.</p></div>
          </section>
        </div>
        <ProgressPanel />
        <p className="footer-note">Aynı masada, herkes kendi telefonunda · Aynı odadaki cihazlar eşitlenir</p>
      </div>
      {howToOpen && <HowToPlay onClose={() => setHowToOpen(false)} />}
      {mockAdOpen && <div className="modal-backdrop" role="presentation" onClick={(event) => {
        if (event.target === event.currentTarget) setMockAdOpen(false);
      }}>
        <section className="mock-ad-modal panel" role="dialog" aria-modal="true" aria-labelledby="setup-ad-title">
          <span className="eyebrow">Ödüllü reklam · simülasyon</span>
          <h2 id="setup-ad-title">Ekstra rolleri bu oyun için aç</h2>
          <p>Bu prototipte gerçek reklam gösterilmez. Simülasyonu tamamlayınca kurulum sırasında ekstra rolleri seçebilirsin.</p>
          <div className="mock-ad-card"><span className="role-card-pixel-mark">✦</span><strong>Tek oyunluk erişim</strong><small>Gerçek reklam entegrasyonu henüz bağlı değil</small></div>
          <div className="game-actions">
            <button className="button button-small" type="button" onClick={() => {
              setExtrasUnlockedByAd(true);
              setMockAdOpen(false);
            }}>Simülasyonu tamamla</button>
            <button className="button button-secondary button-small" type="button" onClick={() => setMockAdOpen(false)}>Vazgeç</button>
          </div>
        </section>
      </div>}
    </main>
  );
}

function RoomScreen({
  session,
  room,
  setRoom,
  leave,
  muted,
  onToggleMute,
}: {
  session: SavedSession;
  room: RoomView;
  setRoom: (room: RoomView) => void;
  leave: (reason?: string) => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [fieldSceneReadyAt, setFieldSceneReadyAt] = useState<number | null>(null);
  const [mockAdOpen, setMockAdOpen] = useState(false);
  const [witchMode, setWitchMode] = useState<"heal" | "poison">("heal");
  const [roleViewed, setRoleViewed] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [retryAction, setRetryAction] = useState<{ action: string; value?: string | number } | null>(null);
  const [errorPhase, setErrorPhase] = useState<RoomView["phase"] | null>(null);
  const [playAgainBusy, setPlayAgainBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [cardHeld, setCardHeld] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmKick, setConfirmKick] = useState<string | null>(null);
  const [howToOpen, setHowToOpen] = useState(false);
  const [rolePeekOpen, setRolePeekOpen] = useState(false);
  const [season] = useState(() => seasonFor(new Date()));
  const [progress, setProgress] = useState(readProgress);
  const [reward, setReward] = useState<GameReward | null>(null);
  useWakeLock();
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/?room=${room.code}` : "";
  const alivePlayers = room.players.filter((player) => player.alive);
  const me = room.me;
  const previousPhase = useRef(room.phase);

  // Yeni sürgün: sahne yalnızca bu cihaz sürgünü canlı gördüyse oynar (sayfa yenilenince tekrar oynamaz).
  const [exileId, setExileId] = useState<string | null>(null);
  const knownExiles = useRef(new Set(room.players.filter((player) => player.exit === "exiled").map((player) => player.id)));
  useEffect(() => {
    const exiled = room.players.filter((player) => player.exit === "exiled").map((player) => player.id);
    const fresh = exiled.find((id) => !knownExiles.current.has(id));
    knownExiles.current = new Set(exiled);
    if (fresh) setExileId(fresh);
    else if (!exiled.length) setExileId(null);
  }, [room.players]);

  // Biten oyun bir kez sayılır; yeni oyunda ödül satırı silinir.
  useEffect(() => {
    if (room.phase !== "GAME_OVER") {
      setReward(null);
      return;
    }
    const earned = recordGame(room);
    if (earned) {
      setReward(earned);
      setProgress(readProgress());
    }
  }, [room]);

  // Geri sayım sunucu saatine göre: telefonun saati ileri ya da geri olsa da süre doğru görünür.
  const [clockOffset, setClockOffset] = useState(() => room.serverNow - Date.now());
  useEffect(() => {
    const offset = room.serverNow - Date.now();
    setClockOffset((current) => Math.abs(current - offset) > 1500 ? offset : current);
  }, [room]);

  useEffect(() => {
    if (previousPhase.current === room.phase) return;
    previousPhase.current = room.phase;
    setError("");
    setErrorPhase(null);
    setRetryAction(null);
    setMenuOpen(false);
    setConfirmClose(false);
    setConfirmLeave(false);
    setConfirmKick(null);
    setRolePeekOpen(false);
    setCardHeld(false);
    if (room.phase === "LOBBY") {
      setRoleViewed(false);
      setWitchMode("heal");
      setFieldSceneReadyAt(null);
      setMockAdOpen(false);
      setCopied(false);
      setNow(Date.now());
    }
  }, [room.phase]);

  const hasNightAction = room.phase === "NIGHT" && me.alive &&
    (me.role === "VAMPIRE" || me.role === "DOCTOR" || me.role === "SEER" || me.role === "WITCH");
  const canTarget = (player: PlayerView) => {
    if (room.phase === "VOTING") {
      return !room.voteResult && me.alive && player.alive;
    }
    if (room.phase === "HUNTER_CHOICE") {
      return room.isMyHunterChoice && player.alive && player.id !== me.id;
    }
    if (room.phase !== "NIGHT" || !hasNightAction) return false;
    if (me.role === "WITCH") {
      return witchMode === "heal"
        ? !me.witchHealUsed && player.alive
        : !me.witchPoisonUsed && player.alive && player.id !== me.id;
    }
    if (me.role === "VAMPIRE") return player.alive && player.role !== "VAMPIRE";
    if (me.role === "DOCTOR") return player.alive && player.id !== room.lastProtectedId;
    return me.role === "SEER" && !room.seerLookedTonight && (room.seerLooksRemaining ?? 0) > 0 && player.alive && player.id !== me.id;
  };

  // Dokunulan kart, sunucu cevabını beklemeden hemen seçili görünür.
  const [pendingChoice, setPendingChoice] = useState<string | null>(null);
  function choosePlayer(playerId: string) {
    setPendingChoice(playerId);
    window.setTimeout(() => setPendingChoice((current) => current === playerId ? null : current), 4000);
    if (room.phase === "HUNTER_CHOICE") {
      void act("hunter-shot", playerId);
    } else if (room.phase === "VOTING") {
      void act("vote", playerId);
    } else if (room.phase === "NIGHT" && me.role === "WITCH" && witchMode === "heal") {
      void act("witch-heal", playerId);
    } else if (room.phase === "NIGHT" && me.role === "WITCH") {
      void act("witch-poison", playerId);
    } else if (room.phase === "NIGHT") {
      void act("night-action", playerId);
    }
  }

  // Bir oyuncu dokunduğunda giden işlem ile arka plandaki yenileme yarışabiliyor: işlemden önce
  // başlamış bir yenileme işlemden sonra dönerse eski durumu yazıp seçimi siliyordu. Bu sayaçla
  // işlem sırasında veya sonrasında dönen eski yenilemeler yok sayılır.
  const mutationGen = useRef(0);
  const latestAct = useRef(0);
  const refreshInFlight = useRef(false);
  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const startedGen = mutationGen.current;
    try {
      const next = await httpGameService.readRoom(room.code, session.token);
      if (mutationGen.current === startedGen) setRoom(next);
    } catch (cause) {
      if (cause instanceof GameServiceError && /^(Oda bulunamadı|Oyuncu oturumu bulunamadı)/.test(cause.message)) {
        leave("Bu odada artık değilsin: oda kapandı ya da kurucu seni çıkardı.");
        return;
      }
      if (mutationGen.current === startedGen) {
        setError(cause instanceof Error ? cause.message : "Oda bağlantısı kesildi.");
        setErrorPhase(room.phase);
      }
    } finally {
      refreshInFlight.current = false;
    }
  }, [leave, room.code, room.phase, session.token, setRoom]);

  useEffect(() => {
    const interval = window.setInterval(() => { void refresh(); }, realtimeConnected ? 12000 : 1100);
    return () => window.clearInterval(interval);
  }, [refresh, realtimeConnected]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToRoom(room.code, () => { void refresh(); }, setRealtimeConnected);
    return () => {
      unsubscribe?.();
      setRealtimeConnected(false);
    };
  }, [refresh, room.code]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("room")) window.history.replaceState({}, "", window.location.pathname);
  }, []);

  async function act(action: string, value?: string | number): Promise<boolean> {
    const isPlayAgain = action === "play-again";
    setError("");
    setErrorPhase(null);
    setRetryAction(null);
    if (isPlayAgain) setPlayAgainBusy(true);
    mutationGen.current += 1;
    const actId = ++latestAct.current;
    try {
      const next = await httpGameService.act(room.code, session.token, action, value);
      mutationGen.current += 1;
      // Sonradan başlamış bir işlem varsa (ör. hasat puanı ile seçim üst üste), eski cevap yeni seçimi ezmesin.
      if (actId === latestAct.current) setRoom(next);
      if (CHOICE_ACTIONS.has(action)) setPendingChoice(null);
      if (action === "night-action" || action === "witch-heal" || action === "witch-poison") sfx.secret();
      if (action === "vote") sfx.play("vote");
      return true;
    } catch (cause) {
      mutationGen.current += 1;
      if (CHOICE_ACTIONS.has(action)) setPendingChoice(null);
      const conflict = cause instanceof GameServiceError && cause.status === 409;
      setError(conflict ? "Oda yoğun. İşlemin kaydedilemedi." : cause instanceof Error ? cause.message : "İşlem tamamlanamadı.");
      setErrorPhase(room.phase);
      if (conflict || isPlayAgain) setRetryAction({ action, value });
      return false;
    } finally {
      if (isPlayAgain) setPlayAgainBusy(false);
    }
  }

  // Hasat puanı her dokunuşta değil, en fazla yarım saniyede bir gönderilir; böylece aynı anda yapılan
  // gece seçimiyle sunucuda çakışma olmaz ve eski bir cevap seçimi silmez.
  const latestScore = useRef(0);
  const scoreTimer = useRef<number | null>(null);
  const actRef = useRef<typeof act | null>(null);
  function sendScore(next: number) {
    latestScore.current = Math.max(latestScore.current, next);
    if (scoreTimer.current !== null) return;
    scoreTimer.current = window.setTimeout(() => {
      scoreTimer.current = null;
      void actRef.current?.("score", latestScore.current);
    }, 450);
  }
  useEffect(() => {
    latestScore.current = 0;
  }, [room.night]);
  useEffect(() => () => {
    if (scoreTimer.current !== null) window.clearTimeout(scoreTimer.current);
  }, []);

  actRef.current = act;

  async function updateAvatar(action: string, avatar?: string) {
    setAvatarBusy(true);
    try {
      const success = await act(action, avatar);
      if (success && action === "choose-avatar" && typeof avatar === "string") {
        saveAvatarPreference(avatar, me.cosmetics.avatarConfig);
      }
    } finally {
      setAvatarBusy(false);
    }
  }

  async function updateHouse(house: HouseConfig) {
    if (await act("set-house", JSON.stringify(house))) saveHousePreference(house);
  }

  async function leaveRoom() {
    // Odadaki son kişi lobiden çıkıyorsa oda da kapanır.
    if (room.isHost && room.phase === "LOBBY" && room.players.length === 1) return closeRoom();
    try {
      await httpGameService.act(room.code, session.token, "leave");
      forgetBots(room.code);
      leave();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Odadan ayrılınamadı.");
      setErrorPhase(room.phase);
    }
  }

  function configure(change: Partial<RoomView["settings"]>) {
    void act("configure-room", JSON.stringify(change));
  }

  async function closeRoom() {
    setError("");
    setErrorPhase(null);
    try {
      await httpGameService.closeRoom(room.code, session.token);
      forgetBots(room.code);
      leave();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Oda kapatılamadı.");
      setErrorPhase(room.phase);
    }
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Bağlantı panoya kopyalanamadı; adres çubuğundan paylaşabilirsiniz.");
      setErrorPhase(room.phase);
    }
  }

  const timeLeft = room.deadline ? Math.max(0, Math.ceil((room.deadline - now - clockOffset) / 1000)) : 0;
  const nightElapsedSeconds = room.phase === "NIGHT" ? room.settings.nightSeconds - timeLeft : 0;
  const miniGameStart = Math.min(5, room.settings.nightSeconds);
  const miniGameEnd = Math.min(room.settings.nightSeconds, miniGameStart + 1.6 + 13 + 0.4);
  const miniGameWindowActive = room.phase === "NIGHT" &&
    nightElapsedSeconds >= miniGameStart &&
    nightElapsedSeconds < miniGameEnd;
  const miniGameElapsedMs = fieldSceneReadyAt === null ? 0 : Math.max(0, now - fieldSceneReadyAt);
  const miniGameSceneActive = miniGameWindowActive && fieldSceneReadyAt !== null && me.alive;
  const miniGameActive = miniGameSceneActive && miniGameElapsedMs < 13_000;
  const restingVillage = room.phase === "NIGHT" && nightElapsedSeconds >= miniGameEnd;
  // Köy görünümü: tarla mini oyunu dışında köy sakinleri listesi, her oyuncunun evi olarak çizilir.
  const villageMode = !miniGameSceneActive;
  const villageNight = room.phase === "NIGHT";
  const villageGathering = room.phase === "VOTING";
  const villageSlots = villageLayout(room.players.length);
  // Köy alanının ölçüsü CSS değişkeni olarak yazılır: evler ve yürüyüş bu birimlerle konumlanır.
  const villageListRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = villageListRef.current;
    if (!element || !villageMode) return;
    const update = () => {
      element.style.setProperty("--cqw", `${element.clientWidth / 100}px`);
      element.style.setProperty("--cqh", `${element.clientHeight / 100}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [villageMode]);
  const currentTarget = room.myActionTarget;
  const title = room.phase === "LOBBY" ? "Köy meydanı"
    : room.phase === "ROLE_REVEAL" ? "Gizli rol kartı"
    : room.phase === "NIGHT" ? "Gece nöbeti"
      : room.phase === "DAY_RESULT" ? "Gün doğdu"
        : room.phase === "VOTING" ? "Meydan oylaması"
          : room.phase === "HUNTER_CHOICE" ? "Avcının son sözü" : "Oyun sona erdi";
  const scene: Scene = room.phase === "NIGHT" ? miniGameWindowActive ? "field" : "evening"
    : room.phase === "ROLE_REVEAL" || room.phase === "HUNTER_CHOICE" ||
      (room.phase === "GAME_OVER" && room.winner === "VAMPIRES")
      ? "evening" : "morning";

  useEffect(() => {
    setFieldSceneReadyAt(null);
  }, [room.night, scene]);

  // Yatayda sağdaki köy sakinleri şeridi oyuncu sayısına göre 1, 2 veya 3 sütun olur.
  const railCols = room.players.length <= 4 ? 1 : room.players.length <= 8 ? 2 : 3;
  const [rotateHintClosed, setRotateHintClosed] = useState(false);

  // Test botları (yalnızca geliştirme/önizleme): kurucunun sayfası açıkken botları oynatır.
  const [bots, setBots] = useState<TestBot[]>([]);
  const [botsBusy, setBotsBusy] = useState(false);
  const botsStepping = useRef(false);
  useEffect(() => {
    if (TEST_BOTS_ENABLED && room.isHost) setBots(loadBots(room.code));
  }, [room.code, room.isHost]);
  const botsActive = TEST_BOTS_ENABLED && room.isHost && bots.length > 0 && room.phase !== "GAME_OVER";
  useEffect(() => {
    if (!botsActive) return;
    const interval = window.setInterval(() => {
      if (botsStepping.current) return;
      botsStepping.current = true;
      void stepBots(room.code, bots).finally(() => { botsStepping.current = false; });
    }, 1400);
    return () => window.clearInterval(interval);
  }, [botsActive, bots, room.code]);
  async function fillWithBots(target: number) {
    setBotsBusy(true);
    try {
      setBots(await addBots(room, Math.max(0, target - room.players.length)));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Botlar eklenemedi.");
      setErrorPhase(room.phase);
    } finally {
      setBotsBusy(false);
    }
  }

  const exiledPlayer = room.players.find((player) => player.id === exileId);
  const winnerName = room.winner === "VILLAGERS" ? "Köylüler kazandı"
    : room.winner === "VAMPIRES" ? "Vampirler kazandı"
      : room.winner === "JESTER" ? "Soytarı tek başına kazandı" : "";

  function phaseContent() {
    if (room.phase === "LOBBY") {
      const needed = Math.max(4, room.settings.vampireCount + room.settings.doctorCount + room.settings.extraRoles.length + 1, room.settings.vampireCount * 2 + 1);
      const allCharactersLocked = room.players.every((player) => player.avatarLocked);
      return <div className="lobby-setup-grid">
        <span className="eyebrow">Oyun öncesi · {room.players.length}/{needed} oyuncu gerekli</span>
        <p className="village-title">{room.villageName}</p>
        <h2>Herkes masada mı?</h2>
        <p className="lobby-description">Oda kodunu paylaş, temel rolleri ayarla ve istersen kurucu hesabıyla ekstra rollerin kilidini aç.</p>
        <div className="vote-list">
          <span className="vote-pill">{room.settings.vampireCount} vampir</span>
          <span className="vote-pill">{room.settings.doctorCount} doktor</span>
          {room.settings.extraRoles.map((role) => <span className="vote-pill" key={role}>{ROLE_NAMES[role]}</span>)}
          <span className="vote-pill">{room.settings.reward === "garlic" ? "Sarımsak ödülü" : "Ek oy ödülü"}</span>
          <span className="vote-pill">Gece {room.settings.nightSeconds} sn</span>
          {room.settings.discussionSeconds > 0 && <span className="vote-pill">Tartışma {room.settings.discussionSeconds / 60} dk</span>}
        </div>
        <section className="lobby-character-panel">
          <div className="lobby-character-heading">
            <div><span className="field-label">Karakter seçimi</span><p className="note">Her oyuncu boşta bir karakter seçip kilitlesin. Kilitli karakterler başkalarına kapanır.</p></div>
            <span className="tag">{room.players.filter((player) => player.avatarLocked).length}/{room.players.length} kilitli</span>
          </div>
          {!me.avatarLocked && <AvatarPicker
            player={me}
            players={room.players}
            disabled={avatarBusy}
            onChange={(avatar) => { void updateAvatar("choose-avatar", avatar); }}
            onRandom={() => {
              const open = PLAYER_AVATARS.filter((avatar) =>
                !room.players.some((player) => player.id !== me.id && player.avatarLocked && player.cosmetics.avatar === avatar));
              const choice = open[Math.floor(Math.random() * open.length)];
              if (choice) void updateAvatar("choose-avatar", choice);
            }}
          />}
          {me.avatarLocked
            ? <div className="avatar-preview-row">
                <PlayerAvatar player={me} />
                <div><strong>{me.name}</strong><span>{PLAYER_AVATAR_NAMES[me.cosmetics.avatar as PlayerAvatarId] ?? "Köylü"}</span></div>
              </div>
            : <AvatarPreview avatar={me.cosmetics.avatar} name={me.name} />}
          <div className="game-actions avatar-lock-actions">
            {me.avatarLocked
              ? <button className="button button-secondary button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("unlock-avatar"); }}>Kilidi aç · değiştir</button>
              : <button className="button button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("lock-avatar"); }}>Seçimimi kilitle</button>}
          </div>
          <p className="note">{me.avatarLocked ? "Karakterin kilitlendi. Oyun başlamadan önce kilidi açıp değiştirebilirsin." : "Seçimin henüz ayrılmadı; başka biri aynı karakteri kilitlemeden seçimini onayla."}</p>
        </section>
        <HouseEditor house={me.cosmetics.house} progress={progress} onChange={(house) => { void updateHouse(house); }} />
        {room.isHost && <details className="room-settings">
          <summary>Oda ayarları<span>{room.settings.extraRoles.length ? `${room.settings.extraRoles.length} ekstra rol` : "Roller ve süreler"}</span></summary>
          <div className="room-config">
            <label>Vampir<select className="select" value={room.settings.vampireCount} onChange={(event) => configure({ vampireCount: Number(event.target.value) })}>{[1, 2, 3, 4].map((count) => <option key={count}>{count}</option>)}</select></label>
            <label>Doktor<select className="select" value={room.settings.doctorCount} onChange={(event) => configure({ doctorCount: Number(event.target.value) })}>{[0, 1, 2].map((count) => <option key={count}>{count}</option>)}</select></label>
            <label>Gece süresi<select className="select" value={room.settings.nightSeconds} onChange={(event) => configure({ nightSeconds: Number(event.target.value) })}>{[30, 45, 60].map((seconds) => <option key={seconds} value={seconds}>{seconds} saniye</option>)}</select></label>
            <label>Tartışma süresi<select className="select" value={room.settings.discussionSeconds} onChange={(event) => configure({ discussionSeconds: Number(event.target.value) })}><option value={0}>Süresiz</option>{[120, 180, 300].map((seconds) => <option key={seconds} value={seconds}>{seconds / 60} dakika</option>)}</select></label>
            <label>Roller ne zaman açılsın?<select className="select" value={room.settings.revealRoles} onChange={(event) => configure({ revealRoles: event.target.value as RoomView["settings"]["revealRoles"] })}><option value="exile">Sürgün edilince</option><option value="all">Her ölümde</option><option value="none">Oyun sonunda</option></select></label>
            <label>Hasat ödülü<select className="select" value={room.settings.reward} onChange={(event) => configure({ reward: event.target.value as Reward })}><option value="garlic">Sarımsak</option><option value="vote_weight">Ek oy</option></select></label>
          </div>
          <div className="extra-roles-panel">
          <div className="extra-roles-heading">
            <div><span className="field-label">Ekstra roller</span><p className="note">Pro veya tek oyunluk ödüllü reklam ile açılır · Rol başına bir oyuncu.</p></div>
            <span className={`tag${room.extraRolesUnlocked ? "" : " tag-locked"}`}>{room.hostIsPro ? "Pro" : room.extraRolesUnlocked ? "Bu oyun açık" : "Kilitli"}</span>
          </div>
          <div className="extra-role-grid">
            {EXTRA_ROLES.map((role) => <label className={`extra-role-option${!room.extraRolesUnlocked ? " locked" : ""}`} key={role.id}>
              <input
                type="checkbox"
                checked={room.settings.extraRoles.includes(role.id)}
                disabled={!room.extraRolesUnlocked}
                onChange={(event) => {
                  const selected = new Set(room.settings.extraRoles);
                  if (event.target.checked) selected.add(role.id);
                  else selected.delete(role.id);
                  void act("configure-extras", EXTRA_ROLES.map((item) => item.id).filter((item) => selected.has(item)).join(","));
                }}
              />
              <span><strong>{role.name}</strong><small>{role.summary}</small></span>
            </label>)}
          </div>
          <div className="game-actions host-unlock-actions">
            <button className="button button-secondary button-small" onClick={() => void act("set-pro", room.hostIsPro ? "false" : "true")}>
              {room.hostIsPro ? "Pro testi kapat" : "Pro testi aç"}
            </button>
            {!room.extraRolesUnlocked && <button className="button button-small" onClick={() => setMockAdOpen(true)}>Reklam izle · bu oyunda aç</button>}
          </div>
          </div>
        </details>}
        {TEST_BOTS_ENABLED && room.isHost && <div className="test-bots-panel">
          <div><strong>Test botları</strong><span>{bots.length ? `${bots.length} bot masada. Sen kurucu olarak oyunu yönetirsin, botlar kendi hamlelerini yapar.` : "Tek cihazla denemek için odayı botlarla doldur."}</span></div>
          <div className="game-actions">
            <button className="button button-secondary button-small" type="button" disabled={botsBusy} onClick={() => void fillWithBots(Math.max(needed, 4))}>Botlarla {Math.max(needed, 4)} kişiye tamamla</button>
            <button className="button button-secondary button-small" type="button" disabled={botsBusy} onClick={() => void fillWithBots(room.players.length + 1)}>+1 bot</button>
          </div>
        </div>}
        {room.isHost
          ? <><button className="button button-small lobby-start-button" disabled={room.players.length < needed || !allCharactersLocked} onClick={() => void act("start")}>Gizli rolleri dağıt · başlat</button>{!allCharactersLocked && <p className="note">Oyunu başlatmak için tüm oyuncuların farklı bir karakteri kilitlemesi gerekir.</p>}</>
          : <div className="action-hint">Kurucu oyun ayarlarını tamamlayınca herkes kendi rolünü gizlice açacak.</div>}
      </div>;
    }
    if (room.phase === "ROLE_REVEAL") {
      return <>
        <span className="eyebrow">Gizli açılış · {room.roleRevealReadyCount}/{room.players.length} hazır</span>
        <h2>Rolünü sessizce öğren</h2>
        <p className="role-reveal-lead">Telefonunu masada gizle ve kartı basılı tut. Bıraktığında kart kapanır.</p>
        <div className="role-reveal-stage">
          {me.role && <FlipCard key={me.role} role={me.role} label={ROLE_NAMES[me.role]} width={260} onReveal={() => setRoleViewed(true)} onHoldChange={setCardHeld} />}
          <div className={`role-brief${cardHeld && me.role ? " is-open" : ""}`} aria-live="polite">
            {cardHeld && me.role
              ? <>
                  <strong className="role-brief-name">{ROLE_NAMES[me.role]}</strong>
                  <dl>
                    <dt>Kimsin</dt><dd>{ROLE_BRIEFS[me.role].team}</dd>
                    <dt>Gece</dt><dd>{ROLE_BRIEFS[me.role].night}</dd>
                    <dt>Kazanmak</dt><dd>{ROLE_BRIEFS[me.role].win}</dd>
                  </dl>
                </>
              : <span className="role-brief-hint">{roleViewed ? "Kartı tekrar basılı tutarak rolünü ve görevini yeniden görebilirsin." : "Kartı basılı tut: rolün, gece görevin ve nasıl kazanacağın burada yazar."}</span>}
          </div>
        </div>
        <div className="game-actions role-ready-actions">
          <button className="button button-small" disabled={!roleViewed || room.meReady} onClick={() => void act("role-ready")}>
            {room.meReady ? "Hazırsın ✓" : "Hazırım"}
          </button>
          {room.isHost && <button className="button button-secondary button-small" onClick={() => void act("begin-night")}>Herkes için geceyi başlat</button>}
        </div>
        <p className="note">Tüm oyuncular hazır olduğunda gece otomatik başlar. Kurucu beklemeden ilerletebilir.</p>
      </>;
    }
    const outText = me.exit === "exiled" ? "Sürgün edildin" : me.exit === "left" ? "Oyundan çıktın" : "Öldün";
    const nameOf = (id: string) => room.players.find((player) => player.id === id)?.name ?? "?";
    const hunterLines = (ids: string[]) => room.hunterShots.filter((shot) => ids.includes(shot.hunterId)).map((shot) => (
      <div className="result-box" key={shot.hunterId}>Avcı {nameOf(shot.hunterId)}, {nameOf(shot.targetId)} oyuncusunu yanında götürdü.</div>
    ));
    if (room.phase === "NIGHT") {
      if (!me.alive) {
        return <>
          <span className="eyebrow">Gece {room.night} · izleyici</span>
          <h2>{outText}. Gece sürüyor.</h2>
          <p>İzleyebilirsin; kurucu geceyi bitirince ekranın yeni faza otomatik geçer.</p>
        </>;
      }
      const miniGameTitle = room.farm.mode === "plant" ? "Hasat ekimi"
        : room.farm.mode === "defend" ? "Kunduzları kov" : "Hasadı biç";
      return <>
        <span className="eyebrow">Gece {room.night} · herkesin ekranı aynı</span>
        <h2>{miniGameTitle} <span className="timer">· 00:{String(timeLeft).padStart(2, "0")}</span></h2>
        <p>Bu geceki mini oyun tarlanın üzerinde görünür; ekim, kunduz nöbeti ve hasat görevleri gecelere göre sırayla değişir. Gece seçimin varsa köydeki evlerden yap, işaretler yalnızca sana görünür.</p>
        {hasNightAction && <div className="action-hint">{currentTarget
          ? "Seçimin kaydedildi. Evi işaretli; başka eve dokunarak değiştirebilirsin."
          : "Gece seçimini köydeki evlerden yap."}</div>}
        {me.role === "WITCH" && <div className="witch-actions">
          <span className="field-label">Cadı hakları · her biri oyunda 1 kez</span>
          <div className="game-actions">
            <button className={`button button-small${witchMode === "heal" ? "" : " button-secondary"}`} disabled={me.witchHealUsed} onClick={() => setWitchMode("heal")}>Koru {me.witchHealUsed ? "✓" : ""}</button>
            <button className={`button button-small${witchMode === "poison" ? "" : " button-secondary"}`} disabled={me.witchPoisonUsed} onClick={() => setWitchMode("poison")}>Zehirle {me.witchPoisonUsed ? "✓" : ""}</button>
          </div>
          <p className="note">{witchMode === "heal" ? "Yaşayan bir oyuncuyu seç: vampirler bu gece ona saldırırsa ölmez. Saldırı olmasa da iksir harcanır; ölüler diriltilemez." : "Yaşayan bir oyuncuyu zehirle. Gece sonunda hedef elenir."}</p>
          {(witchMode === "heal" ? room.witchHealTarget : room.witchPoisonTarget) && <button className="button button-secondary button-small" type="button" onClick={() => void act("witch-cancel", witchMode)}>Seçimi geri al</button>}
        </div>}
        {me.role === "VAMPIRE" && <div className="note">Vampir takım arkadaşların köyde işaretli görünür. İşaretler yalnızca vampirlere açıktır.</div>}
        {me.garlic > 0 && <div className="garlic-inventory"><GarlicArtwork shield />Envanterinde {me.garlic} sarımsak var; saldırı hedefi olursan otomatik tüketilir.</div>}
        {room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" onClick={() => void act("end-night")}>Geceyi bitir</button></div>}
      </>;
    }
    if (room.phase === "HUNTER_CHOICE") {
      return <>
        <span className="eyebrow">Elenme sonrası · son hamle</span>
        <h2>{room.isMyHunterChoice ? "Bir kişiyi daha yanında götür." : "Avcı son seçimini yapıyor."}</h2>
        <p>{room.isMyHunterChoice ? "Yaşayan oyunculardan birini seç. Seçim yapıldığında elenme çözülür." : "Oyun, Avcının son hamlesinden sonra devam edecek."}</p>
        {room.isMyHunterChoice && <div className="action-hint">Hedef oyuncunun evine dokun.</div>}
        {room.isMyHunterChoice
          ? <button className="button button-secondary button-small" type="button" onClick={() => void act("hunter-pass")}>Kimseyi götürme</button>
          : room.isHost && <button className="button button-secondary button-small" type="button" onClick={() => void act("hunter-pass")}>Avcıyı beklemeden devam et</button>}
      </>;
    }
    if (room.phase === "DAY_RESULT") {
      const discussion = room.settings.discussionSeconds > 0 && room.deadline !== null && !room.winner && <div className={`discussion-timer${timeLeft === 0 ? " is-over" : ""}`} role="timer">
        {timeLeft > 0 ? <>Tartışma süresi <strong>{Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}</strong></> : "Tartışma süresi doldu. Oylamaya geçebilirsiniz."}
      </div>;
      if (!me.alive) {
        const killed = room.nightResult?.killedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean) ?? [];
        return <>
          <span className="eyebrow">Gece {room.night} sonucu · izleyici</span>
          <h2>{outText}. Kurucu oylamayı başlatacak.</h2>
          <p>{killed.length ? `${killed.join(", ")} gece elendi. ` : "Bu gece kimse elenmedi. "}Gün doğdu; oy kullanamazsın ama masayı izleyebilirsin.</p>
          {hunterLines(room.nightResult?.killedPlayerIds ?? [])}
          {discussion}
          {room.isHost && !room.winner && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" onClick={() => void act("start-vote")}>Gündüz oylamasına geç</button></div>}
        </>;
      }
      const killed = room.nightResult?.killedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean) ?? [];
      const awardNames = room.nightResult?.awardedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean);
      const farmSummary = room.farm.mode === "plant"
        ? `Bu gece ${room.farm.planted} ekin ektin; ilk gece mini oyunu ek bonus vermez.`
        : room.farm.mode === "defend"
          ? `${room.farm.planted} ekinden ${room.farm.protected} tanesini kunduzlardan korudun.`
          : `${room.farm.protected} korunan ekinden ${room.farm.harvested} tanesini topladın.`;
      return <>
        <span className="eyebrow">Gece {room.night} sonucu</span><h2>{killed.length ? `${killed.join(", ")} gece elendi.` : "Bu gece kimse ölmedi."}</h2>
        {discussion}
        {hunterLines(room.nightResult?.killedPlayerIds ?? [])}
        <div className="result-box">{farmSummary}</div>
        {room.nightResult?.saved && <div className="result-box fx-glow">Doktorun koruması saldırıyı engelledi.</div>}
        {room.nightResult?.witchSaved && <div className="result-box fx-glow">Cadının iksiri saldırıyı engelledi.</div>}
        {room.nightResult?.garlicSaved && <div className="result-box fx-glow">Sarımsak koruması saldırıyı engelledi.</div>}
        {!room.nightResult?.attackAgreed && <p>Vampirler ortak bir hedefte anlaşamadı.</p>}
        {awardNames?.length ? <div className="result-box">Hasat birincisi: {awardNames.join(", ")} · {room.settings.reward === "garlic" ? "sonraki gece sarımsak koruması kazandı." : "sonraki oylama için +1 oy ağırlığı kazandı."}</div> : null}
        {room.winner ? <div className="result-box">{winnerName}</div> : room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" onClick={() => void act("start-vote")}>Gündüz oylamasına geç</button></div>}
      </>;
    }
    if (room.phase === "VOTING") {
      const result = room.voteResult;
      const eliminated = result?.eliminatedPlayerId && room.players.find((player) => player.id === result.eliminatedPlayerId);
      const votedFor = room.myVoteTarget && room.players.find((player) => player.id === room.myVoteTarget);
      const noVotes = result && Object.keys(result.counts).length === 0;
      return <>
        <span className="eyebrow">Gündüz · {alivePlayers.length} oyuncu</span><h2>{result ? (eliminated ? `${eliminated.name} köyden sürgün edildi.` : noVotes ? "Oy kullanılmadı; kimse elenmedi." : "En yüksek oy eşit; kimse elenmedi.") : "Kimi köyden sürüyorsun?"}</h2>
        <p>{result ? "Oylar açıklandı. Kurucu yeni geceyi başlatabilir." : !me.alive ? `${outText}, izleyebilirsin. Oy veremezsin.` : room.hasAbstained ? "Çekimser kaldın. Bir eve dokunarak oy verebilirsin." : room.hasVoted && votedFor ? <>Oyunu verdin: <strong>{votedFor.name}</strong>. Başka eve dokunarak değiştirebilirsin.</> : "Köyde yaşayan birine dokunarak oyunu ver ya da çekimser kal."}</p>
        <div className="vote-progress" role="status">{Math.min(room.voteCount, alivePlayers.length)}/{alivePlayers.length} oy verildi</div>
        {!result && me.alive && !room.hasAbstained && <button className="button button-secondary button-small" type="button" onClick={() => void act("abstain")}>Çekimser kal</button>}
        {result?.eliminatedPlayerId && hunterLines([result.eliminatedPlayerId])}
        {me.role === "MAYOR" && <div className="action-hint">Muhtar olarak oyun iki oy ağırlığında; rozetin yalnızca kendi ekranında görünür.</div>}
        {result && <><div className="vote-results-label">Oy dağılımı</div><div className="vote-list">{Object.entries(result.counts).map(([id, count]) => <span className="vote-pill" key={id}>{room.players.find((player) => player.id === id)?.name}: {count}</span>)}{Boolean(result.abstained) && <span className="vote-pill">Çekimser: {result.abstained}</span>}</div><p className="note">Gösterilen oy sayıları varsa Muhtarın çift oyunu ve ek oy ödülünü içerir.</p></>}
        {result && room.winner && <div className="result-box">{winnerName}</div>}
        {result && room.isHost && !room.winner && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" onClick={() => void act("next-night")}>Gece {room.night + 1}&apos;e geç</button></div>}
        {!result && room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" onClick={() => void act("finish-vote")}>Oylamayı bitir</button></div>}
      </>;
    }
    return <>
      <span className="eyebrow">Oyun bitti</span><h2>{winnerName}</h2>
      <div className="game-over-art fx-pop"><PixelImg name={room.winner === "VAMPIRES" ? "kartVampir" : room.winner === "JESTER" ? "kartSoytari" : "kartKoylu"} scale={1} alt="Kazanan tarafın rol kartı" /></div>
      <p>Roller açığa çıktı. Aynı odada yeni bir oyun başlatabilirsiniz.</p>
      {reward && <RewardLine reward={reward} />}
      <GameSummary room={room} />
      {room.isHost
        ? <div className="game-over-actions">
            <button className="button" disabled={playAgainBusy} onClick={() => void act("play-again")}>
              {playAgainBusy ? "Yeni oyun hazırlanıyor…" : "Yeni oyun (aynı oda)"}
            </button>
            <button className="button button-secondary" onClick={() => void leaveRoom()}>Odadan ayrıl</button>
          </div>
        : <div className="action-hint">Kurucu yeni oyunu başlatabilir.</div>}
    </>;
  }

  return (
    <main
      className={`app-shell room-shell phase-${room.phase.toLowerCase().replace("_", "-")}${miniGameSceneActive ? " night-minigame-active" : ""} season-${season.season}`}
      data-rail-cols={railCols}
      data-village={villageMode ? "on" : undefined}
      style={{ "--rail-cols": railCols, "--rail-rows": Math.ceil(room.players.length / railCols) } as React.CSSProperties}
    >
      <DayNightScene
        scene={scene}
        sound={false}
        background
        className="room-scene"
        onSceneReady={(readyScene) => {
          if (readyScene === "field") setFieldSceneReadyAt(Date.now());
        }}
      >
        <WeatherLayer weather={season.weather} />
        {!villageMode && (scene !== "field" || !me.alive) && <VillageCharacters players={room.players} resting={restingVillage} />}
        {miniGameActive && me.alive && <FieldGame
          key={`${room.night}-${room.farm.mode}`}
          players={room.players}
          mode={room.farm.mode}
          active={miniGameActive}
          elapsedMs={miniGameElapsedMs}
          night={room.night}
          cropCount={room.farm.cropCount}
          beaverCount={room.farm.beaverCount}
          score={me.score ?? 0}
          seed={room.farm.seed}
          hostSound={room.isHost}
          onScore={sendScore}
        />}
      </DayNightScene>
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span><strong>Vampir Köylü</strong></div>
        <div className="topbar-room-actions">
          <span className="room-code-chip" aria-label={`Oda kodu ${room.code}`}><small>Oda</small><span className="room-code">{room.code}</span></span>
          {me.role && room.phase !== "LOBBY" && room.phase !== "ROLE_REVEAL" && room.phase !== "GAME_OVER" && <button className="button button-secondary button-small role-peek-toggle" type="button" onClick={() => { setMenuOpen(false); setRolePeekOpen(true); }}>Rolüm</button>}
          <button
            className="button button-secondary button-small menu-toggle"
            type="button"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-controls="room-menu"
            onClick={() => { setMenuOpen((open) => !open); setConfirmClose(false); }}
          >
            {menuOpen ? "Kapat" : "Menü"}
          </button>
        </div>
        {menuOpen && <div className="room-menu-backdrop" role="presentation" onClick={() => { setMenuOpen(false); setConfirmClose(false); setConfirmLeave(false); }} />}
        <div id="room-menu" className={`room-menu panel${menuOpen ? " open" : ""}`} hidden={!menuOpen} onKeyDown={(event) => { if (event.key === "Escape") setMenuOpen(false); }}>
          <span className="room-menu-label">Davet</span>
          <button className="button button-secondary button-small topbar-invite" type="button" onClick={() => void share()}>
            {copied ? "Bağlantı kopyalandı" : "Davet bağlantısını kopyala"}
          </button>
          <span className="room-menu-label">Ses</span>
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <NarratorControl room={room} />
          <span className="room-menu-label">Yardım</span>
          <button className="button button-secondary button-small" type="button" onClick={() => { setHowToOpen(true); setMenuOpen(false); }}>Nasıl oynanır?</button>
          {room.isHost && room.players.length > 1 && <>
            <span className="room-menu-label">Oyuncuları yönet</span>
            <ul className="room-menu-players">{room.players.filter((player) => player.id !== me.id && player.exit !== "left").map((player) => <li key={player.id}>
              <span>{player.name}</span>
              <button className="button button-secondary button-small" type="button" aria-label={`${player.name} kurucu olsun`} onClick={() => void act("transfer-host", player.id)}>Kurucu yap</button>
              {confirmKick === player.id
                ? <button className="button button-small button-danger" type="button" aria-label={`${player.name} çıkarılsın, eminim`} onClick={() => { setConfirmKick(null); void act("kick", player.id); }}>Emin misin?</button>
                : <button className="button button-secondary button-small" type="button" aria-label={`${player.name} çıkarılsın`} onClick={() => setConfirmKick(player.id)}>Çıkar</button>}
            </li>)}</ul>
          </>}
          <span className="room-menu-label">Oda</span>
          {confirmLeave
            ? <button className="button button-small button-danger" type="button" onClick={() => void leaveRoom()}>Evet, oyundan çık</button>
            : <button className="button button-secondary button-small" type="button" onClick={() => {
                if (me.alive && room.phase !== "LOBBY" && room.phase !== "GAME_OVER") setConfirmLeave(true);
                else void leaveRoom();
              }}>Odadan ayrıl</button>}
          {room.isHost && (confirmClose
            ? <button className="button button-small button-danger" type="button" onClick={() => void closeRoom()}>Evet, odayı herkes için kapat</button>
            : <button className="button button-secondary button-small" type="button" onClick={() => setConfirmClose(true)}>Odayı kapat…</button>)}
        </div>
      </header>
      {room.hostAway && !room.isHost && <div className="rotate-hint host-away" role="status">
        <span>Kurucunun bağlantısı koptu. Oyunu sen yönetebilirsin.</span>
        <button type="button" onClick={() => void act("claim-host")}>Yönetimi devral</button>
      </div>}
      {room.phase !== "LOBBY" && !rotateHintClosed && <div className="rotate-hint" role="status">
        <span>Oyun yatayda daha rahat: telefonu yan çevir.</span>
        <button type="button" aria-label="İpucunu kapat" onClick={() => setRotateHintClosed(true)}>Tamam</button>
      </div>}
      <div className="main-wrap">
        <div className={`room-layout${room.phase === "LOBBY" ? " room-layout-lobby" : ""}`}>
          <div className="room-content panel">
            <div className="status-row"><span className="status-name">Şu an</span><span className="status-value">{title}</span></div>
            <section className="phase-card">
              <div className="panel-heading"><span className="tag">{room.phase === "GAME_OVER" && me.role ? ROLE_NAMES[me.role] : "Oyuncu"}</span>{room.isHost && <span className="mini-label">Kurucu</span>}</div>
              {phaseContent()}
              {error && errorPhase === room.phase && <div className="toast" role="alert">{error}</div>}
              {retryAction && errorPhase === room.phase && <button className="button button-secondary button-small retry-action" type="button" onClick={() => { void act(retryAction.action, retryAction.value); }}>Tekrar dene</button>}
            </section>
          </div>
          <aside className="players-panel panel">
            <div className="players-panel-title"><span>Köy sakinleri <small className="season-label">{season.label}</small></span><span>{alivePlayers.length}/{room.players.length}</span></div>
            {room.phase === "NIGHT" && me.role === "SEER" && room.seerLooksRemaining !== undefined && <div className="seer-quota-panel seer-rail-status" role="status">
              <strong>{room.seerLookedTonight
                ? `Bu gece baktın. Kalan hak: ${room.seerLooksRemaining}/${room.seerLookQuota}`
                : room.seerLooksRemaining > 0
                  ? `Bakma hakkın: ${room.seerLooksRemaining}/${room.seerLookQuota}`
                  : "Bakma hakkın kalmadı."}</strong>
              {!room.seerLookedTonight && <button className="button button-secondary button-small" type="button" onClick={() => void act("seer-skip")}>Bu gece bakma</button>}
              {room.seerResult !== null && room.seerResult !== undefined && <span className="seer-result-text">İncelediğin kişi {room.seerResult ? "VAMPİR." : "vampir değil."}</span>}
            </div>}
            <div ref={villageListRef} className={`players-list${villageMode ? ` village-list${villageNight ? " village-night" : ""}` : ""}`}>
              {villageMode && <span className="village-ground" aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(groundArt(season.season, villageNight))} alt="" draggable={false} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset("fener")} alt="" className="village-lantern village-lantern-left" draggable={false} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset("fener")} alt="" className="village-lantern village-lantern-right" draggable={false} />
              </span>}
              {villageMode && <WeatherLayer weather={season.weather} />}
              {room.players.map((player, playerIndex) => {
                const count = room.vampireTargetCounts[player.id] ?? 0;
                const isVampireTeammate = me.role === "VAMPIRE" && player.role === "VAMPIRE" && player.id !== me.id;
                const confirmedSelected = room.phase === "NIGHT" && me.role === "WITCH"
                  ? player.id === (witchMode === "heal" ? room.witchHealTarget : room.witchPoisonTarget)
                  : room.phase === "NIGHT" ? player.id === currentTarget
                    : room.phase === "VOTING" && player.id === room.myVoteTarget;
                const selected = pendingChoice !== null && (room.phase === "NIGHT" || room.phase === "VOTING" || room.phase === "HUNTER_CHOICE")
                  ? player.id === pendingChoice
                  : confirmedSelected;
                const actionable = canTarget(player) &&
                  (room.phase === "NIGHT" || (room.phase === "VOTING" && !room.voteResult && me.alive) || room.phase === "HUNTER_CHOICE");
                const detail = room.phase === "LOBBY"
                  ? player.avatarLocked ? "Karakter kilitli" : player.id === me.id ? "Sen · seçim bekliyor" : "Karakter bekliyor"
                  : player.exit === "exiled" ? "Sürgün edildi"
                  : player.exit === "left" ? "Masadan ayrıldı"
                  : !player.alive ? "Öldü"
                    : player.id === me.id ? "Sen"
                    : isVampireTeammate ? "Vampir takımı"
                      : "Köy sakini";
                let mark = isVampireTeammate ? "🦇" : "";
                if (room.phase === "VOTING" && selected) mark = "Oyun";
                if (room.phase === "HUNTER_CHOICE" && selected) mark = "✦";
                const actionArt = room.phase === "NIGHT" && me.role === "VAMPIRE" && count > 0
                  ? "avatarOldur"
                  : room.phase === "NIGHT" && selected
                    ? me.role === "DOCTOR" ? "avatarKoru"
                      : me.role === "SEER" ? "avatarGozcu"
                        : me.role === "WITCH" ? "avatarCadi" : undefined
                    : undefined;
                const publicDeath = room.phase === "DAY_RESULT" && room.nightResult?.killedPlayerIds.includes(player.id) === true;
                return <PlayerCard
                  key={player.id}
                  player={player}
                  selected={selected}
                  mark={mark}
                  detail={detail}
                  publicDeath={publicDeath}
                  actionArt={actionArt}
                  garlic={player.id === me.id && player.garlic > 0}
                  mayor={room.phase === "VOTING" && player.id === room.myVoteTarget && me.role === "MAYOR"}
                  voteTarget={room.phase === "VOTING" && actionable}
                  voteSelected={room.phase === "VOTING" && selected}
                  village={villageMode ? {
                    slot: villageSlots[playerIndex],
                    gathering: villageGathering && player.alive,
                    inside: villageNight,
                    snow: season.season === "kis",
                    crows: room.phase === "VOTING" ? room.voteTally?.[player.id] ?? 0 : 0,
                    bloodTrail: (room.phase === "DAY_RESULT" || room.phase === "VOTING") && room.nightResult?.killedPlayerIds.includes(player.id) === true,
                  } : undefined}
                  onClick={actionable
                  ? () => choosePlayer(player.id)
                  : undefined}
                />;
              })}
            </div>
            {room.phase === "LOBBY" && <div className="invite-row">
              <span className="mini-label">Davet bağlantısı · QR</span>
              <span className="invite-link">{inviteUrl}</span>
              {inviteUrl && <QRCodeSVG value={inviteUrl} size={88} bgColor="#f3e9d2" fgColor="#141026" level="M" />}
            </div>}
          </aside>
        </div>
        <p className="footer-note">Oda kodu {room.code} · Seçimler gizli · {room.phase === "NIGHT" ? `Gece sonu yaklaşık ${timeLeft} sn` : "Fiziksel masada konuşun; ekranlar yalnızca oyun durumunu gösterir."}</p>
      </div>
      {exiledPlayer && <ExileScene
        key={exiledPlayer.id}
        exiled={exiledPlayer}
        villagers={alivePlayers}
        houseVariant={villageSlots[room.players.indexOf(exiledPlayer)].variant}
        season={season}
        sound={room.isHost}
        onDone={() => setExileId(null)}
      />}
      {howToOpen && <HowToPlay onClose={() => setHowToOpen(false)} />}
      {rolePeekOpen && <RolePeek room={room} onClose={() => setRolePeekOpen(false)} />}
      {mockAdOpen && <div className="modal-backdrop" role="presentation">
        <section className="mock-ad-modal panel" role="dialog" aria-modal="true" aria-labelledby="mock-ad-title">
          <span className="eyebrow">Ödüllü reklam · simülasyon</span>
          <h2 id="mock-ad-title">Ekstra rollerin kilidini aç</h2>
          <p>Bu test akışında gerçek reklam gösterilmez. Kurucunun onayıyla ekstra roller yalnızca bu oda/oyun için açılır; oyunculardan ayrıca işlem istenmez.</p>
          <div className="mock-ad-card"><span className="role-card-pixel-mark">✦</span><strong>Reklam ödülü</strong><small>Tek oyunluk rol erişimi</small></div>
          <div className="game-actions">
            <button className="button button-small" onClick={() => {
              void act("unlock-extras").then((success) => { if (success) setMockAdOpen(false); });
            }}>Simüle edilen reklamı tamamla</button>
            <button className="button button-secondary button-small" onClick={() => setMockAdOpen(false)}>Vazgeç</button>
          </div>
        </section>
      </div>}
    </main>
  );
}

export default function HomePage() {
  const [session, setSession] = useState<SavedSession | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [muted, setMuted] = useState(false);
  const audioUnlocked = useRef(false);

  useEffect(() => {
    setMuted(sfx.isMuted());
  }, []);

  const unlockSound = useCallback(() => {
    if (audioUnlocked.current) return;
    audioUnlocked.current = true;
    sfx.unlock();
    setMuted(sfx.isMuted());
  }, []);

  useEffect(() => {
    const onPointerDown = () => unlockSound();
    const onKeyDown = () => unlockSound();
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("button")) sfx.play("click");
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick, true);
    };
  }, [unlockSound]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const value = JSON.parse(saved) as SavedSession;
        if (params.get("room") && params.get("room") !== value.code) {
          localStorage.removeItem(STORAGE_KEY);
          setLoading(false);
          return;
        }
        setSession(value);
        httpGameService.readRoom(value.code, value.token)
          .then((data) => { setRoom(data); })
          .catch((cause) => {
            localStorage.removeItem(STORAGE_KEY);
            setSessionError(cause instanceof Error ? cause.message : "Oturum bulunamadı.");
            setSession(null);
          })
          .finally(() => setLoading(false));
      } catch {
        localStorage.removeItem(STORAGE_KEY);
        setLoading(false);
      }
    } else {
      setLoading(false);
    }
  }, []);

  const enter = (newSession: SavedSession, newRoom: RoomView) => {
    setSessionError("");
    setSession(newSession);
    setRoom(newRoom);
  };
  const leave = useCallback((reason = "") => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setRoom(null);
    setSessionError(reason);
  }, []);

  const toggleMute = () => {
    const next = !sfx.isMuted();
    sfx.setMuted(next);
    setMuted(next);
  };

  if (loading) return <div className="loading">Köy meydanı açılıyor…</div>;
  if (session && room) {
    return <RoomScreen
      session={session}
      room={room}
      setRoom={setRoom}
      leave={leave}
      muted={muted}
      onToggleMute={toggleMute}
    />;
  }
  return <><Home onEnter={enter} muted={muted} onToggleMute={toggleMute} />{sessionError && <div style={{ position: "fixed", bottom: 12, left: 12 }} className="toast">{sessionError}</div>}</>;
}
