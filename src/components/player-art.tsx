"use client";

import { useRef, useState } from "react";
import type { PlayerView, Role } from "@/lib/game";
import { PLAYER_AVATARS } from "@/lib/player-avatars";
import { asset } from "@/lib/game-assets";
import { cosmeticLayers, PIXEL_ASSETS, pixelAssetUrl, roleCardAsset } from "@/lib/pixel-assets";
import { PixelArtImage } from "@/components/pixel-art-image";

export const ROLE_NAMES: Record<Role, string> = {
  VILLAGER: "Köylü",
  VAMPIRE: "Vampir",
  DOCTOR: "Doktor",
  SEER: "Gözcü",
  JESTER: "Soytarı",
  HUNTER: "Avcı",
  WITCH: "Cadı",
  MAYOR: "Muhtar",
};

const ROLE_TASKS: Record<Role, string> = {
  VILLAGER: "Gündüz konuş, vampirleri bul ve köyünü koru.",
  VAMPIRE: "Gece ortak hedef seç; gündüz kimliğini gizle.",
  DOCTOR: "Her gece bir kişiyi koru; aynı kişiyi ardışık gecelerde seçme.",
  SEER: "Gece bir oyuncu seç ve vampir olup olmadığını öğren.",
  JESTER: "Köylüleri gündüz oylamasında seni asmaları için ikna et.",
  HUNTER: "Elendiğinde, son nefesinden önce bir oyuncu daha seç.",
  WITCH: "Bir kez iyileştir veya canlandır; bir kez zehirle.",
  MAYOR: "Köyün geleceği için oyun iki oy ağırlığında.",
};

const PALETTES = [
  ["#e9c891", "#634837", "#334a42", "#bd7560"],
  ["#dfbd8c", "#433f38", "#5a677c", "#c17755"],
  ["#f0c797", "#654b3f", "#817447", "#aa6e66"],
  ["#dfb787", "#4c4148", "#48716a", "#b9814e"],
  ["#eccba0", "#544c3e", "#6a594f", "#b87171"],
];

const AVATAR_PIXELS = [
  [0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 2, 1, 2, 1, 0, 1, 3, 1, 0, 0, 0, 2, 0, 0],
  [1, 1, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1, 0, 1, 3, 1, 0, 0, 1, 2, 1, 0],
  [0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 2, 1, 1, 1, 2, 0, 1, 3, 1, 0, 0, 1, 2, 1, 0],
  [1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 2, 1, 2, 1, 0, 1, 3, 1, 0, 0, 0, 2, 0, 0],
  [0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1, 3, 1, 1, 0, 0, 2, 0, 0],
];

const AVATAR_LABELS = ["Ekinci", "Oduncu", "Gezgin", "Bekçi", "Şifacı"];

function PixelVillager({ avatar, palette, className = "" }: {
  avatar: string;
  palette: number;
  className?: string;
}) {
  const colors = PALETTES[((palette % PALETTES.length) + PALETTES.length) % PALETTES.length];
  const avatarIndex = Math.max(0, PLAYER_AVATARS.findIndex((item) => item === avatar));
  const pixels = AVATAR_PIXELS[avatarIndex] ?? AVATAR_PIXELS[0];

  return (
    <span className={`avatar-placeholder ${className}`.trim()} aria-hidden="true">
      {pixels.map((color, index) => (
        <span key={index} style={{ backgroundColor: color ? colors[color - 1] : "transparent" }} />
      ))}
    </span>
  );
}

export function AvatarPicker({ value, onChange }: { value: string; onChange: (avatar: string) => void }) {
  return (
    <div className="avatar-picker" role="radiogroup" aria-label="Köylü karakterini seç">
      {PLAYER_AVATARS.map((avatar, index) => (
        <button
          key={avatar}
          type="button"
          className={`avatar-option${value === avatar ? " selected" : ""}`}
          role="radio"
          aria-checked={value === avatar}
          onClick={() => onChange(avatar)}
        >
          <span className="avatar-option-sprite">
            <PixelVillager avatar={avatar} palette={index} />
          </span>
          <span>{AVATAR_LABELS[index]}</span>
        </button>
      ))}
    </div>
  );
}

export function VillageCharacters({ resting = false }: { resting?: boolean }) {
  return (
    <div className={`village-npcs${resting ? " resting" : ""}`} aria-hidden="true">
      {PLAYER_AVATARS.slice(1, 4).map((avatar, index) => (
        <span className={`village-npc village-npc-${index + 1}`} key={avatar}>
          <span className="village-npc-sprite">
            <PixelVillager avatar={avatar} palette={index} />
          </span>
          {resting && <span className="village-npc-sleep">Zz</span>}
        </span>
      ))}
    </div>
  );
}

