import type { PlayerView, RoomView } from "@/lib/game";
import { asset, cardFor } from "@/lib/game-assets";
import { PlayerAvatar, ROLE_NAMES } from "@/components/player-art";

/** Rol kartının küçük hali. Rol herkese açık değilse kartın arkası görünür. */
export function MiniCard({ player, open, note, winner = false }: { player: PlayerView; open: boolean; note?: string; winner?: boolean }) {
  const role = open ? player.role : null;
  return <figure className={`mini-card${winner ? " is-winner" : ""}${player.alive ? "" : " is-out"}`}>
    <span className="mini-card-face">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(role ? cardFor(role) : "kartArka")} alt={role ? ROLE_NAMES[role] : "Rolü gizli"} draggable={false} />
      {role && <span className="mini-card-role" aria-hidden="true">{ROLE_NAMES[role]}</span>}
    </span>
    <figcaption><strong>{player.name}</strong>{role && <span className="mini-card-name">{ROLE_NAMES[role]}</span>}{note && <small>{note}</small>}</figcaption>
  </figure>;
}

/** Gece ölenlerin ya da sürgün edilenin kartı; roller ancak oda ayarı izin veriyorsa açılır. */
export function ResultCards({ room, ids }: { room: RoomView; ids: string[] }) {
  if (!ids.length) return null;
  const reveal = room.settings.revealRoles;
  return <div className="result-cards">{ids.map((id) => {
    const player = room.players.find((item) => item.id === id);
    if (!player) return null;
    const open = reveal === "all" || (reveal === "exile" && player.exit === "exiled");
    return <MiniCard key={id} player={player} open={open} note={open ? undefined : "Rolü gizli"} />;
  })}</div>;
}

/** Gecenin en iyi üç çiftçisi ve kazandıkları ödül. */
export function FarmRanking({ room, summary }: { room: RoomView; summary: string }) {
  const ranking = room.nightResult?.farmRanking ?? [];
  const awarded = room.nightResult?.awardedPlayerIds ?? [];
  if (!ranking.length && !summary) return null;
  return <section className="farm-ranking" aria-label="Tarla sonucu">
    <h3>Gecenin çiftçileri</h3>
    {summary && <p>{summary}</p>}
    {ranking.length > 0 && <ol>{ranking.map((item, index) => {
      const player = room.players.find((candidate) => candidate.id === item.id);
      return player && <li key={item.id}>
        <span className="farm-rank">{index + 1}</span>
        <PlayerAvatar player={{ ...player, alive: true }} />
        <strong>{player.name}</strong>
        <span>{item.points} puan</span>
        {awarded.includes(item.id) && <span className="farm-award">{room.settings.reward === "garlic" ? "Sarımsak kazandı" : "+1 oy kazandı"}</span>}
      </li>;
    })}</ol>}
  </section>;
}

/** Oy dağılımı: en çok oy alandan başlayan çubuklar. */
export function VoteBars({ room }: { room: RoomView }) {
  const result = room.voteResult;
  if (!result) return null;
  const rows = Object.entries(result.counts).sort((left, right) => right[1] - left[1]);
  const max = Math.max(1, ...rows.map((row) => row[1]));
  return <div className="vote-bars" aria-label="Oy dağılımı">
    {rows.map(([id, count]) => <div className={`vote-bar${id === result.eliminatedPlayerId ? " is-exiled" : ""}`} key={id}>
      <span className="vote-bar-name">{room.players.find((player) => player.id === id)?.name}</span>
      <span className="vote-bar-track" aria-hidden="true"><span style={{ width: `${(count / max) * 100}%` }} /></span>
      <strong>{count}</strong>
    </div>)}
    {Boolean(result.abstained) && <p className="note">{result.abstained} kişi çekimser kaldı.</p>}
  </div>;
}

/** Oyun sonu: herkesin kartı açılır, kazanan taraf önde dizilir. */
export function RoleGallery({ room }: { room: RoomView }) {
  const won = (player: PlayerView) => room.winner === "VAMPIRES" ? player.role === "VAMPIRE"
    : room.winner === "JESTER" ? player.role === "JESTER"
      : player.role !== "VAMPIRE" && player.role !== "JESTER";
  const outcome = (player: PlayerView) => player.exit === "killed" ? "Gece öldü" : player.exit === "exiled" ? "Sürgün edildi" : player.exit === "left" ? "Masadan ayrıldı" : "Hayatta";
  const sorted = [...room.players].sort((left, right) => Number(won(right)) - Number(won(left)));
  return <div className="role-gallery" aria-label="Kim kimdi?">
    {sorted.map((player) => <MiniCard key={player.id} player={player} open note={outcome(player)} winner={won(player)} />)}
  </div>;
}
