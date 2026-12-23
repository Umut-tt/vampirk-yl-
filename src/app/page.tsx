"use client";

import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ExtraRole, PlayerView, Reward, RoomView } from "@/lib/game";
import type { AvatarConfig } from "@/lib/player-avatars";
import { DEFAULT_AVATAR_CONFIG, PLAYER_AVATARS } from "@/lib/player-avatars";
import { fieldGameMs } from "@/lib/night-games";
import { validatePlayerName } from "@/lib/player-name";
import { DEFAULT_VILLAGE_NAME } from "@/lib/game-constants";
import { GameServiceError, httpGameService, isConnectionError } from "@/lib/game-service";
import { QRCodeSVG } from "qrcode.react";
import { AvatarPicker, AvatarPreview, GarlicArtwork, PlayerAvatar, ROLE_BRIEFS, ROLE_NAMES } from "@/components/player-art";
import { subscribeToRoom } from "@/lib/supabase-browser";
import { NarratorAudioManager } from "@/lib/narrator-audio";
import type { NarratorCue } from "@/lib/narrator-assets";
import { DayNightScene, type Scene } from "@/components/DayNightScene";
import { ExileScene } from "@/components/ExileScene";
import { FlipCard } from "@/components/FlipCard";
import { GameSummary, RewardLine } from "@/components/GameSummary";
import { InstallApp } from "@/components/InstallApp";
import { NightField } from "@/components/NightField";
import { FarmRanking, ResultCards, RoleGallery, VoteBars } from "@/components/ResultCards";
import { HouseEditor, HouseLayers, HouseOrnaments } from "@/components/HouseDecor";
import { HowToPlay } from "@/components/HowToPlay";
import { ProgressPanel } from "@/components/ProgressPanel";
import { RolePeek } from "@/components/RolePeek";
import { WeatherLayer } from "@/components/WeatherLayer";
import { sfx } from "@/lib/sfx";
import type { HouseConfig } from "@/lib/house-cosmetics";
import { readHousePreference, readProgress, recordGame, saveHousePreference, type GameReward } from "@/lib/progress";
import { groundArt, seasonFor } from "@/lib/season";
import { useWakeLock } from "@/lib/use-wake-lock";
import { asset, cardFor } from "@/lib/game-assets";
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

/** Gece başlayınca rolüne göre seçim yapmak için kısa bir süre, sonra tarla oyunu; oyun bitince sonuç birkaç saniye kalır. */
/** Yerimizin artık olmadığını söyleyen cevaplar. Başka her hatada (ör. internet kesik) oturum saklanır. */
const SESSION_GONE = /^(Oda bulunamadı|Oyuncu oturumu bulunamadı)/;

/** Telefonda sistemin paylaşım menüsü açılır; bilgisayarda bağlantı kopyalanır. */
function canShare() {
  return typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
}

