"use client";

import { useEffect, useRef, useState } from "react";
import type { PlayerView } from "@/lib/game";
import { HouseLayers } from "@/components/HouseDecor";
import { FullBodyCharacter, ROLE_NAMES } from "@/components/player-art";
import { WeatherLayer } from "@/components/WeatherLayer";
import { asset } from "@/lib/game-assets";
import { groundArt, type SeasonInfo } from "@/lib/season";
import { sfx } from "@/lib/sfx";

const VERDICT_AT_MS = 4600;
const SCENE_MS = 7600;

/**
 * Sürgün sahnesi: köylüler meydanda toplanır, sürgün edilen elinde fenerle köy yolundan uzaklaşır,
 * evinin ışığı söner ve kapısı tahtalanır. Sonunda rolü açıklanır (oda ayarı izin veriyorsa). Dokununca geçilir.
 */
export function ExileScene({ exiled, villagers, houseVariant, season, sound, onDone }: {
  exiled: PlayerView;
  villagers: PlayerView[];
  houseVariant: string;
  season: SeasonInfo;
  sound: boolean;
  onDone: () => void;
}) {
  const [verdict, setVerdict] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    if (sound) sfx.play("exile");
    const verdictTimer = window.setTimeout(() => setVerdict(true), VERDICT_AT_MS);
    const doneTimer = window.setTimeout(() => done.current(), SCENE_MS);
    return () => {
      window.clearTimeout(verdictTimer);
      window.clearTimeout(doneTimer);
    };
  }, [sound]);

  return <div className={`exile-scene season-${season.season}`} role="dialog" aria-label={`${exiled.name} köyden sürgün ediliyor`} onClick={onDone}>
    <div className="exile-stage">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="exile-ground" src={asset(groundArt(season.season, true))} alt="" draggable={false} />
      <span className="exile-house">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="village-house-img" src={asset(houseVariant)} alt="" draggable={false} />
        <HouseLayers variant={houseVariant} house={exiled.cosmetics.house} snow={season.season === "kis"} />
        <span className="exile-window" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="exile-boards" src={asset("tahta")} alt="" draggable={false} />
      </span>
      <span className="exile-walker">
        <span className="exile-walker-body">
          <FullBodyCharacter player={exiled} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="exile-lantern" src={asset("fener")} alt="" draggable={false} />
        </span>
      </span>
      <span className="exile-crowd">
        {villagers.map((player) => <span key={player.id}><FullBodyCharacter player={player} /></span>)}
      </span>
      <WeatherLayer weather={season.weather} />
    </div>
    <div className="exile-caption" aria-live="polite">
      <strong>{exiled.name} köyden sürgün edildi</strong>
      <span className={verdict ? "is-open" : ""}>{verdict ? exiled.role ? `Rolü: ${ROLE_NAMES[exiled.role]}` : "Rolü oyun sonuna kadar gizli" : "\u00a0"}</span>
    </div>
    <button type="button" className="button button-secondary button-small exile-skip" onClick={(event) => { event.stopPropagation(); onDone(); }}>Geç</button>
  </div>;
}
