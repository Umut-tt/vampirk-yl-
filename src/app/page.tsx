"use client";

import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ExtraRole, MiniGameMode, PlayerView, Reward, RoomView } from "@/lib/game";
import type { AvatarConfig } from "@/lib/player-avatars";
import { DEFAULT_AVATAR_CONFIG, PLAYER_AVATARS } from "@/lib/player-avatars";
import { FARM_PLOT_POINTS } from "@/lib/farm-config";
import { validatePlayerName } from "@/lib/player-name";
import { DEFAULT_VILLAGE_NAME } from "@/lib/game-constants";
import { GameServiceError, httpGameService } from "@/lib/game-service";
import { QRCodeSVG } from "qrcode.react";
import { AvatarConfigEditor, AvatarPicker, GarlicArtwork, PlayerAvatar, ROLE_NAMES, VillageCharacters } from "@/components/player-art";
import { subscribeToRoom } from "@/lib/supabase-browser";
import { NarratorAudioManager } from "@/lib/narrator-audio";
import type { NarratorCue } from "@/lib/narrator-assets";
import { CropGrow } from "@/components/CropGrow";
import { DayNightScene, type Scene } from "@/components/DayNightScene";
import { FlipCard } from "@/components/FlipCard";
import { PixelImg } from "@/components/PixelImg";
import { sfx } from "@/lib/sfx";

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
  { id: "JESTER", name: "Soytarı", summary: "Gündüz oylamasında asılırsa tek başına kazanır." },
  { id: "HUNTER", name: "Avcı", summary: "Elendiğinde seçtiğin bir oyuncuyu da yanında götürür." },
  { id: "WITCH", name: "Cadı", summary: "Oyun boyunca bir koruma iksiri ve bir zehir hakkı vardır." },
  { id: "MAYOR", name: "Muhtar", summary: "Gündüz oylamasındaki oyu iki sayılır." },
];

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
  onClick?: () => void;
}) {
  return (
    <div
      className={`player-card${player.alive ? "" : " dead"}${onClick ? " selectable" : ""}${selected ? " selected" : ""}${voteTarget ? " vote-target" : ""}${voteSelected ? " vote-selected" : ""}${publicDeath ? " fx-shake" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-pressed={onClick ? Boolean(selected) : undefined}
      onKeyDown={onClick ? (event) => { if (event.key === "Enter" || event.key === " ") onClick(); } : undefined}
    >
      <PlayerAvatar
        player={player}
        effectClass={publicDeath ? "fx-death" : ""}
        actionArt={actionArt}
        garlic={garlic}
        mayor={mayor}
      />
      <div style={{ minWidth: 0 }}>
        <span className="player-name">{player.name}</span>
        <span className="player-meta">{detail ?? (player.alive ? "KÖY SAKİNİ" : "ELENDİ")}</span>
      </div>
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
      {muted ? "🔇" : "🔊"}
    </button>
  );
}

function NarratorControl({ room }: { room: RoomView }) {
  const [prepared, setPrepared] = useState(false);
  const manager = useRef<NarratorAudioManager | null>(null);
  const previousPhase = useRef<RoomView["phase"] | null>(null);
  const previousDeaths = useRef("");
  const resultTimer = useRef<number | null>(null);
  manager.current ??= new NarratorAudioManager();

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
    if (prepared && cue) manager.current?.play(cue, (playing) => sfx.setDucked(playing));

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
  }, [prepared, room]);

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
      onClick={async () => {
        await manager.current?.prepare();
        setPrepared(true);
      }}
    >
      {prepared ? "ANLATICI SESİ HAZIR ✓" : "ANLATICI SESİ AÇ / HAZIRLA"}
    </button>
  );
}

const FARM_PLOTS = FARM_PLOT_POINTS.map((_, index) => index);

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
        <div><span className="mini-label">GECE {night} · {mode === "plant" ? "EKİM" : mode === "defend" ? "KORUMA" : "HASAT"}</span><strong>{title}</strong></div>
        <div className="field-game-hud">
          <span className="score-chip">SÜRE 00:{String(timeLeft).padStart(2, "0")}</span>
          <span className="score-chip">PUAN {displayScore}</span>
          {mode === "defend" && <span className="score-chip">VURULAN {Math.min(beaverCount, displayScore)}/{beaverCount}</span>}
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
        {mode === "harvest" && <span className="score-chip">KORUNAN EKİN {cropCount}</span>}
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
        })
        : await httpGameService.joinRoom(code, nameValidation.value, avatarPreference.avatar, avatarPreference.avatarConfig);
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
        <div className="brand"><span className="brand-mark">✦</span><strong>VAMPİR KÖYLÜ</strong></div>
        <div className="home-header-actions">
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <span className="top-label">MASA BAŞI / GECE NÖBETİ</span>
        </div>
      </header>
      <div className="main-wrap">
        <span className="eyebrow">KURUCUNUN MASASI</span>
        <h1>Köyünü kur.<br /><span style={{ color: "var(--gold)" }}>Masayı başlat.</span></h1>
        <p className="lead">Kurucu olarak köyü ve rolleri hazırla; diğer oyuncular davet koduyla katılsın.</p>
        <div className="home-grid">
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Yeni bir köy kur</h2><span className="tag">ODA KURUCU</span></div>
            <form onSubmit={(event) => submit(event, "create")}>
              <div className="field"><label htmlFor="host-name">Köylü adın</label><input id="host-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required placeholder="Örn. Ayşe" />{name && nameValidation.error && <span className="form-error">{nameValidation.error}</span>}</div>
              <div className="field"><label htmlFor="village-name">Köy adı</label><input id="village-name" className="input" value={villageName} onChange={(event) => setVillageName(event.target.value)} maxLength={32} placeholder={DEFAULT_VILLAGE_NAME} /></div>
              <div className="field-label">Gizli roller</div>
              <div className="role-grid role-grid-core">
                <div className="role-setting"><label htmlFor="vampires">VAMPİR</label><input id="vampires" type="number" min={1} max={4} value={vampires} onChange={(event) => setVampires(Number(event.target.value))} /></div>
                <div className="role-setting"><label htmlFor="doctors">DOKTOR</label><input id="doctors" type="number" min={0} max={2} value={doctors} onChange={(event) => setDoctors(Number(event.target.value))} /></div>
              </div>
              <div className="field"><label htmlFor="reward">Hasat birincisi ödülü</label><select id="reward" className="select" value={reward} onChange={(event) => setReward(event.target.value as Reward)}><option value="garlic">Sarımsak — sonraki gece koruma</option><option value="vote_weight">Ek oy — sonraki oylamada +1 ağırlık</option></select></div>
              <div className="setup-extras">
                <div className="extra-roles-heading">
                  <div><span className="field-label">EKSTRA ROLLER</span><p className="note">Her seçilen rol için bir oyuncu daha gerekir.</p></div>
                  <span className={`tag${isPro || extrasUnlockedByAd ? "" : " tag-locked"}`}>{isPro ? "PRO TEST" : extrasUnlockedByAd ? "BU OYUN AÇIK" : "KİLİTLİ"}</span>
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
                  {!isPro && !extrasUnlockedByAd && <button className="button button-secondary button-small setup-ad-button" type="button" onClick={() => setMockAdOpen(true)}>REKLAM İZLE · BU OYUN AÇ</button>}
                  {!isPro && extrasUnlockedByAd && <span className="setup-ad-unlocked">REKLAMLA AÇILDI ✓</span>}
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
              </div>
              {error && <div className="form-error">{error}</div>}
              <button className="button setup-create-button" type="submit" disabled={busy}>{busy ? "KÖY KURULUYOR…" : "KÖYÜ KUR · DAVET KODU AL"}</button>
            </form>
            <p className="note">Temel roller ücretsizdir. Pro test anahtarı ekstra rolleri bu odada açar; değilse kurucu lobide tek oyunluk reklam kilidini kullanabilir.</p>
          </section>
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Köye katıl</h2><span className="tag">OYUNCU</span></div>
            <p className="lead" style={{ fontSize: 12 }}>Kurucudan 4 haneli oda kodunu al veya davet bağlantısını aç.</p>
            <form onSubmit={(event) => submit(event, "join")}>
              <div className="field"><label htmlFor="join-name">Köylü adın</label><input id="join-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required placeholder="Masadaki adın" />{name && nameValidation.error && <span className="form-error">{nameValidation.error}</span>}</div>
              <div className="field"><label htmlFor="room-code">Oda kodu</label><input id="room-code" className="input" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" pattern="[0-9]{4}" required placeholder="0000" /></div>
              {error && <div className="form-error">{error}</div>}
              <button className="button button-secondary" type="submit" disabled={busy}>KÖYE KATIL</button>
            </form>
            <div className="join-box"><span className="mini-label">GİZLİLİK</span><p className="note">Roller ve gece seçimleri sunucuda tutulur. Diğer oyuncular yalnızca oyun fazı sonuçlandığında gerekli bilgileri görür.</p></div>
          </section>
        </div>
        <p className="footer-note">MVP · Gece süresi 30 sn · Aynı odadaki cihazlar eşitlenir · Ses tercihi bu cihazda saklanır</p>
      </div>
      {mockAdOpen && <div className="modal-backdrop" role="presentation" onClick={(event) => {
        if (event.target === event.currentTarget) setMockAdOpen(false);
      }}>
        <section className="mock-ad-modal panel" role="dialog" aria-modal="true" aria-labelledby="setup-ad-title">
          <span className="eyebrow">ÖDÜLLÜ REKLAM · SİMÜLASYON</span>
          <h2 id="setup-ad-title">Ekstra rolleri bu oyun için aç</h2>
          <p>Bu prototipte gerçek reklam gösterilmez. Simülasyonu tamamlayınca kurulum sırasında ekstra rolleri seçebilirsin.</p>
          <div className="mock-ad-card"><span className="role-card-pixel-mark">✦</span><strong>TEK OYUNLUK ERİŞİM</strong><small>Gerçek reklam entegrasyonu henüz bağlı değil</small></div>
          <div className="game-actions">
            <button className="button button-small" type="button" onClick={() => {
              setExtrasUnlockedByAd(true);
              setMockAdOpen(false);
            }}>SİMÜLASYONU TAMAMLA</button>
            <button className="button button-secondary button-small" type="button" onClick={() => setMockAdOpen(false)}>VAZGEÇ</button>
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
  leave: () => void;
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
  const [orientationHintDismissed, setOrientationHintDismissed] = useState(false);
  // Tıklanan işlem sunucudan dönene kadar ekranda hemen gösterilir; çift gönderim engellenir.
  const [pending, setPending] = useState<{ action: string; value?: string | number } | null>(null);
  // Yanıt sıralaması: işlem sürerken veya işlemden önce başlamış bir yoklama yanıtı,
  // yeni durumu eskisiyle ezmesin (tıklama "algılanmadı" görünmesinin asıl sebebi).
  const requestSeq = useRef(0);
  const lastMutationSeq = useRef(0);
  const actsInFlight = useRef(0);
  const refreshInFlight = useRef(false);
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/?room=${room.code}` : "";
  const alivePlayers = room.players.filter((player) => player.alive);
  const me = room.me;
  const previousPhase = useRef(room.phase);

  useEffect(() => {
    if (previousPhase.current === room.phase) return;
    previousPhase.current = room.phase;
    setError("");
    setErrorPhase(null);
    setRetryAction(null);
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

  function choosePlayer(playerId: string) {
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

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const seq = ++requestSeq.current;
    try {
      const next = await httpGameService.readRoom(room.code, session.token);
      if (actsInFlight.current === 0 && seq > lastMutationSeq.current) setRoom(next);
    } catch (cause) {
      if (actsInFlight.current > 0) return;
      setError(cause instanceof Error ? cause.message : "Oda bağlantısı kesildi.");
      setErrorPhase(room.phase);
    } finally {
      refreshInFlight.current = false;
    }
  }, [room.code, room.phase, session.token, setRoom]);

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
    const tracked = action !== "score";
    if (tracked && pending && pending.action === action && pending.value === value) return false;
    setError("");
    setErrorPhase(null);
    setRetryAction(null);
    if (isPlayAgain) setPlayAgainBusy(true);
    const marker = { action, value };
    if (tracked) setPending(marker);
    actsInFlight.current += 1;
    try {
      const next = await httpGameService.act(room.code, session.token, action, value);
      lastMutationSeq.current = ++requestSeq.current;
      setRoom(next);
      if (action === "night-action" || action === "witch-heal" || action === "witch-poison") sfx.secret();
      if (action === "vote") sfx.play("vote");
      return true;
    } catch (cause) {
      const conflict = cause instanceof GameServiceError && cause.status === 409;
      setError(conflict ? "Oda yoğun. İşlemin kaydedilemedi." : cause instanceof Error ? cause.message : "İşlem tamamlanamadı.");
      setErrorPhase(room.phase);
      if (conflict || isPlayAgain) setRetryAction({ action, value });
      return false;
    } finally {
      actsInFlight.current -= 1;
      if (tracked) setPending((current) => (current === marker ? null : current));
      if (isPlayAgain) setPlayAgainBusy(false);
    }
  }

  const isPending = (action: string) => pending?.action === action;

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

  async function updateAvatarConfig(config: AvatarConfig) {
    setAvatarBusy(true);
    try {
      const success = await act("set-avatar-config", JSON.stringify(config));
      if (success) saveAvatarPreference(me.cosmetics.avatar, config);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function closeRoom() {
    setError("");
    setErrorPhase(null);
    try {
      await httpGameService.closeRoom(room.code, session.token);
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

  const timeLeft = room.deadline ? Math.max(0, Math.ceil((room.deadline - now) / 1000)) : 0;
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

  const winnerName = room.winner === "VILLAGERS" ? "Köylüler kazandı"
    : room.winner === "VAMPIRES" ? "Vampirler kazandı"
      : room.winner === "JESTER" ? "Soytarı tek başına kazandı" : "";

  function phaseContent() {
    if (room.phase === "LOBBY") {
      const needed = Math.max(4, room.settings.vampireCount + room.settings.doctorCount + room.settings.extraRoles.length + 1);
      const allCharactersLocked = room.players.every((player) => player.avatarLocked);
      return <div className="lobby-setup-grid">
        <span className="eyebrow">OYUN ÖNCESİ · {room.players.length}/{needed} GEREKLİ</span>
        <p className="village-title">{room.villageName}</p>
        <h2>Herkes masada mı?</h2>
        <p className="lobby-description">Oda kodunu paylaş, temel rolleri ayarla ve istersen kurucu hesabıyla ekstra rollerin kilidini aç.</p>
        <div className="vote-list">
          <span className="vote-pill">{room.settings.vampireCount} vampir</span>
          <span className="vote-pill">{room.settings.doctorCount} doktor</span>
          {room.settings.extraRoles.map((role) => <span className="vote-pill" key={role}>{ROLE_NAMES[role]}</span>)}
          <span className="vote-pill">{room.settings.reward === "garlic" ? "Sarımsak ödülü" : "Ek oy ödülü"}</span>
        </div>
        <section className="lobby-character-panel">
          <div className="lobby-character-heading">
            <div><span className="field-label">KARAKTER SEÇİMİ</span><p className="note">Her oyuncu boşta bir karakter seçip kilitlesin. Kilitli karakterler başkalarına kapanır.</p></div>
            <span className="tag">{room.players.filter((player) => player.avatarLocked).length}/{room.players.length} KİLİTLİ</span>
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
                <div><strong>{me.name}</strong><span>{PLAYER_AVATARS.includes(me.cosmetics.avatar as typeof PLAYER_AVATARS[number]) ? me.cosmetics.avatar.replace("villager-", "Köylü ") : "Köylü"}</span></div>
              </div>
            : <AvatarConfigEditor
                avatar={me.cosmetics.avatar}
                name={me.name}
                config={me.cosmetics.avatarConfig ?? DEFAULT_AVATAR_CONFIG}
                disabled={avatarBusy}
                onChange={(config) => { void updateAvatarConfig(config); }}
              />}
          <div className="game-actions avatar-lock-actions">
            {me.avatarLocked
              ? <button className="button button-secondary button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("unlock-avatar"); }}>KİLİDİ AÇ · DEĞİŞTİR</button>
              : <button className="button button-small" disabled={avatarBusy} onClick={() => { void updateAvatar("lock-avatar"); }}>SEÇİMİMİ KİLİTLE</button>}
          </div>
          <p className="note">{me.avatarLocked ? "Karakterin kilitlendi. Oyun başlamadan önce kilidi açıp değiştirebilirsin." : "Seçimin henüz ayrılmadı; başka biri aynı karakteri kilitlemeden seçimini onayla."}</p>
        </section>
        {room.isHost && <div className="extra-roles-panel">
          <div className="extra-roles-heading">
            <div><span className="field-label">EKSTRA ROLLER</span><p className="note">Pro veya tek oyunluk ödüllü reklam ile açılır · Rol başına bir oyuncu.</p></div>
            <span className={`tag${room.extraRolesUnlocked ? "" : " tag-locked"}`}>{room.hostIsPro ? "PRO" : room.extraRolesUnlocked ? "BU OYUN AÇIK" : "KİLİTLİ"}</span>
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
              {room.hostIsPro ? "PRO TESTİ KAPAT" : "PRO TEST TOGGLE"}
            </button>
            {!room.extraRolesUnlocked && <button className="button button-small" onClick={() => setMockAdOpen(true)}>REKLAM İZLE · BU OYUN AÇ</button>}
          </div>
        </div>}
        {room.isHost
          ? <><button className="button button-small lobby-start-button" disabled={room.players.length < needed || !allCharactersLocked || isPending("start")} aria-busy={isPending("start")} onClick={() => void act("start")}>GİZLİ ROLLERİ DAĞIT · BAŞLAT</button>{!allCharactersLocked && <p className="note">Oyunu başlatmak için tüm oyuncuların farklı bir karakteri kilitlemesi gerekir.</p>}</>
          : <div className="action-hint">Kurucu oyun ayarlarını tamamlayınca herkes kendi rolünü gizlice açacak.</div>}
      </div>;
    }
    if (room.phase === "ROLE_REVEAL") {
      return <>
        <span className="eyebrow">GİZLİ AÇILIŞ · {room.roleRevealReadyCount}/{room.players.length} HAZIR</span>
        <h2>Rolünü sessizce öğren</h2>
        <p>Telefonunu masada gizle. Kartı basılı tutarak rolünü ve görevini gör. Diğer oyuncular senin rol kartına erişemez.</p>
        {me.role && <FlipCard key={me.role} role={me.role} onReveal={() => setRoleViewed(true)} />}
        <div className="game-actions role-ready-actions">
          <button className="button button-small" disabled={!roleViewed || room.meReady || isPending("role-ready")} aria-busy={isPending("role-ready")} onClick={() => void act("role-ready")}>
            {room.meReady ? "HAZIRSIN ✓" : "HAZIRIM"}
          </button>
          {room.isHost && <button className="button button-secondary button-small" disabled={isPending("begin-night")} aria-busy={isPending("begin-night")} onClick={() => void act("begin-night")}>HERKES İÇİN GECEYİ BAŞLAT</button>}
        </div>
        <p className="note">Tüm oyuncular hazır olduğunda gece otomatik başlar. Kurucu beklemeden ilerletebilir.</p>
      </>;
    }
    if (room.phase === "NIGHT") {
      if (!me.alive) {
        return <>
          <span className="eyebrow">GECE {room.night} · İZLEYİCİ</span>
          <h2>Öldün. Gece sürüyor.</h2>
          <p>İzleyebilirsin; kurucu geceyi bitirince ekranın yeni faza otomatik geçer.</p>
        </>;
      }
      const miniGameTitle = room.farm.mode === "plant" ? "Hasat ekimi"
        : room.farm.mode === "defend" ? "Kunduzları kov" : "Hasadı biç";
      return <>
        <span className="eyebrow">GECE {room.night} · HERKESİN EKRANI AYNI</span>
        <h2>{miniGameTitle} <span className="timer">· 00:{String(timeLeft).padStart(2, "0")}</span></h2>
        <p>Bu geceki mini oyun tarlanın üzerinde görünür; ekim, kunduz nöbeti ve hasat görevleri gecelere göre sırayla değişir. Gece seçimin varsa sağdaki kartlardan yap, işaretler yalnızca sana görünür.</p>
        {hasNightAction && <div className="action-hint">{currentTarget
          ? "Seçimin kaydedildi. Kartında işaretli; başka hedefe dokunarak değiştirebilirsin."
          : "Gece seçimini sağdaki kartlardan yap."}</div>}
        {me.role === "WITCH" && <div className="witch-actions">
          <span className="field-label">CADI HAKLARI · HER BİRİ OYUNDA 1 KEZ</span>
          <div className="game-actions">
            <button className={`button button-small${witchMode === "heal" ? "" : " button-secondary"}`} disabled={me.witchHealUsed} onClick={() => setWitchMode("heal")}>KORU {me.witchHealUsed ? "✓" : ""}</button>
            <button className={`button button-small${witchMode === "poison" ? "" : " button-secondary"}`} disabled={me.witchPoisonUsed} onClick={() => setWitchMode("poison")}>ZEHİRLE {me.witchPoisonUsed ? "✓" : ""}</button>
          </div>
          <p className="note">{witchMode === "heal" ? "Yaşayan bir oyuncuyu seç: vampirler bu gece ona saldırırsa ölmez. Saldırı olmasa da iksir harcanır; ölüler diriltilemez." : "Yaşayan bir oyuncuyu zehirle. Gece sonunda hedef elenir."}</p>
        </div>}
        {me.role === "VAMPIRE" && <div className="note">Vampir takım arkadaşların sağ panelde işaretli görünür. İşaretler yalnızca vampirlere açıktır.</div>}
        {me.garlic > 0 && <div className="garlic-inventory"><GarlicArtwork shield />Envanterinde {me.garlic} sarımsak var; saldırı hedefi olursan otomatik tüketilir.</div>}
        {room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" disabled={isPending("end-night")} aria-busy={isPending("end-night")} onClick={() => void act("end-night")}>GECEYİ BİTİR</button></div>}
      </>;
    }
    if (room.phase === "HUNTER_CHOICE") {
      return <>
        <span className="eyebrow">ELENME SONRASI · SON HAMLE</span>
        <h2>{room.isMyHunterChoice ? "Bir kişiyi daha yanında götür." : "Avcı son seçimini yapıyor."}</h2>
        <p>{room.isMyHunterChoice ? "Yaşayan oyunculardan birini seç. Seçim yapıldığında elenme çözülür." : "Oyun, Avcının son hamlesinden sonra devam edecek."}</p>
        {room.isMyHunterChoice && <div className="action-hint">Hedef oyuncunun kartına dokun.</div>}
      </>;
    }
    if (room.phase === "DAY_RESULT") {
      if (!me.alive) {
        const killed = room.nightResult?.killedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean) ?? [];
        return <>
          <span className="eyebrow">GECE {room.night} SONUCU · İZLEYİCİ</span>
          <h2>Öldün. Kurucu oylamayı başlatacak.</h2>
          <p>{killed.length ? `${killed.join(", ")} gece elendi. ` : "Bu gece kimse elenmedi. "}Gün doğdu; oy kullanamazsın ama masayı izleyebilirsin.</p>
          {room.isHost && !room.winner && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" disabled={isPending("start-vote")} aria-busy={isPending("start-vote")} onClick={() => void act("start-vote")}>GÜNDÜZ OYLAMASINA GEÇ</button></div>}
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
        <span className="eyebrow">GECE {room.night} SONUCU</span><h2>{killed.length ? `${killed.join(", ")} gece elendi.` : "Bu gece kimse ölmedi."}</h2>
        <div className="result-box">{farmSummary}</div>
        {room.nightResult?.saved && <div className="result-box fx-glow">Doktorun koruması saldırıyı engelledi.</div>}
        {room.nightResult?.witchSaved && <div className="result-box fx-glow">Cadının iksiri saldırıyı engelledi.</div>}
        {room.nightResult?.garlicSaved && <div className="result-box fx-glow">Sarımsak koruması saldırıyı engelledi.</div>}
        {!room.nightResult?.attackAgreed && <p>Vampirler ortak bir hedefte anlaşamadı.</p>}
        {awardNames?.length ? <div className="result-box">Hasat birincisi: {awardNames.join(", ")} · {room.settings.reward === "garlic" ? "sonraki gece sarımsak koruması kazandı." : "sonraki oylama için +1 oy ağırlığı kazandı."}</div> : null}
        {room.winner ? <div className="result-box">{winnerName}</div> : room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" disabled={isPending("start-vote")} aria-busy={isPending("start-vote")} onClick={() => void act("start-vote")}>GÜNDÜZ OYLAMASINA GEÇ</button></div>}
      </>;
    }
    if (room.phase === "VOTING") {
      const result = room.voteResult;
      const eliminated = result?.eliminatedPlayerId && room.players.find((player) => player.id === result.eliminatedPlayerId);
      const votedFor = room.myVoteTarget && room.players.find((player) => player.id === room.myVoteTarget);
      const noVotes = result && Object.keys(result.counts).length === 0;
      return <>
        <span className="eyebrow">GÜNDÜZ · {alivePlayers.length} OYUNCU</span><h2>{result ? (eliminated ? `${eliminated.name} köyden kovuldu.` : noVotes ? "Oy kullanılmadı; kimse elenmedi." : "En yüksek oy eşit; kimse elenmedi.") : "Kimi köyden kovuyorsun?"}</h2>
        <p>{result ? "Oylar açıklandı. Kurucu yeni geceyi başlatabilir." : !me.alive ? "Öldün, izleyebilirsin. Oy veremezsin." : room.hasVoted && votedFor ? <>Oyunu verdin: <strong>{votedFor.name}</strong>. Başka karta dokunarak değiştirebilirsin.</> : "Yandaki yaşayan oyunculardan birine dokunarak oyunu ver."}</p>
        <div className="vote-progress" role="status">{Math.min(room.voteCount, alivePlayers.length)}/{alivePlayers.length} oy verildi</div>
        {me.role === "MAYOR" && <div className="action-hint">Muhtar olarak oyun iki oy ağırlığında; rozetin yalnızca kendi ekranında görünür.</div>}
        {result && <><div className="vote-results-label">OY DAĞILIMI</div><div className="vote-list">{Object.entries(result.counts).map(([id, count]) => <span className="vote-pill" key={id}>{room.players.find((player) => player.id === id)?.name}: {count}</span>)}</div><p className="note">Gösterilen oy sayıları varsa Muhtarın çift oyunu ve ek oy ödülünü içerir.</p></>}
        {result && room.winner && <div className="result-box">{winnerName}</div>}
        {result && room.isHost && !room.winner && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" disabled={isPending("next-night")} aria-busy={isPending("next-night")} onClick={() => void act("next-night")}>GECE {room.night + 1}&apos;E GEÇ</button></div>}
        {!result && room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" disabled={isPending("finish-vote")} aria-busy={isPending("finish-vote")} onClick={() => void act("finish-vote")}>OYLAMAYI BİTİR</button></div>}
      </>;
    }
    return <>
      <span className="eyebrow">OYUN BİTTİ</span><h2>{winnerName}</h2>
      <div className="game-over-art fx-pop"><PixelImg name={room.winner === "VAMPIRES" ? "kartVampir" : room.winner === "JESTER" ? "kartSoytari" : "kartKoylu"} scale={1} alt="Kazanan tarafın rol kartı" /></div>
      <p>Roller açığa çıktı. Aynı odada yeni bir oyun başlatabilirsiniz.</p>
      <div className="vote-list">{room.players.map((player) => <span className="vote-pill" key={player.id}>{player.name}: {player.role}</span>)}</div>
      {room.isHost
        ? <div className="game-over-actions">
            <button className="button" disabled={playAgainBusy} onClick={() => void act("play-again")}>
              {playAgainBusy ? "YENİ OYUN HAZIRLANIYOR…" : "YENİ OYUN (AYNI ODA)"}
            </button>
            <button className="button button-secondary" onClick={leave}>ODADAN AYRIL</button>
          </div>
        : <div className="action-hint">Kurucu yeni oyunu başlatabilir.</div>}
    </>;
  }

  return (
    <main className={`app-shell room-shell${miniGameSceneActive ? " night-minigame-active" : ""}`}>
      <DayNightScene
        scene={scene}
        sound={false}
        background
        className="room-scene"
        onSceneReady={(readyScene) => {
          if (readyScene === "field") setFieldSceneReadyAt(Date.now());
        }}
      >
        {(scene !== "field" || !me.alive) && <VillageCharacters players={room.players} resting={restingVillage} />}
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
          onScore={(next) => { void act("score", next); }}
        />}
      </DayNightScene>
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span><strong>VAMPİR KÖYLÜ</strong></div>
        <div className="topbar-room-actions">
          <NarratorControl room={room} />
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <button className="button button-secondary button-small topbar-invite" onClick={() => void share()}>
            {copied ? "BAĞLANTI KOPYALANDI" : "DAVET LİNKİ"}
          </button>
          {room.isHost && <button className="button button-secondary button-small" onClick={() => void closeRoom()}>ODAYI KAPAT</button>}
          <button className="button button-secondary button-small" onClick={leave}>ODADAN AYRIL</button>
        </div>
      </header>
      {!orientationHintDismissed && <div className="orientation-hint" role="status">
        <span>Daha iyi deneyim için telefonu yatay tut.</span>
        <button type="button" aria-label="Yatay ekran ipucunu kapat" onClick={() => setOrientationHintDismissed(true)}>×</button>
      </div>}
      <div className="main-wrap">
        <div className="lobby-header">
          <div><span className="eyebrow">KÖY ODASI</span><div className="room-code">{room.code}</div></div>
          <button className="button button-secondary button-small" onClick={() => void share()}>{copied ? "BAĞLANTI KOPYALANDI" : "DAVET LİNKİNİ KOPYALA"}</button>
        </div>
        <div className={`room-layout${room.phase === "LOBBY" ? " room-layout-lobby" : ""}`}>
          <div className="room-content panel">
            <div className="status-row"><span className="status-name">MEVCUT FAZ</span><span className="status-value">{title.toLocaleUpperCase("tr")}</span></div>
            <section className="phase-card">
              <div className="panel-heading"><span className="tag">{room.phase === "GAME_OVER" ? (me.role ?? "OYUNCU") : "OYUNCU"}</span>{room.isHost && <span className="mini-label">KURUCU</span>}</div>
              {phaseContent()}
              {error && errorPhase === room.phase && <div className="toast" role="alert">{error}</div>}
              {retryAction && errorPhase === room.phase && <button className="button button-secondary button-small retry-action" type="button" onClick={() => { void act(retryAction.action, retryAction.value); }}>TEKRAR DENE</button>}
            </section>
          </div>
          <aside className="players-panel panel">
            <div className="players-panel-title"><span>KÖY SAKİNLERİ</span><span>{alivePlayers.length}/{room.players.length}</span></div>
            {room.phase === "NIGHT" && me.role === "SEER" && room.seerLooksRemaining !== undefined && <div className="seer-quota-panel seer-rail-status" role="status">
              <strong>{room.seerLookedTonight
                ? `Bu gece baktın. Kalan hak: ${room.seerLooksRemaining}/${room.seerLookQuota}`
                : room.seerLooksRemaining > 0
                  ? `Bakma hakkın: ${room.seerLooksRemaining}/${room.seerLookQuota}`
                  : "Bakma hakkın kalmadı."}</strong>
              {!room.seerLookedTonight && <button className="button button-secondary button-small" type="button" disabled={isPending("seer-skip")} aria-busy={isPending("seer-skip")} onClick={() => void act("seer-skip")}>BU GECE BAKMA</button>}
              {room.seerResult !== null && room.seerResult !== undefined && <span className="seer-result-text">İncelediğin kişi {room.seerResult ? "VAMPİR." : "vampir değil."}</span>}
            </div>}
            <div className="players-list">
              {room.players.map((player) => {
                const count = room.vampireTargetCounts[player.id] ?? 0;
                const isVampireTeammate = me.role === "VAMPIRE" && player.role === "VAMPIRE" && player.id !== me.id;
                const pendingTargetAction = room.phase === "HUNTER_CHOICE" ? "hunter-shot"
                  : room.phase === "VOTING" ? "vote"
                    : room.phase === "NIGHT" && me.role === "WITCH" ? (witchMode === "heal" ? "witch-heal" : "witch-poison")
                      : room.phase === "NIGHT" ? "night-action" : null;
                const pendingTarget = pending && pending.action === pendingTargetAction ? String(pending.value) : null;
                const selected = pendingTarget !== null ? player.id === pendingTarget
                  : room.phase === "NIGHT" && me.role === "WITCH"
                  ? player.id === (witchMode === "heal" ? room.witchHealTarget : room.witchPoisonTarget)
                  : room.phase === "NIGHT" ? player.id === currentTarget
                    : room.phase === "VOTING" && player.id === room.myVoteTarget;
                const actionable = canTarget(player) &&
                  (room.phase === "NIGHT" || (room.phase === "VOTING" && !room.voteResult && me.alive) || room.phase === "HUNTER_CHOICE");
                const detail = room.phase === "LOBBY"
                  ? player.avatarLocked ? "KARAKTER KİLİTLİ" : player.id === me.id ? "SEN · SEÇİM BEKLİYOR" : "KARAKTER BEKLİYOR"
                  : !player.alive ? "ÖLDÜ"
                    : player.id === me.id ? "SEN"
                    : isVampireTeammate ? "VAMPİR TAKIMI"
                      : "KÖY SAKİNİ";
                let mark = isVampireTeammate ? "🦇" : "";
                if (room.phase === "VOTING" && selected) mark = "OYUN";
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
                  onClick={actionable
                  ? () => choosePlayer(player.id)
                  : undefined}
                />;
              })}
            </div>
            <div className="invite-row">
              <span className="mini-label">DAVET LİNKİ / QR</span>
              <span className="invite-link">{inviteUrl}</span>
              {inviteUrl && <QRCodeSVG value={inviteUrl} size={88} bgColor="#e8edcc" fgColor="#14201e" level="M" />}
            </div>
          </aside>
        </div>
        <p className="footer-note">Oda kodu {room.code} · Seçimler gizli · {room.phase === "NIGHT" ? `Gece sonu yaklaşık ${timeLeft} sn` : "Fiziksel masada konuşun; ekranlar yalnızca oyun durumunu gösterir."}</p>
      </div>
      {mockAdOpen && <div className="modal-backdrop" role="presentation">
        <section className="mock-ad-modal panel" role="dialog" aria-modal="true" aria-labelledby="mock-ad-title">
          <span className="eyebrow">ÖDÜLLÜ REKLAM · SİMÜLASYON</span>
          <h2 id="mock-ad-title">Ekstra rollerin kilidini aç</h2>
          <p>Bu test akışında gerçek reklam gösterilmez. Kurucunun onayıyla ekstra roller yalnızca bu oda/oyun için açılır; oyunculardan ayrıca işlem istenmez.</p>
          <div className="mock-ad-card"><span className="role-card-pixel-mark">✦</span><strong>REKLAM ÖDÜLÜ</strong><small>Tek oyunluk rol erişimi</small></div>
          <div className="game-actions">
            <button className="button button-small" onClick={() => {
              void act("unlock-extras").then((success) => { if (success) setMockAdOpen(false); });
            }}>SİMÜLE EDİLEN REKLAMI TAMAMLA</button>
            <button className="button button-secondary button-small" onClick={() => setMockAdOpen(false)}>VAZGEÇ</button>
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
    setSession(newSession);
    setRoom(newRoom);
  };
  const leave = () => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setRoom(null);
  };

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