const FIELD_DELAY_MS = 5_500;
const FIELD_RESULT_MS = 2_500;
const CHOICE_ACTIONS = new Set(["night-action", "witch-heal", "witch-poison", "vote", "hunter-shot"]);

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
  const [tab, setTab] = useState<"create" | "join">("create");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const nameValidation = validatePlayerName(name);

  useEffect(() => {
    const inviteCode = new URLSearchParams(window.location.search).get("room");
    if (inviteCode) {
      setCode(inviteCode.replace(/\D/g, "").slice(0, 4));
      setTab("join");
    }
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
          vampireCount: 1,
          doctorCount: 1,
          reward: "garlic",
          extraRoles: [],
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
    <main className="home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="home-art" src={asset("koyAksam")} alt="" draggable={false} />
      <WeatherLayer weather={seasonFor(new Date()).weather} />
      <div className="home-inner">
        <div className="home-hero">
          <h1>Vampir Köylü</h1>
          <p>Aynı masada, herkes kendi telefonunda. Gece vampirler avlanır, gündüz köy karar verir.</p>
          <div className="home-links">
            <button className="button button-secondary button-small" type="button" onClick={() => setHowToOpen(true)}>Nasıl oynanır?</button>
            <SoundToggle muted={muted} onToggle={onToggleMute} />
            <InstallApp />
          </div>
        </div>
        <div className="home-forms">
          <div className="tabs" role="tablist" aria-label="Köye gir">
            <button type="button" role="tab" aria-selected={tab === "create"} onClick={() => { setTab("create"); setError(""); }}>Köy kur</button>
            <button type="button" role="tab" aria-selected={tab === "join"} onClick={() => { setTab("join"); setError(""); }}>Köye katıl</button>
          </div>
          <form className="home-form panel" onSubmit={(event) => submit(event, tab)}>
            <div className="field"><label htmlFor="player-name">Adın</label><input id="player-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required autoComplete="nickname" placeholder="Masadaki adın" />{name && nameValidation.error && <span className="form-error">{nameValidation.error}</span>}</div>
            {tab === "create"
              ? <div className="field"><label htmlFor="village-name">Köyün adı</label><input id="village-name" className="input" value={villageName} onChange={(event) => setVillageName(event.target.value)} maxLength={32} placeholder={DEFAULT_VILLAGE_NAME} /></div>
              : <div className="field"><label htmlFor="room-code">Oda kodu</label><input id="room-code" className="input code-input" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" required placeholder="0000" /></div>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button" type="submit" disabled={busy}>{busy ? "Bağlanıyor…" : tab === "create" ? "Köyü kur" : "Köye katıl"}</button>
            <p className="note">{tab === "create" ? "Rolleri ve süreleri sonraki ekranda seçersin. En az 4 kişi gerekir." : "Kod, köyü kuran kişinin ekranında yazar. Karekodu da okutabilirsin."}</p>
          </form>
          <ProgressPanel />
        </div>
      </div>
      {howToOpen && <HowToPlay onClose={() => setHowToOpen(false)} />}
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
  const [lobbyTab, setLobbyTab] = useState<"character" | "house" | "room">("character");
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
  const [connectionLost, setConnectionLost] = useState(false);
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
      setLobbyTab("character");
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
      setConnectionLost(false);
      if (mutationGen.current === startedGen) setRoom(next);
    } catch (cause) {
      if (isConnectionError(cause)) {
        setConnectionLost(true);
        return;
      }
      if (cause instanceof GameServiceError && SESSION_GONE.test(cause.message)) {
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
    const interval = window.setInterval(() => { void refresh(); }, realtimeConnected && !connectionLost ? 12000 : 1100);
    return () => window.clearInterval(interval);
  }, [refresh, realtimeConnected, connectionLost]);

  // Telefon kilitten ya da başka uygulamadan dönünce ve internet gelince beklemeden yenilenir.
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      void refresh();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
    };
  }, [refresh]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500);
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
      if (conflict || isPlayAgain || isConnectionError(cause)) setRetryAction({ action, value });
      return false;
    } finally {
      if (isPlayAgain) setPlayAgainBusy(false);
    }
  }

  // Hasat puanı her dokunuşta değil, en fazla yarım saniyede bir gönderilir; böylece aynı anda yapılan
  // gece seçimiyle sunucuda çakışma olmaz ve eski bir cevap seçimi silmez.
  const latestScore = useRef({ count: 0, points: 0 });
  const scoreTimer = useRef<number | null>(null);
  const actRef = useRef<typeof act | null>(null);
  function sendScore(count: number, points: number) {
    latestScore.current = { count, points };
    if (scoreTimer.current !== null) return;
    scoreTimer.current = window.setTimeout(() => {
      scoreTimer.current = null;
      void actRef.current?.("score", `${latestScore.current.count}/${latestScore.current.points}`);
    }, 450);
  }
  useEffect(() => {
    latestScore.current = { count: 0, points: 0 };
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
    if (canShare()) {
      try {
        await navigator.share({ title: "Vampir Köylü", text: `Köye davetlisin. Oda kodu: ${room.code}`, url: inviteUrl });
        return;
      } catch (cause) {
        // Paylaşım penceresini kapatmak hata değildir; paylaşım açılamadıysa bağlantı kopyalanır.
        if (cause instanceof DOMException && cause.name === "AbortError") return;
      }
    }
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
  // Tarla oyunu sunucudaki gece saatine bağlıdır: herkes aynı anda başlar, sayfa yenilense de yerinden sürer.
  const fieldMs = fieldGameMs(room.settings.nightSeconds);
  const fieldStartsAt = (room.deadline ?? 0) - clockOffset - room.settings.nightSeconds * 1000 + FIELD_DELAY_MS;
  const fieldWindow = room.phase === "NIGHT" && now >= fieldStartsAt && now < fieldStartsAt + fieldMs + FIELD_RESULT_MS;
  const fieldActive = fieldWindow && me.alive;
  const fieldDone = room.phase === "NIGHT" && now >= fieldStartsAt + fieldMs;
  // Köy görünümü: tarla oyunu dışında köy sakinleri listesi, her oyuncunun evi olarak çizilir.
  const villageMode = !fieldActive;
  const villageNight = room.phase === "NIGHT";
  const villageGathering = room.phase === "VOTING";
  const villageSlots = villageLayout(room.players.length);
  // Köy alanının ölçüsü CSS değişkeni olarak yazılır: evler ve yürüyüş bu birimlerle konumlanır.
  const showVillage = room.phase !== "ROLE_REVEAL" && room.phase !== "GAME_OVER";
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
  }, [villageMode, showVillage]);
  const currentTarget = room.myActionTarget;
  const title = room.phase === "LOBBY" ? "Köy meydanı"
    : room.phase === "ROLE_REVEAL" ? "Gizli rol kartı"
    : room.phase === "NIGHT" ? "Gece nöbeti"
      : room.phase === "DAY_RESULT" ? "Gün doğdu"
        : room.phase === "VOTING" ? "Meydan oylaması"
          : room.phase === "HUNTER_CHOICE" ? "Avcının son sözü" : "Oyun sona erdi";
  const scene: Scene = room.phase === "NIGHT" ? fieldWindow ? "field" : "evening"
    : room.phase === "ROLE_REVEAL" || room.phase === "HUNTER_CHOICE" ||
      (room.phase === "GAME_OVER" && room.winner === "VAMPIRES")
      ? "evening" : "morning";

  const railCols = room.players.length <= 4 ? 1 : room.players.length <= 10 ? 2 : 3;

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

  const lobbyNeeded = Math.max(4, room.settings.vampireCount + room.settings.doctorCount + room.settings.extraRoles.length + 1, room.settings.vampireCount * 2 + 1);
  const allCharactersLocked = room.players.every((player) => player.avatarLocked);
  const nameOf = (id: string) => room.players.find((player) => player.id === id)?.name ?? "?";
  const outText = me.exit === "exiled" ? "Sürgün edildin" : me.exit === "left" ? "Oyundan çıktın" : "Öldün";

  /** Fazın kaydırılabilir içeriği. Düğmeler ayrı bir şeritte, hep görünür yerde durur (phaseActions). */
  function phaseContent() {
    if (room.phase === "LOBBY") {
      return <>
        <div className="lobby-head">
          <h2>Herkes masada mı?</h2>
          <div className="vote-list">
            <span className="vote-pill">{room.settings.vampireCount} vampir</span>
            <span className="vote-pill">{room.settings.doctorCount} doktor</span>
            {room.settings.extraRoles.map((role) => <span className="vote-pill" key={role}>{ROLE_NAMES[role]}</span>)}
            <span className="vote-pill">{room.settings.reward === "garlic" ? "Sarımsak ödülü" : "Ek oy ödülü"}</span>
            <span className="vote-pill">Gece {room.settings.nightSeconds} sn</span>
            {room.settings.discussionSeconds > 0 && <span className="vote-pill">Tartışma {room.settings.discussionSeconds / 60} dk</span>}
          </div>
        </div>
        <div className="tabs lobby-tabs" role="tablist" aria-label="Lobi">
          <button type="button" role="tab" aria-selected={lobbyTab === "character"} onClick={() => setLobbyTab("character")}>Karakterim</button>
          <button type="button" role="tab" aria-selected={lobbyTab === "house"} onClick={() => setLobbyTab("house")}>Evim</button>
          {room.isHost && <button type="button" role="tab" aria-selected={lobbyTab === "room"} onClick={() => setLobbyTab("room")}>Oda ayarları</button>}
        </div>
        {lobbyTab === "character" && <section className="lobby-character-panel" role="tabpanel">
          <div className="lobby-character-chosen">
            <AvatarPreview avatar={me.cosmetics.avatar} name={me.name} />
            {me.avatarLocked
              ? <button className="button button-secondary button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("unlock-avatar"); }}>Kilidi aç · değiştir</button>
              : <button className="button button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("lock-avatar"); }}>Seçimimi kilitle</button>}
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
        </section>}
        {lobbyTab === "house" && <HouseEditor house={me.cosmetics.house} progress={progress} onChange={(house) => { void updateHouse(house); }} />}
        {lobbyTab === "room" && room.isHost && <section className="room-config-panel" role="tabpanel">
          <div className="room-config">
            <label>Vampir<select className="select" value={room.settings.vampireCount} onChange={(event) => configure({ vampireCount: Number(event.target.value) })}>{[1, 2, 3, 4].map((count) => <option key={count}>{count}</option>)}</select></label>
            <label>Doktor<select className="select" value={room.settings.doctorCount} onChange={(event) => configure({ doctorCount: Number(event.target.value) })}>{[0, 1, 2].map((count) => <option key={count}>{count}</option>)}</select></label>
            <label>Gece süresi<select className="select" value={room.settings.nightSeconds} onChange={(event) => configure({ nightSeconds: Number(event.target.value) })}>{[30, 45, 60].map((seconds) => <option key={seconds} value={seconds}>{seconds} saniye</option>)}</select></label>
            <label>Tartışma süresi<select className="select" value={room.settings.discussionSeconds} onChange={(event) => configure({ discussionSeconds: Number(event.target.value) })}><option value={0}>Süresiz</option>{[120, 180, 300].map((seconds) => <option key={seconds} value={seconds}>{seconds / 60} dakika</option>)}</select></label>
            <label>Roller açılsın<select className="select" value={room.settings.revealRoles} onChange={(event) => configure({ revealRoles: event.target.value as RoomView["settings"]["revealRoles"] })}><option value="exile">Sürgün edilince</option><option value="all">Her ölümde</option><option value="none">Oyun sonunda</option></select></label>
            <label>Hasat ödülü<select className="select" value={room.settings.reward} onChange={(event) => configure({ reward: event.target.value as Reward })}><option value="garlic">Sarımsak</option><option value="vote_weight">Ek oy</option></select></label>
          </div>
          <span className="field-label">Ekstra roller · her biri bir oyuncuya verilir</span>
          <div className="extra-role-grid">
            {EXTRA_ROLES.map((role) => <label className={`extra-role-option${room.settings.extraRoles.includes(role.id) ? " selected" : ""}`} key={role.id}>
              <input
                type="checkbox"
                checked={room.settings.extraRoles.includes(role.id)}
                onChange={(event) => {
                  const selected = new Set(room.settings.extraRoles);
                  if (event.target.checked) selected.add(role.id);
                  else selected.delete(role.id);
                  void act("configure-extras", EXTRA_ROLES.map((item) => item.id).filter((item) => selected.has(item)).join(","));
                }}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset(cardFor(role.id))} alt="" draggable={false} />
              <span><strong>{role.name}</strong><small>{role.summary}</small></span>
            </label>)}
          </div>
        </section>}
        {TEST_BOTS_ENABLED && room.isHost && <div className="test-bots-panel">
          <div><strong>Test botları</strong><span>{bots.length ? `${bots.length} bot masada.` : "Tek cihazla denemek için odayı botlarla doldur."}</span></div>
          <div className="game-actions">
            <button className="button button-secondary button-small" type="button" disabled={botsBusy} onClick={() => void fillWithBots(Math.max(lobbyNeeded, 4))}>Botlarla {Math.max(lobbyNeeded, 4)} kişiye tamamla</button>
            <button className="button button-secondary button-small" type="button" disabled={botsBusy} onClick={() => void fillWithBots(room.players.length + 1)}>+1 bot</button>
          </div>
        </div>}
      </>;
    }
    if (room.phase === "ROLE_REVEAL") {
      return <>
        <h2>Rolünü sessizce öğren</h2>
        <span className="mini-label">{room.roleRevealReadyCount}/{room.players.length} hazır</span>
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
              : <span className="role-brief-hint">{roleViewed ? "Rolünü gördün. İstersen kartı yeniden basılı tut." : "Telefonunu gizle ve kartı basılı tut. Bıraktığında kart kapanır."}</span>}
          </div>
        </div>
      </>;
    }
    const hunterLines = (ids: string[]) => room.hunterShots.filter((shot) => ids.includes(shot.hunterId)).map((shot) => (
      <div className="result-box" key={shot.hunterId}>Avcı {nameOf(shot.hunterId)}, {nameOf(shot.targetId)} oyuncusunu yanında götürdü.</div>
    ));
    if (room.phase === "NIGHT") {
      if (!me.alive) {
        return <>
          <span className="eyebrow">Gece {room.night} · izleyici</span>
          <h2>{outText}. Gece sürüyor.</h2>
          <p>Köy uyurken izleyebilirsin. Gördüklerini masada belli etme.</p>
        </>;
      }
      const fieldName = room.farm.mode === "plant" ? "Hasat ekimi"
        : room.farm.mode === "defend" ? "Kunduz nöbeti" : "Hasat zamanı";
      return <>
        <span className="eyebrow">Gece {room.night}</span>
        <h2>{fieldDone ? "Köy uykuda" : fieldName}</h2>
        {hasNightAction
          ? <div className="action-hint">{currentTarget
            ? "Seçimin kaydedildi. Başka eve dokunarak değiştirebilirsin."
            : "Gece seçimini köydeki evlerden yap."}</div>
          : <div className="action-hint">{fieldDone ? "Gün doğana kadar sessiz kal." : "Tarla oyunu birazdan başlıyor."}</div>}
        {me.role === "WITCH" && <p className="note">Koru: seçtiğin kişi bu gece saldırıya uğrarsa ölmez. Zehirle: seçtiğin kişi gece sonunda elenir. Her iksir oyunda bir kez.</p>}
        {me.role === "VAMPIRE" && <p className="note">Takım arkadaşların köyde işaretli. Aynı kişiyi seçerseniz saldırı gerçekleşir.</p>}
        {me.garlic > 0 && <div className="garlic-inventory"><GarlicArtwork shield />Sarımsağın var; bu gece saldırıya uğrarsan seni korur.</div>}
      </>;
    }
    if (room.phase === "HUNTER_CHOICE") {
      return <>
        <span className="eyebrow">Avcının son hamlesi</span>
        <h2>{room.isMyHunterChoice ? "Bir kişiyi daha yanında götür." : "Avcı son seçimini yapıyor."}</h2>
        <p>{room.isMyHunterChoice ? "Köyde yaşayan birinin evine dokun." : "Oyun, avcının seçiminden sonra sürecek."}</p>
      </>;
    }
    if (room.phase === "DAY_RESULT") {
      const killedIds = room.nightResult?.killedPlayerIds ?? [];
      const killed = killedIds.map(nameOf);
      const farmSummary = room.farm.mode === "plant"
        ? `${room.farm.planted} ekinin var. Bu gece ödül yok; yarın gece kunduzlar gelecek.`
        : room.farm.mode === "defend"
          ? `${room.farm.planted} ekinden ${room.farm.protected} tanesi sağlam kaldı.`
          : `${room.farm.protected} ekinden ${room.farm.harvested} tanesini topladın.`;
      const saved = room.nightResult?.saved ? ["avatarKoru", "Doktorun koruması saldırıyı engelledi."]
        : room.nightResult?.witchSaved ? ["avatarCadi", "Cadının iksiri saldırıyı engelledi."]
          : room.nightResult?.garlicSaved ? ["avatarSarimsakKorumasi", "Sarımsak saldırıyı engelledi."]
            : !room.nightResult?.attackAgreed ? ["fener", "Vampirler ortak bir hedefte anlaşamadı."] : null;
      return <>
        <span className="eyebrow">Gece {room.night} sonucu{me.alive ? "" : " · izleyici"}</span>
        <h2>{!me.alive ? `${outText}. Kurucu oylamayı başlatacak.` : killed.length ? `${killed.join(", ")} gece elendi.` : "Bu gece kimse ölmedi."}</h2>
        {!me.alive && <p>{killed.length ? `${killed.join(", ")} gece elendi.` : "Bu gece kimse ölmedi."} Oy kullanamazsın ama masayı izleyebilirsin.</p>}
        {room.settings.discussionSeconds > 0 && room.deadline !== null && !room.winner && <div className={`discussion-timer${timeLeft === 0 ? " is-over" : ""}`} role="timer">
          {timeLeft > 0 ? <>Tartışma süresi <strong>{Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}</strong></> : "Tartışma süresi doldu. Oylamaya geçebilirsiniz."}
        </div>}
        <ResultCards room={room} ids={killedIds} />
        {saved && <div className="result-box result-saved">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(saved[0])} alt="" draggable={false} />{saved[1]}
        </div>}
        {hunterLines(killedIds)}
        <FarmRanking room={room} summary={me.alive ? farmSummary : ""} />
      </>;
    }
    if (room.phase === "VOTING") {
      const result = room.voteResult;
      const exiledId = result?.eliminatedPlayerId ?? null;
      const votedFor = room.myVoteTarget && room.players.find((player) => player.id === room.myVoteTarget);
      const noVotes = result && Object.keys(result.counts).length === 0;
      return <>
        <span className="eyebrow">Gündüz · {alivePlayers.length} oyuncu</span>
        <h2>{result ? (exiledId ? `${nameOf(exiledId)} köyden sürgün edildi.` : noVotes ? "Oy kullanılmadı; kimse elenmedi." : "En yüksek oy eşit; kimse elenmedi.") : "Kimi köyden sürüyorsun?"}</h2>
        {!result && <p>{!me.alive ? `${outText}, izleyebilirsin. Oy veremezsin.` : room.hasAbstained ? "Çekimser kaldın. Bir eve dokunarak oy verebilirsin." : room.hasVoted && votedFor ? <>Oyunu verdin: <strong>{votedFor.name}</strong>. Başka eve dokunarak değiştirebilirsin.</> : "Şüphelendiğin kişinin evine dokun ya da çekimser kal."}</p>}
        {!noVotes && <div className="vote-progress" role="status">
          <span>{Math.min(room.voteCount, alivePlayers.length)}/{alivePlayers.length} oy verildi</span>
          <span className="vote-progress-dots" aria-hidden="true">{alivePlayers.map((player, index) => <i key={player.id} className={index < room.voteCount ? "is-on" : ""} />)}</span>
        </div>}
        {me.role === "MAYOR" && !result && <p className="note">Muhtar olarak oyun iki sayılır. Bunu yalnızca sen görürsün.</p>}
        {result && <>
          {exiledId && <ResultCards room={room} ids={[exiledId]} />}
          {exiledId && hunterLines([exiledId])}
          <VoteBars room={room} />
        </>}
      </>;
    }
    return <>
      <div className={`over-banner${room.winner === "VAMPIRES" ? " is-vampires" : ""}`}>
        <span className="eyebrow">Oyun bitti</span>
        <h2>{winnerName}</h2>
        {reward && <RewardLine reward={reward} />}
      </div>
      <RoleGallery room={room} />
      <GameSummary room={room} />
    </>;
  }

  /** Fazın düğmeleri: içerik ne kadar uzun olursa olsun ekranın altında görünür kalır. */
  function phaseActions(): ReactNode {
    if (room.phase === "LOBBY") {
      const missing = lobbyNeeded - room.players.length;
      const waiting = missing > 0 ? `${missing} oyuncu daha gerekli` : !allCharactersLocked ? "Herkes karakterini kilitlesin" : "";
      return room.isHost
        ? <button className="button lobby-start-button" disabled={Boolean(waiting)} onClick={() => void act("start")}>Gizli rolleri dağıt · başlat{waiting && <small>{waiting}</small>}</button>
        : <span className="phase-wait">{!me.avatarLocked ? "Karakterini seçip kilitle." : "Kurucu oyunu başlatınca kartlar dağıtılacak."}</span>;
    }
    if (room.phase === "ROLE_REVEAL") {
      return <div className="role-ready-actions">
        <button className="button" disabled={!roleViewed || room.meReady} onClick={() => void act("role-ready")}>
          {room.meReady ? "Hazırsın" : "Hazırım"}
        </button>
        {room.isHost && <button className="button button-secondary" onClick={() => void act("begin-night")}>Herkes için geceyi başlat</button>}
      </div>;
    }
    if (room.phase === "NIGHT") {
      return room.isHost ? <button className="button button-secondary" onClick={() => void act("end-night")}>Geceyi bitir</button> : null;
    }
    if (room.phase === "HUNTER_CHOICE") {
      return room.isMyHunterChoice
        ? <button className="button button-secondary" type="button" onClick={() => void act("hunter-pass")}>Kimseyi götürme</button>
        : room.isHost ? <button className="button button-secondary" type="button" onClick={() => void act("hunter-pass")}>Avcıyı beklemeden devam et</button> : null;
    }
    if (room.phase === "DAY_RESULT") {
      return room.isHost && !room.winner
        ? <button className="button" onClick={() => void act("start-vote")}>Gündüz oylamasına geç</button>
        : <span className="phase-wait">Konuşun, tartışın. Oylamayı kurucu başlatır.</span>;
    }
    if (room.phase === "VOTING") {
      if (room.voteResult) {
        return room.isHost && !room.winner
          ? <button className="button" onClick={() => void act("next-night")}>Gece {room.night + 1}&apos;e geç</button>
          : <span className="phase-wait">Yeni geceyi kurucu başlatır.</span>;
      }
      const canAbstain = me.alive && !room.hasAbstained;
      if (!canAbstain && !room.isHost) return <span className="phase-wait">Diğer oylar bekleniyor.</span>;
      return <>
        {canAbstain && <button className="button button-secondary" type="button" onClick={() => void act("abstain")}>Çekimser kal</button>}
        {room.isHost && <button className="button button-secondary" onClick={() => void act("finish-vote")}>Oylamayı bitir</button>}
      </>;
    }
    return room.isHost
      ? <>
          <button className="button" disabled={playAgainBusy} onClick={() => void act("play-again")}>
            {playAgainBusy ? "Yeni oyun hazırlanıyor…" : "Yeni oyun (aynı oda)"}
          </button>
          <button className="button button-secondary" onClick={() => void leaveRoom()}>Odadan ayrıl</button>
        </>
      : <span className="phase-wait">Kurucu yeni oyunu başlatabilir.</span>;
  }

  const layout = fieldActive ? "field" : room.phase === "LOBBY" ? "lobby" : showVillage ? "village" : "card";
  // Tarla oyununda içerik paneli yoktur; hata yine de köy sakinleri şeridinde görünür.
  const errorBlock = <>
    {error && errorPhase === room.phase && <div className="toast" role="alert">{error}</div>}
    {retryAction && errorPhase === room.phase && <button className="button button-secondary button-small retry-action" type="button" onClick={() => { void act(retryAction.action, retryAction.value); }}>Tekrar dene</button>}
  </>;
  const actions = fieldActive ? null : phaseActions();
  return (
    <main className={`room layout-${layout} phase-${room.phase.toLowerCase().replace("_", "-")} season-${season.season}`}>
      <DayNightScene scene={scene} sound={false} background className="room-scene">
        <WeatherLayer weather={season.weather} />
      </DayNightScene>
      <header className="topbar">
        <div className="phase-now">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span className="status-value">{title}</span>
          {room.phase === "NIGHT" && <span className="phase-clock">00:{String(timeLeft).padStart(2, "0")}</span>}
        </div>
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
            {copied ? "Bağlantı kopyalandı" : canShare() ? "Arkadaşlarını davet et" : "Davet bağlantısını kopyala"}
          </button>
          <span className="room-menu-label">Ses</span>
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <NarratorControl room={room} />
          <span className="room-menu-label">Yardım</span>
          <button className="button button-secondary button-small" type="button" onClick={() => { setHowToOpen(true); setMenuOpen(false); }}>Nasıl oynanır?</button>
          <InstallApp />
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
          <span className="room-menu-label">Oda {room.code}</span>
          {fieldActive && room.isHost && <button className="button button-secondary button-small" type="button" onClick={() => { setMenuOpen(false); void act("end-night"); }}>Geceyi şimdi bitir</button>}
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
      {connectionLost && <div className="host-away" role="status">İnternet bağlantısı koptu. Yeniden bağlanılıyor, yerin duruyor.</div>}
      {room.hostAway && !room.isHost && <div className="host-away" role="status">
        <span>Kurucunun bağlantısı koptu. Oyunu sen yönetebilirsin.</span>
        <button className="button button-small" type="button" onClick={() => void act("claim-host")}>Yönetimi devral</button>
      </div>}
      <div className="room-stage">
        {fieldActive && <NightField
          key={`${room.night}-${room.farm.mode}`}
          farm={room.farm}
          night={room.night}
          season={season.season}
          durationMs={fieldMs}
          startedAt={fieldStartsAt}
          sound={room.isHost}
          onScore={sendScore}
        />}
        {showVillage && <aside className="players-panel panel">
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
            {room.phase === "NIGHT" && me.alive && me.role === "WITCH" && <div className="witch-actions">
              <div className="tabs" role="group" aria-label="Cadı iksirleri">
                <button type="button" aria-pressed={witchMode === "heal"} disabled={me.witchHealUsed} onClick={() => setWitchMode("heal")}>Koru{me.witchHealUsed ? " ✓" : ""}</button>
                <button type="button" aria-pressed={witchMode === "poison"} disabled={me.witchPoisonUsed} onClick={() => setWitchMode("poison")}>Zehirle{me.witchPoisonUsed ? " ✓" : ""}</button>
              </div>
              {(witchMode === "heal" ? room.witchHealTarget : room.witchPoisonTarget) && <button className="button button-secondary button-small" type="button" onClick={() => void act("witch-cancel", witchMode)}>Seçimi geri al</button>}
            </div>}
            {fieldActive && errorBlock}
            <div ref={villageListRef} className={villageMode ? `village-list${villageNight ? " village-night" : ""}` : "players-list"} style={villageMode ? undefined : { "--rail-cols": railCols } as React.CSSProperties}>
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
              {inviteUrl && <QRCodeSVG value={inviteUrl} size={88} bgColor="#f3e9d2" fgColor="#141026" level="M" />}
              <div>
                <span className="mini-label">Katılmak için karekodu okut ya da kodu gir</span>
                <strong className="invite-code">{room.code}</strong>
              </div>
              <button className="button button-secondary button-small" type="button" onClick={() => void share()}>{copied ? "Kopyalandı" : canShare() ? "Davet gönder" : "Bağlantıyı kopyala"}</button>
            </div>}
        </aside>}
        {!fieldActive && <div className="room-content panel">
          <section className="phase-card">
            {phaseContent()}
            {errorBlock}
          </section>
          {actions && <div className="phase-actions">{actions}</div>}
        </div>}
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
    </main>
  );
}

export default function HomePage() {
  const [session, setSession] = useState<SavedSession | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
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
    let stopped = false;
    let retry = 0;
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
        const restore = () => {
          httpGameService.readRoom(value.code, value.token)
            .then((data) => {
              if (stopped) return;
              setRoom(data);
              setLoading(false);
            })
            .catch((cause) => {
              if (stopped) return;
              // Oda duruyor olabilir: internet ya da sunucu düzelene kadar yeniden denenir, yer kaybolmaz.
              if (!(cause instanceof GameServiceError) || !SESSION_GONE.test(cause.message)) {
                setReconnecting(true);
                retry = window.setTimeout(restore, 2500);
                return;
              }
              localStorage.removeItem(STORAGE_KEY);
              setSessionError(cause.message);
              setSession(null);
              setLoading(false);
            });
        };
        restore();
      } catch {
        localStorage.removeItem(STORAGE_KEY);
        setLoading(false);
      }
    } else {
      setLoading(false);
    }
    return () => {
      stopped = true;
      window.clearTimeout(retry);
    };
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

  if (loading) return <div className="loading">{reconnecting ? "İnternet bağlantısı yok. Bağlanınca odana döneceksin." : "Köy meydanı açılıyor…"}</div>;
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
