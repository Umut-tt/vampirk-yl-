"use client";

import { asset } from "@/lib/game-assets";
import { HOUSE_OPTIONS, HOUSE_SLOTS, type HouseConfig } from "@/lib/house-cosmetics";
import { levelFor, xpForLevel, type Progress } from "@/lib/progress";

const ROOF_ART = [null, "kiremit", "yosun", "mor", "altin"] as const;
const WALL_ART = [null, "kirec", "gok", "gul"] as const;

/** Ev çiziminin üstüne binen duvar boyası, çatı rengi ve kışın kar katmanı. */
export function HouseLayers({ variant, house, snow }: { variant: string; house: HouseConfig; snow: boolean }) {
  const wall = WALL_ART[house.wall];
  const roof = ROOF_ART[house.roof];
  const layers = [wall && `${variant}Duvar_${wall}`, roof && `${variant}Cati_${roof}`, snow && `${variant}Kar`].filter(Boolean) as string[];
  return <>{layers.map((name) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={name} src={asset(name)} alt="" className="village-house-layer" draggable={false} />
  ))}</>;
}

/** Evin önündeki bahçe süsü ve kapı feneri. */
export function HouseOrnaments({ house }: { house: HouseConfig }) {
  const garden = HOUSE_OPTIONS.garden[house.garden]?.art;
  const lamp = HOUSE_OPTIONS.lamp[house.lamp]?.art;
  return <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {garden && <img src={asset(garden)} alt="" className={`village-ornament ornament-${garden}`} draggable={false} />}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {lamp && <img src={asset(lamp)} alt="" className="village-door-lamp" draggable={false} />}
  </>;
}

/** Lobide ev ve pelerin seçimi. Kilitler bu cihazdaki seviyeye göre açılır. */
export function HouseEditor({ house, progress, onChange }: {
  house: HouseConfig;
  progress: Progress;
  onChange: (house: HouseConfig) => void;
}) {
  const level = levelFor(progress.xp);
  const next = xpForLevel(level + 1);
  return <details className="room-settings house-editor">
    <summary>Evim ve pelerinim<span>Seviye {level}</span></summary>
    <div className="house-editor-body">
      <p className="note">Süsler yalnızca görünüştür, oyunda avantaj sağlamaz. Sonraki seviyeye {next - progress.xp} puan kaldı.</p>
      {HOUSE_SLOTS.map((slot) => <div className="house-slot" role="radiogroup" aria-label={slot.name} key={slot.id}>
        <span className="field-label">{slot.name}</span>
        <div className="house-options">
          {HOUSE_OPTIONS[slot.id].map((option, index) => {
            const locked = option.level > level;
            return <button
              key={option.name}
              type="button"
              role="radio"
              aria-checked={house[slot.id] === index}
              className={`house-option${house[slot.id] === index ? " selected" : ""}`}
              disabled={locked}
              onClick={() => onChange({ ...house, [slot.id]: index })}
            >
              {option.color && <span className="house-swatch" style={{ background: option.color }} />}
              {option.name}{locked && <small>Seviye {option.level}</small>}
            </button>;
          })}
        </div>
      </div>)}
    </div>
  </details>;
}
