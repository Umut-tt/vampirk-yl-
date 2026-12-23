"use client";

import { useState } from "react";
import type { RoomView } from "@/lib/game";
import { FlipCard } from "@/components/FlipCard";
import { ROLE_BRIEFS, ROLE_NAMES } from "@/components/player-art";

/** Oyun sırasında rolünü yeniden görmek için: kart yine yalnızca basılı tutulunca açılır. */
export function RolePeek({ room, onClose }: { room: RoomView; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const role = room.me.role;
  if (!role) return null;
  const nameOf = (id: string) => room.players.find((player) => player.id === id)?.name ?? "?";
  const team = room.vampireTeamIds ?? [];
  return <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="role-peek panel" role="dialog" aria-modal="true" aria-label="Rolüm">
      <FlipCard role={role} label={ROLE_NAMES[role]} width={170} onHoldChange={setOpen} />
      <div className="role-peek-text">
        {open ? <>
          <strong className="role-brief-name">{ROLE_NAMES[role]}</strong>
          <p>{ROLE_BRIEFS[role].team} {ROLE_BRIEFS[role].night} {ROLE_BRIEFS[role].win}</p>
          {role === "VAMPIRE" && <p>{team.length ? `Takım arkadaşların: ${team.map(nameOf).join(", ")}` : "Tek vampir sensin."}</p>}
          {role === "SEER" && <ul className="seer-notes" aria-label="Gözcü defteri">
            {room.seerNotes?.length
              ? room.seerNotes.map((note) => <li key={note.night}>Gece {note.night}: {nameOf(note.targetId)} {note.vampire ? "VAMPİR" : "vampir değil"}</li>)
              : <li>Henüz kimseye bakmadın.</li>}
          </ul>}
        </> : <p>Telefonunu gizle ve kartı basılı tut. Bıraktığında kart kapanır.</p>}
        <button type="button" className="button button-secondary button-small" onClick={onClose}>Kapat</button>
      </div>
    </section>
  </div>;
}
