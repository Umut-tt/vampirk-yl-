import type { RoomView, RoundRecord } from "@/lib/game";
import { ROLE_NAMES } from "@/components/player-art";
import type { GameReward } from "@/lib/progress";

const SAVED_BY = { doctor: "doktor kurtardı", witch: "cadının iksiri korudu", garlic: "sarımsağı korudu" } as const;

/** Oyun sonu özeti: her gece ne oldu, gündüz kim kime oy verdi. */
export function GameSummary({ room }: { room: RoomView }) {
  const nameOf = (id: string) => room.players.find((player) => player.id === id)?.name ?? "?";
  const nightLine = (round: RoundRecord) => {
    const parts: string[] = [];
    if (round.attackTargetId) {
      parts.push(round.savedBy
        ? `Vampirler ${nameOf(round.attackTargetId)} için geldi, ${SAVED_BY[round.savedBy]}.`
        : `Vampirler ${nameOf(round.attackTargetId)} oyuncusunu öldürdü.`);
    } else parts.push("Vampirler kimseye saldırmadı.");
    if (round.poisonedId) parts.push(`Cadı ${nameOf(round.poisonedId)} oyuncusunu zehirledi.`);
    return parts.join(" ");
  };
  return <>
    <h3 className="summary-title">Kim kimdi?</h3>
    <div className="vote-list">{room.players.map((player) => <span className="vote-pill" key={player.id}>{player.name}: {player.role ? ROLE_NAMES[player.role] : "?"}</span>)}</div>
    {room.history.length > 0 && <details className="room-settings game-summary" open>
      <summary>Oyunun hikâyesi<span>{room.history.length} gece</span></summary>
      <ol>{room.history.map((round) => <li key={round.night}>
        <strong>Gece {round.night}</strong>
        <p>{nightLine(round)}</p>
        {round.hunterShots.map((shot) => <p key={shot.hunterId}>Avcı {nameOf(shot.hunterId)}, {nameOf(shot.targetId)} oyuncusunu yanında götürdü.</p>)}
        {round.votes && <>
          <p>{round.exiledId ? `Köy ${nameOf(round.exiledId)} oyuncusunu sürgün etti.` : "Oylamada kimse sürgün edilmedi."}</p>
          <ul>{Object.entries(round.votes).map(([voterId, targetId]) => <li key={voterId}>{nameOf(voterId)} → {targetId ? nameOf(targetId) : "çekimser"}</li>)}</ul>
        </>}
      </li>)}</ol>
    </details>}
  </>;
}

export function RewardLine({ reward }: { reward: GameReward }) {
  return <div className="result-box reward-line" role="status">
    <strong>+{reward.xp} puan</strong> {reward.won ? "Kazandın" : "Oynadın"}{reward.survived ? ", hayatta kaldın" : ""}.{" "}
    {reward.leveledUp ? <strong>Seviye {reward.level} oldun, lobide yeni süslere bak!</strong> : `Seviye ${reward.level}`}
  </div>;
}
