"use client";

import { useEffect, useState } from "react";
import type { Role } from "@/lib/game";
import { ROLE_NAMES } from "@/components/player-art";
import { levelFor, readProgress, xpForLevel, type Progress } from "@/lib/progress";

/** Giriş ekranında seviye ve rol istatistikleri. Hiç oyun bitmediyse görünmez. */
export function ProgressPanel() {
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => setProgress(readProgress()), []);
  if (!progress || progress.games === 0) return null;
  const level = levelFor(progress.xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return <section className="panel panel-pad progress-panel">
    <div className="panel-heading"><h2>Seviye {level}</h2><span className="tag">{progress.wins}/{progress.games} galibiyet</span></div>
    <div className="progress-bar" role="progressbar" aria-valuemin={from} aria-valuemax={to} aria-valuenow={progress.xp} aria-label="Sonraki seviye"><span style={{ width: `${((progress.xp - from) / (to - from)) * 100}%` }} /></div>
    <p className="note">Sonraki seviyeye {to - progress.xp} puan. İlerlemen bu cihazda saklanır.</p>
    <div className="vote-list">{(Object.keys(ROLE_NAMES) as Role[]).filter((role) => progress.roles[role]).map((role) => (
      <span className="vote-pill" key={role}>{ROLE_NAMES[role]}: {progress.roles[role]?.wins}/{progress.roles[role]?.games}</span>
    ))}</div>
  </section>;
}
