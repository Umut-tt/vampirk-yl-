"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ExtraRole, PlayerView, Reward, Role, RoomView } from "@/lib/game";
import { httpGameService } from "@/lib/game-service";
import { QRCodeSVG } from "qrcode.react";
import { GarlicArtwork, PlayerAvatar, ROLE_NAMES } from "@/components/player-art";
import { PIXEL_ASSETS, pixelAssetUrl } from "@/lib/pixel-assets";
import { subscribeToRoom } from "@/lib/supabase-browser";
import { NarratorAudioManager } from "@/lib/narrator-audio";
import type { NarratorCue } from "@/lib/narrator-assets";
import { CropGrow } from "@/components/CropGrow";
import { DayNightScene, type Scene } from "@/components/DayNightScene";
import { FlipCard } from "@/components/FlipCard";
import { PixelImg } from "@/components/PixelImg";
import { sfx } from "@/lib/sfx";

const STORAGE_KEY = "vampir-koylu-session";
type SavedSession = { code: string; token: string };

const EXTRA_ROLES: { id: ExtraRole; name: string; summary: string }[] = [
  { id: "SEER", name: "Gözcü", summary: "Gece bir oyuncunun vampir olup olmadığını öğrenir." },
  { id: "JESTER", name: "Soytarı", summary: "Gündüz oylamasında asılırsa tek başına kazanır." },
  { id: "HUNTER", name: "Avcı", summary: "Elendiğinde seçtiğin bir oyuncuyu da yanında götürür." },
  { id: "WITCH", name: "Cadı", summary: "Oyun boyunca bir iyileştirme ve bir zehir hakkı vardır." },
  { id: "MAYOR", name: "Muhtar", summary: "Gündüz oylamasındaki oyu iki sayılır." },
];