export function PlayerAvatar({
  player,
  effectClass = "",
  actionArt,
  garlic = false,
  mayor = false,
}: {
  player: PlayerView;
  effectClass?: string;
  actionArt?: string;
  garlic?: boolean;
  mayor?: boolean;
}) {
  const layers = cosmeticLayers(player.cosmetics);

  return (
    <span className={`avatar pixel-art-surface${player.alive ? "" : " avatar-dead"}${effectClass ? ` ${effectClass}` : ""}`} aria-hidden="true">
      <PixelVillager avatar={player.cosmetics.avatar} palette={player.cosmetics.palette} />
      {layers.map((layer) => (
        <PixelArtImage
          key={layer.slot}
          src={layer.src}
          alt=""
          className={`avatar-layer avatar-layer-${layer.slot}`}
          fill
          sizes="48px"
          style={{ zIndex: layer.zIndex }}
        />
      ))}
      {!player.alive && <span className="death-art-overlay">
        <PixelArtImage
          src={asset("avatarOlum")}
          alt=""
          className="death-art-image"
          fill
          sizes="48px"
          fallback={<PixelArtImage
            src={pixelAssetUrl(PIXEL_ASSETS.death.overlay)}
            alt=""
            className="death-art-image"
            fill
            sizes="48px"
            fallback={<PixelArtImage
              src={pixelAssetUrl(PIXEL_ASSETS.death.ghost)}
              alt=""
              className="death-art-image"
              fill
              sizes="48px"
              fallback={<span className="death-art-placeholder">✝</span>}
            />}
          />}
        />
      </span>}
      {actionArt && <span className="avatar-action-overlay">
        <PixelArtImage src={asset(actionArt)} alt="" width={16} height={16} fallback={<span>✦</span>} />
      </span>}
      {garlic && <span className="avatar-garlic-overlay">
        <PixelArtImage src={asset("avatarSarimsakKorumasi")} alt="" width={16} height={16} />
      </span>}
      {mayor && <span className="avatar-mayor-overlay">
        <PixelArtImage src={asset("avatarVali")} alt="" width={16} height={16} />
      </span>}
    </span>
  );
}

export function RoleRevealCard({ role, onSeen }: { role: Role; onSeen: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const [seen, setSeen] = useState(false);
  const pressed = useRef(false);
  const markSeen = () => {
    setSeen(true);
    onSeen();
  };

  return (
    <div className="role-reveal-wrap">
      <button
        type="button"
        className={`role-card pixel-art-surface${revealed ? " is-revealed" : ""}`}
        aria-label={revealed ? `${ROLE_NAMES[role]} rolü` : "Rol kartını basılı tutarak aç"}
        aria-pressed={revealed}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pressed.current = true;
          markSeen();
          setRevealed(true);
        }}
        onPointerUp={() => {
          pressed.current = false;
          setRevealed(false);
        }}
        onPointerCancel={() => {
          pressed.current = false;
          setRevealed(false);
        }}
        onPointerLeave={() => {
          if (pressed.current) {
            pressed.current = false;
            setRevealed(false);
          }
        }}
        onClick={(event) => {
          if (event.detail === 0) {
            markSeen();
            setRevealed((value) => !value);
          }
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="role-card-inner">
          <span className="role-card-face role-card-back" aria-hidden={revealed}>
            <PixelArtImage src={pixelAssetUrl(PIXEL_ASSETS.cards.back)} alt="" className="role-card-image" fill sizes="(max-width: 760px) 250px, 310px" />
            <span className="role-card-pixel-mark">✦</span>
            <span className="role-card-small">GİZLİ ROL</span>
            <strong>Basılı tut</strong>
            <span className="role-card-small">Yalnızca sen gör</span>
          </span>
          <span className="role-card-face role-card-front" aria-hidden={!revealed}>
            <PixelArtImage src={roleCardAsset(role)} alt="" className="role-card-image" fill sizes="(max-width: 760px) 250px, 310px" />
            <span className="role-card-small">SENİN GİZLİ ROLÜN</span>
            <strong>{ROLE_NAMES[role]}</strong>
            <span>{ROLE_TASKS[role]}</span>
          </span>
        </span>
      </button>
      <p className="note role-card-hint">{seen ? "Kartı tekrar basılı tutarak yeniden görebilirsin." : "Telefonunu masada gizle ve kartı basılı tut."}</p>
      {seen && <span className="role-card-seen">ROLÜNÜ GÖRDÜN</span>}
    </div>
  );
}

export function VillageScene({ time }: { time: "day" | "night" }) {
  const asset = time === "day" ? PIXEL_ASSETS.scenes.day.village : PIXEL_ASSETS.scenes.night.village;
  return (
    <div className={`village-scene village-scene-${time} pixel-art-surface`} aria-hidden="true">
      <span className="village-scene-placeholder" />
      <PixelArtImage src={pixelAssetUrl(asset)} alt="" className="village-scene-image" fill sizes="(max-width: 760px) 100vw, 700px" />
      <span className="village-scene-label">{time === "day" ? "GÜN DOĞARKEN" : "KÖY UYURKEN"}</span>
    </div>
  );
}

export function GarlicArtwork({ shield = false }: { shield?: boolean }) {
  const asset = shield ? PIXEL_ASSETS.items.garlicShield : PIXEL_ASSETS.items.garlic;
  return (
    <span className={`garlic-art${shield ? " garlic-art-shield" : ""}`} aria-hidden="true">
      <PixelArtImage
        src={pixelAssetUrl(asset)}
        alt=""
        width={32}
        height={32}
        fallback={<span className="garlic-art-placeholder">{shield ? "✦" : "◆"}</span>}
      />
    </span>
  );
}