function PlayerCard({
  player,
  selected,
  mark,
  detail,
  publicDeath = false,
  onClick,
}: {
  player: PlayerView;
  selected?: boolean;
  mark?: string;
  detail?: string;
  publicDeath?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      className={`player-card${player.alive ? "" : " dead"}${onClick ? " selectable" : ""}${selected ? " selected" : ""}${publicDeath ? " fx-shake" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => { if (event.key === "Enter" || event.key === " ") onClick(); } : undefined}
    >
      <PlayerAvatar player={player} effectClass={publicDeath ? "fx-death" : ""} />
      <div style={{ minWidth: 0 }}>
        <span className="player-name">{player.name}</span>
        <span className="player-meta">{detail ?? (player.alive ? "KÖY SAKİNİ" : "ELENDİ")}</span>
      </div>
      {mark && <span className="player-mark">{mark}</span>}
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

const NIGHT_ROLE_ART: Partial<Record<Role, string>> = {
  VAMPIRE: "avatarOldur",
  DOCTOR: "avatarKoru",
  SEER: "avatarGozcu",
  WITCH: "avatarCadi",
};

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
    if (!phaseChanged && !(room.phase === "HUNTER_CHOICE" && deathsChanged)) return;

    let cue: NarratorCue | null = null;
    if (phaseChanged && room.phase === "ROLE_REVEAL") cue = "roleReveal";
    else if (phaseChanged && room.phase === "NIGHT") cue = "night";
    else if (phaseChanged && room.phase === "DAY_RESULT") {
      cue = room.nightResult?.saved || room.nightResult?.garlicSaved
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

function FieldGame({ onScore, playHarvestSound }: {
  onScore: (score: number) => void;
  playHarvestSound: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const crops = useMemo(() => [
    [20, 35], [42, 52], [67, 31], [91, 47], [118, 30], [141, 54], [31, 72], [78, 70], [128, 77],
  ], []);
  useEffect(() => {
    const target = canvasRef.current;
    if (!target) return;
    const context = target.getContext("2d");
    if (!context) return;
    const images: Partial<Record<"background" | "farmer" | "crop", HTMLImageElement>> = {};
    const drawScene = () => {
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, 160, 90);
      if (images.background) {
        context.drawImage(images.background, 0, 0, 160, 90);
      } else {
        context.fillStyle = "#182c2d";
        context.fillRect(0, 0, 160, 90);
        context.fillStyle = "#294236";
        context.fillRect(0, 56, 160, 34);
        context.fillStyle = "#3e5639";
        context.fillRect(0, 62, 160, 3);
        context.fillStyle = "#263b31";
        for (let x = 5; x < 160; x += 16) context.fillRect(x, 68, 2, 22);
        context.fillStyle = "#526c42";
        context.fillRect(0, 16, 160, 2);
        context.fillStyle = "#e7c56e";
        context.fillRect(119, 11, 12, 12);
      }

      context.fillStyle = "#d4bd78";
      crops.forEach(([x, y], index) => {
        if (images.crop) {
          context.drawImage(images.crop, x - 3, y, 12, 15);
        } else {
          context.fillRect(x, y, 4, 12);
          context.fillStyle = index < 4 ? "#b6c66e" : "#c8b96c";
          context.fillRect(x - 3, y + 3, 10, 3);
          context.fillStyle = "#d4bd78";
        }
      });
      if (images.farmer) {
        context.drawImage(images.farmer, 8, 29, 18, 22);
      } else {
        context.fillStyle = "#cc7b54";
        context.fillRect(12, 37, 10, 10);
        context.fillStyle = "#e7b679";
        context.fillRect(14, 33, 7, 5);
      }
      context.fillStyle = "#f4e3a8";
      context.font = "7px monospace";
      context.fillText("TARLAYI HASATTAN KORU", 5, 10);
    };

    drawScene();
    const sources = {
      background: PIXEL_ASSETS.scenes.night.farm,
      farmer: PIXEL_ASSETS.scenes.night.farmer,
      crop: PIXEL_ASSETS.scenes.night.crop,
    };
    for (const [slot, asset] of Object.entries(sources) as [keyof typeof sources, string][]) {
      const image = new window.Image();
      image.onload = () => {
        images[slot] = image;
        drawScene();
      };
      image.onerror = () => {
        delete images[slot];
        drawScene();
      };
      image.src = pixelAssetUrl(asset);
    }
  }, [crops]);

  function harvest(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 160;
    const y = ((event.clientY - rect.top) / rect.height) * 90;
    const hit = crops.some(([cx, cy]) => x >= cx - 8 && x <= cx + 9 && y >= cy - 5 && y <= cy + 14);
    if (!hit) return;
    const next = score + 1;
    setScore(next);
    onScore(next);
    if (playHarvestSound) sfx.play("harvest");
  }
  const cropStage = Math.min(score, 4) as 0 | 1 | 2 | 3 | 4;
  const beaver = score === 0 ? "kudnuz" : score % 2 ? "kacanKunduz" : "vurulmusKundur";
  return (
    <div className="canvas-wrap">
      <canvas
        ref={canvasRef}
        width={160}
        height={90}
        className="field-canvas pixel"
        aria-label="Hasat mini oyunu"
        onPointerDown={harvest}
      />
      <div className="game-actions">
        <span className="score-chip">HASAT: {score}</span>
        <span className="mini-label">EKİNLERE DOKUN, GECE NÖBETİNİ GÜÇLENDİR</span>
      </div>
      <div className="field-kit-strip" aria-label="Hasat animasyonları">
        <div className="field-kit-sprite"><CropGrow stage={cropStage} scale={1} /></div>
        <div className="field-kit-sprite"><PixelImg name={score === 0 ? "ekinAnimasyon" : "ekinTopla"} scale={1} alt="" /></div>
        <div className="field-kit-sprite">
          <span key={score} className={score > 0 ? "fx-pop" : ""}>
            <PixelImg name={score === 0 ? "orak" : "orakAnimasyon"} scale={1} alt="" />
          </span>
        </div>
        <div className="field-kit-sprite">
          <span key={beaver} className={score > 0 ? "fx-float" : ""}>
            <PixelImg name={beaver} scale={1} alt="" />
          </span>
        </div>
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
  const [code, setCode] = useState("");
  const [vampires, setVampires] = useState(1);
  const [doctors, setDoctors] = useState(1);
  const [isPro, setIsPro] = useState(false);
  const [reward, setReward] = useState<Reward>("garlic");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const inviteCode = new URLSearchParams(window.location.search).get("room");
    if (inviteCode) setCode(inviteCode.replace(/\D/g, "").slice(0, 4));
  }, []);

  async function submit(event: FormEvent, action: "create" | "join") {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = action === "create"
        ? await httpGameService.createRoom({ name, vampireCount: vampires, doctorCount: doctors, reward, isPro })
        : await httpGameService.joinRoom(code, name);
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
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span><strong>VAMPİR KÖYLÜ</strong></div>
        <div className="home-header-actions">
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          <span className="top-label">MASA BAŞI / GECE NÖBETİ</span>
        </div>
      </header>
      <div className="main-wrap">
        <span className="eyebrow">Köyün üstüne sessizlik çöktü</span>
        <h1>Gündüz yüz yüze.<br /><span style={{ color: "var(--gold)" }}>Gece herkes kendi ekranında.</span></h1>
        <p className="lead">Telefonuna bakmak seni ele vermez. Herkes aynı hasat oyununu oynarken roller ve gizli seçimler yalnızca sahibine görünür.</p>
        <DayNightScene scene="morning" sound={false} className="home-scene" style={{ height: 132 }} />
        <div className="home-grid">
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Yeni bir köy kur</h2><span className="tag">ODA KURUCU</span></div>
            <form onSubmit={(event) => submit(event, "create")}>
              <div className="field"><label htmlFor="host-name">Köylü adın</label><input id="host-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={20} required placeholder="Örn. Ayşe" /></div>
              <div className="field-label">Gizli roller</div>
              <div className="role-grid">
                <div className="role-setting"><label htmlFor="vampires">VAMPİR</label><input id="vampires" type="number" min={1} max={4} value={vampires} onChange={(event) => setVampires(Number(event.target.value))} /></div>
                <div className="role-setting"><label htmlFor="doctors">DOKTOR</label><input id="doctors" type="number" min={0} max={2} value={doctors} onChange={(event) => setDoctors(Number(event.target.value))} /></div>
                <div className="role-setting role-pro-toggle"><label htmlFor="host-pro">KURUCU HESABI</label><label style={{ textTransform: "none", letterSpacing: 0 }}><input id="host-pro" type="checkbox" checked={isPro} onChange={(event) => setIsPro(event.target.checked)} /> Pro (test)</label></div>
              </div>
              <div className="field"><label htmlFor="reward">Hasat birincisi ödülü</label><select id="reward" className="select" value={reward} onChange={(event) => setReward(event.target.value as Reward)}><option value="garlic">Sarımsak — sonraki gece koruma</option><option value="vote_weight">Ek oy — sonraki oylamada +1 ağırlık</option></select></div>
              {error && <div className="form-error">{error}</div>}
              <button className="button" type="submit" disabled={busy}>{busy ? "KÖY KURULUYOR…" : "ODA KUR · DAVET KODU AL"}</button>
            </form>
            <p className="note">Temel roller ücretsizdir. Pro test anahtarı ekstra rolleri bu odada açar; değilse kurucu lobide tek oyunluk reklam kilidini kullanabilir.</p>
          </section>
          <section className="panel panel-pad">
            <div className="panel-heading"><h2>Köye katıl</h2><span className="tag">OYUNCU</span></div>
            <p className="lead" style={{ fontSize: 12 }}>Kurucudan 4 haneli oda kodunu al veya davet bağlantısını aç.</p>
            <form onSubmit={(event) => submit(event, "join")}>
              <div className="field"><label htmlFor="join-name">Köylü adın</label><input id="join-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={20} required placeholder="Masadaki adın" /></div>
              <div className="field"><label htmlFor="room-code">Oda kodu</label><input id="room-code" className="input" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" pattern="[0-9]{4}" required placeholder="0000" /></div>
              {error && <div className="form-error">{error}</div>}
              <button className="button button-secondary" type="submit" disabled={busy}>KÖYE KATIL</button>
            </form>
            <div className="join-box"><span className="mini-label">GİZLİLİK</span><p className="note">Roller ve gece seçimleri sunucuda tutulur. Diğer oyuncular yalnızca oyun fazı sonuçlandığında gerekli bilgileri görür.</p></div>
          </section>
        </div>
        <p className="footer-note">MVP · Gece süresi 30 sn · Aynı odadaki cihazlar eşitlenir · Ses tercihi bu cihazda saklanır</p>
      </div>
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
  const [mockAdOpen, setMockAdOpen] = useState(false);
  const [witchMode, setWitchMode] = useState<"heal" | "poison">("heal");
  const [roleViewed, setRoleViewed] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/?room=${room.code}` : "";
  const alivePlayers = room.players.filter((player) => player.alive);
  const me = room.me;
  const hasNightAction = room.phase === "NIGHT" && me.alive &&
    (me.role === "VAMPIRE" || me.role === "DOCTOR" || me.role === "SEER" || me.role === "WITCH");
  const canTarget = (player: PlayerView) => {
    if (room.phase === "HUNTER_CHOICE") {
      return room.isMyHunterChoice && player.alive && player.id !== me.id;
    }
    if (room.phase !== "NIGHT" || !hasNightAction) return false;
    if (me.role === "WITCH") {
      return witchMode === "heal"
        ? !me.witchHealUsed
        : !me.witchPoisonUsed && player.alive && player.id !== me.id;
    }
    return player.alive &&
      player.id !== me.id &&
      !(me.role === "DOCTOR" && player.id === room.lastProtectedId);
  };

  function choosePlayer(playerId: string) {
    if (room.phase === "HUNTER_CHOICE") {
      void act("hunter-shot", playerId);
    } else if (me.role === "WITCH" && witchMode === "heal") {
      void act("witch-heal", playerId);
    } else if (me.role === "WITCH") {
      void act("witch-poison", playerId);
    } else if (room.phase === "VOTING") {
      void act("vote", playerId);
    } else {
      void act("night-action", playerId);
    }
  }

  const refresh = useCallback(async () => {
    try {
      setRoom(await httpGameService.readRoom(room.code, session.token));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Oda bağlantısı kesildi.");
    }
  }, [room.code, session.token, setRoom]);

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
    setError("");
    try {
      setRoom(await httpGameService.act(room.code, session.token, action, value));
      if (action === "night-action" || action === "witch-heal" || action === "witch-poison") sfx.secret();
      if (action === "vote") sfx.play("vote");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "İşlem tamamlanamadı.");
      return false;
    }
  }

  async function closeRoom() {
    setError("");
    try {
      await httpGameService.closeRoom(room.code, session.token);
      leave();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Oda kapatılamadı.");
    }
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Bağlantı panoya kopyalanamadı; adres çubuğundan paylaşabilirsiniz.");
    }
  }

  const timeLeft = room.deadline ? Math.max(0, Math.ceil((room.deadline - now) / 1000)) : 0;
  const currentTarget = room.myActionTarget;
  const nightActionArt = hasNightAction && me.role ? NIGHT_ROLE_ART[me.role] : undefined;
  const title = room.phase === "LOBBY" ? "Köy meydanı"
    : room.phase === "ROLE_REVEAL" ? "Gizli rol kartı"
    : room.phase === "NIGHT" ? "Gece nöbeti"
      : room.phase === "DAY_RESULT" ? "Gün doğdu"
        : room.phase === "VOTING" ? "Meydan oylaması"
          : room.phase === "HUNTER_CHOICE" ? "Avcının son sözü" : "Oyun sona erdi";
  const scene: Scene = room.phase === "NIGHT" ? "field"
    : room.phase === "ROLE_REVEAL" || (room.phase === "GAME_OVER" && room.winner === "VAMPIRES")
      ? "evening" : "morning";

  const winnerName = room.winner === "VILLAGERS" ? "Köylüler kazandı"
    : room.winner === "VAMPIRES" ? "Vampirler kazandı"
      : room.winner === "JESTER" ? "Soytarı tek başına kazandı" : "";

  function phaseContent() {
    if (room.phase === "LOBBY") {
      const needed = Math.max(4, room.settings.vampireCount + room.settings.doctorCount + room.settings.extraRoles.length + 1);
      return <>
        <span className="eyebrow">OYUN ÖNCESİ · {room.players.length}/{needed} GEREKLİ</span>
        <h2>Herkes masada mı?</h2>
        <p>Oda kodunu paylaş, temel rolleri ayarla ve istersen kurucu hesabıyla ekstra rollerin kilidini aç.</p>
        <div className="vote-list">
          <span className="vote-pill">{room.settings.vampireCount} vampir</span>
          <span className="vote-pill">{room.settings.doctorCount} doktor</span>
          {room.settings.extraRoles.map((role) => <span className="vote-pill" key={role}>{ROLE_NAMES[role]}</span>)}
          <span className="vote-pill">{room.settings.reward === "garlic" ? "Sarımsak ödülü" : "Ek oy ödülü"}</span>
        </div>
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
          ? <button className="button button-small" disabled={room.players.length < needed} onClick={() => void act("start")}>GİZLİ ROLLERİ DAĞIT · BAŞLAT</button>
          : <div className="action-hint">Kurucu oyun ayarlarını tamamlayınca herkes kendi rolünü gizlice açacak.</div>}
      </>;
    }
    if (room.phase === "ROLE_REVEAL") {
      return <>
        <span className="eyebrow">GİZLİ AÇILIŞ · {room.roleRevealReadyCount}/{room.players.length} HAZIR</span>
        <h2>Rolünü sessizce öğren</h2>
        <p>Telefonunu masada gizle. Kartı basılı tutarak rolünü ve görevini gör. Diğer oyuncular senin rol kartına erişemez.</p>
        {me.role && <FlipCard key={me.role} role={me.role} onReveal={() => setRoleViewed(true)} />}
        <div className="game-actions role-ready-actions">
          <button className="button button-small" disabled={!roleViewed || room.meReady} onClick={() => void act("role-ready")}>
            {room.meReady ? "HAZIRSIN ✓" : "HAZIRIM"}
          </button>
          {room.isHost && <button className="button button-secondary button-small" onClick={() => void act("begin-night")}>HERKES İÇİN GECEYİ BAŞLAT</button>}
        </div>
        <p className="note">Tüm oyuncular hazır olduğunda gece otomatik başlar. Kurucu beklemeden ilerletebilir.</p>
      </>;
    }
    if (room.phase === "NIGHT") {
      return <>
        <span className="eyebrow">GECE {room.night} · HERKESİN EKRANI AYNI</span>
        <h2>Hasat zamanı <span className="timer">· 00:{String(timeLeft).padStart(2, "0")}</span></h2>
        <p>Tarlayı hasat et. Gece seçimin varsa sağdaki köy kartlarından yap; seçimlerin diğer oyunculara gösterilmez.</p>
        {nightActionArt && <div className="night-action-art" aria-label="Yalnızca sana gösterilen gece aksiyonu">
          <PixelImg name={nightActionArt} scale={1} alt="" />
          <span>Gece aksiyonun yalnızca bu ekranda görünür.</span>
        </div>}
        {me.alive && <FieldGame key={room.night} playHarvestSound={room.isHost} onScore={(next) => { void act("score", next); }} />}
        {hasNightAction && <div className="action-hint">{currentTarget
          ? "Seçimin kaydedildi. Kartında işaretli; başka hedefe dokunarak değiştirebilirsin."
          : "Gece seçimini sağdaki kartlardan yap."}</div>}
        {me.role === "WITCH" && <div className="witch-actions">
          <span className="field-label">CADI HAKLARI · HER BİRİ OYUNDA 1 KEZ</span>
          <div className="game-actions">
            <button className={`button button-small${witchMode === "heal" ? "" : " button-secondary"}`} disabled={me.witchHealUsed} onClick={() => setWitchMode("heal")}>İYİLEŞTİR / CANLANDIR {me.witchHealUsed ? "✓" : ""}</button>
            <button className={`button button-small${witchMode === "poison" ? "" : " button-secondary"}`} disabled={me.witchPoisonUsed} onClick={() => setWitchMode("poison")}>ZEHİRLE {me.witchPoisonUsed ? "✓" : ""}</button>
          </div>
          <p className="note">{witchMode === "heal" ? "Yaşayan bir oyuncuyu saldırıdan kurtarabilir veya ölmüş birini canlandırabilirsin." : "Yaşayan bir oyuncuyu zehirle. Gece sonunda hedef elenir."}</p>
        </div>}
        {me.role === "SEER" && room.seerResult !== null && <div className="result-box">İncelediğin kişi {room.seerResult ? "VAMPİR." : "vampir değil."} Bu bilgi yalnızca sana gösterilir.</div>}
        {me.role === "VAMPIRE" && <div className="note">Vampir takım arkadaşların sağ panelde işaretli görünür. İşaretler yalnızca vampirlere açıktır.</div>}
        {me.garlic > 0 && <div className="garlic-inventory"><GarlicArtwork shield />Envanterinde {me.garlic} sarımsak var; saldırı hedefi olursan otomatik tüketilir.</div>}
        {room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" onClick={() => void act("end-night")}>GECEYİ BİTİR</button></div>}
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
      const killed = room.nightResult?.killedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean) ?? [];
      const awardNames = room.nightResult?.awardedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name).filter(Boolean);
      return <>
        <span className="eyebrow">GECE {room.night} SONUCU</span><h2>{killed.length ? `${killed.join(", ")} gece elendi.` : "Bu gece kimse ölmedi."}</h2>
        {killed.length > 0 && <div className="result-art-row"><span className="fx-pop"><PixelImg name="avatarOlum" scale={1} alt="Ölüm işareti" /></span><span>Gece elenmesi herkese açıklandı.</span></div>}
        {room.nightResult?.saved && <div className="result-box fx-glow">Doktorun koruması saldırıyı engelledi.</div>}
        {room.nightResult?.garlicSaved && <div className="result-art-row fx-glow"><PixelImg name="avatarSarimsakKorumasi" scale={1} alt="Sarımsak koruması" /><span>Bir köylünün sarımsağı saldırıyı engelledi.</span></div>}
        {!room.nightResult?.attackAgreed && <p>Vampirler ortak bir hedefte anlaşamadı.</p>}
        {awardNames?.length ? <div className="result-box">Hasat birincisi: {awardNames.join(", ")} · {room.settings.reward === "garlic" ? "sonraki gece sarımsak koruması kazandı." : "sonraki oylama için +1 oy ağırlığı kazandı."}</div> : null}
        {room.winner ? <div className="result-box">{winnerName}</div> : room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" onClick={() => void act("start-vote")}>GÜNDÜZ OYLAMASINA GEÇ</button></div>}
      </>;
    }
    if (room.phase === "VOTING") {
      const result = room.voteResult;
      const eliminated = result?.eliminatedPlayerId && room.players.find((player) => player.id === result.eliminatedPlayerId);
      return <>
        <span className="eyebrow">GÜNDÜZ · {alivePlayers.length} OYUNCU</span><h2>{result ? (eliminated ? `${eliminated.name} köyden kovuldu.` : "Oylama berabere; kimse elenmedi.") : "Kimi köyden kovuyorsun?"}</h2>
        <p>{result ? "Oylar açıklandı. Kurucu yeni geceyi başlatabilir." : me.alive ? (room.hasVoted ? "Oyun kaydedildi. Herkes oy verince sonuç açıklanacak." : "Yandaki yaşayan oyunculardan birine dokunarak oyunu ver.") : "Elendiğin için oy kullanamazsın."}</p>
        {me.role === "MAYOR" && <div className="night-action-art"><PixelImg name="avatarVali" scale={1} alt="" /><span>Muhtar olarak oyun iki oy ağırlığında.</span></div>}
        {result && <div className="vote-list">{Object.entries(result.counts).map(([id, count]) => <span className="vote-pill" key={id}>{room.players.find((player) => player.id === id)?.name}: {count}</span>)}</div>}
        {result && room.winner && <div className="result-box">{winnerName}</div>}
        {result && room.isHost && !room.winner && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-small" onClick={() => void act("next-night")}>GECE {room.night + 1}&apos;E GEÇ</button></div>}
        {!result && room.isHost && <div className="room-actions" style={{ padding: "14px 0 0", border: 0 }}><button className="button button-secondary button-small" onClick={() => void act("finish-vote")}>OYLAMAYI BİTİR</button></div>}
      </>;
    }
    return <>
      <span className="eyebrow">OYUN BİTTİ</span><h2>{winnerName}</h2>
      <div className="game-over-art fx-pop"><PixelImg name={room.winner === "VAMPIRES" ? "kartVampir" : room.winner === "JESTER" ? "kartSoytari" : "kartKoylu"} scale={1} alt="Kazanan tarafın rol kartı" /></div>
      <p>Roller açığa çıktı. Oda koduyla yeni bir oyun kurabilirsiniz.</p>
      <div className="vote-list">{room.players.map((player) => <span className="vote-pill" key={player.id}>{player.name}: {player.role}</span>)}</div>
    </>;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span><strong>VAMPİR KÖYLÜ</strong></div>
        <div className="topbar-room-actions">
          <NarratorControl room={room} />
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          {room.isHost && <button className="button button-secondary button-small" onClick={() => void closeRoom()}>ODAYI KAPAT</button>}
          <button className="button button-secondary button-small" onClick={leave}>ODADAN AYRIL</button>
        </div>
      </header>
      <div className="main-wrap">
        <DayNightScene
          scene={scene}
          sound={false}
          className="room-scene"
          style={{ height: 150, aspectRatio: "16 / 5" }}
        />
        <div className="lobby-header">
          <div><span className="eyebrow">KÖY ODASI</span><div className="room-code">{room.code}</div></div>
          <button className="button button-secondary button-small" onClick={() => void share()}>{copied ? "BAĞLANTI KOPYALANDI" : "DAVET LİNKİNİ KOPYALA"}</button>
        </div>
        <div className="room-layout">
          <div className="room-content panel">
            <div className="status-row"><span className="status-name">MEVCUT FAZ</span><span className="status-value">{title.toLocaleUpperCase("tr")}</span></div>
            <section className="phase-card">
              <div className="panel-heading"><span className="tag">{room.phase === "GAME_OVER" ? (me.role ?? "OYUNCU") : "OYUNCU"}</span>{room.isHost && <span className="mini-label">ODA KURUCUSU</span>}</div>
              {phaseContent()}
              {error && <div className="toast">{error}</div>}
            </section>
            {room.phase === "GAME_OVER" && <div className="phase-card" style={{ borderTop: "1px solid var(--line)" }}><div className="vote-list">{room.players.map((player) => <span className="vote-pill" key={player.id}>{player.name}: {player.role}</span>)}</div></div>}
          </div>
          <aside className="players-panel panel">
            <div className="players-panel-title"><span>KÖY SAKİNLERİ</span><span>{alivePlayers.length}/{room.players.length}</span></div>
            <div className="players-list">
              {room.players.map((player) => {
                const count = room.vampireTargetCounts[player.id] ?? 0;
                const isVampireTeammate = me.role === "VAMPIRE" && player.role === "VAMPIRE" && player.id !== me.id;
                const selected = room.phase === "NIGHT" && me.role === "WITCH"
                  ? player.id === (witchMode === "heal" ? room.witchHealTarget : room.witchPoisonTarget)
                  : room.phase === "NIGHT" ? player.id === currentTarget
                    : room.phase === "VOTING" && player.id === room.myVoteTarget;
                const actionable = canTarget(player) &&
                  (room.phase === "NIGHT" || (room.phase === "VOTING" && !room.voteResult && me.alive) || room.phase === "HUNTER_CHOICE");
                const detail = player.id === me.id ? "SEN"
                  : isVampireTeammate ? "VAMPİR TAKIMI"
                    : player.alive ? "KÖY SAKİNİ" : "ELENDİ";
                let mark = isVampireTeammate ? "🦇" : "";
                if (room.phase === "NIGHT" && me.role === "VAMPIRE" && count > 0) mark = count > 1 ? `🦇×${count}` : "🦇";
                if (room.phase === "NIGHT" && selected) mark = me.role === "DOCTOR" ? "✚" : me.role === "SEER" ? "◉" : me.role === "WITCH" ? (witchMode === "heal" ? "+" : "☠") : "🦇";
                if (room.phase === "VOTING" && selected) mark = "✓";
                if (room.phase === "HUNTER_CHOICE" && selected) mark = "✦";
                const publicDeath = room.phase === "DAY_RESULT" && room.nightResult?.killedPlayerIds.includes(player.id) === true;
                return <PlayerCard key={player.id} player={player} selected={selected} mark={mark} detail={detail} publicDeath={publicDeath} onClick={actionable
                  ? () => choosePlayer(player.id)
                  : undefined} />;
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
