"use client";

import { useRef, useState } from "react";
import type { PlayerView, Role } from "@/lib/game";
import { DEFAULT_AVATAR_CONFIG, defaultAvatarConfig, PLAYER_AVATARS, PLAYER_AVATAR_NAMES, type AvatarConfig, type PlayerAvatarId } from "@/lib/player-avatars";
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
  WITCH: "Bir kez bir oyuncuyu saldırıya karşı koru; bir kez zehirle.",
  MAYOR: "Köyün geleceği için oyun iki oy ağırlığında.",
};

/** Rol kartı açıkken gösterilen üç satır: kimsin, gece ne yaparsın, nasıl kazanırsın. */
export const ROLE_BRIEFS: Record<Role, { team: string; night: string; win: string }> = {
  VILLAGER: { team: "Köy takımındasın.", night: "Gece özel bir görevin yok; tarla oyununu oyna.", win: "Bütün vampirler elenince köy kazanır." },
  VAMPIRE: { team: "Vampir takımındasın.", night: "Diğer vampirlerle aynı kişiyi hedef seç.", win: "Vampirler köylülerle eşit sayıya ulaşınca kazanırsın." },
  DOCTOR: { team: "Köy takımındasın.", night: "Bir kişiyi koru; aynı kişiyi üst üste iki gece seçemezsin.", win: "Bütün vampirler elenince köy kazanır." },
  SEER: { team: "Köy takımındasın.", night: "Bir kişinin vampir olup olmadığına bak; hakkın sınırlı.", win: "Bütün vampirler elenince köy kazanır." },
  JESTER: { team: "Tek başınasın.", night: "Gece özel bir görevin yok.", win: "Gündüz oylamasında asılırsan tek başına kazanırsın." },
  HUNTER: { team: "Köy takımındasın.", night: "Gece özel bir görevin yok.", win: "Elenirsen bir kişiyi yanında götürürsün. Vampirler bitince köy kazanır." },
  WITCH: { team: "Köy takımındasın.", night: "Oyunda bir kez koruma iksiri, bir kez zehir kullanabilirsin.", win: "Bütün vampirler elenince köy kazanır." },
  MAYOR: { team: "Köy takımındasın.", night: "Gece özel bir görevin yok.", win: "Gündüz oyun iki sayılır. Vampirler bitince köy kazanır." },
};

type HatStyle = "wide" | "hood" | "helmet" | "cap" | "wrap" | "round" | "mine" | "baker" | "fisher" | "beret" | "lamp" | "square";
type HandProp = "grain" | "axe" | "pack" | "lantern" | "staff" | "hammer" | "crook" | "sack" | "pick" | "bread" | "bow" | "fish" | "herbs" | "thread" | "oil" | "book";

interface CharacterDesign {
  skin: string;
  hair: string;
  shirt: string;
  coat: string;
  pants: string;
  boots: string;
  hat: string;
  hatStyle: HatStyle;
  prop: HandProp;
}

const CHARACTER_DESIGNS: Record<PlayerAvatarId, CharacterDesign> = {
  "villager-01": { skin: "#e8bb91", hair: "#57352d", shirt: "#687445", coat: "#91763d", pants: "#554236", boots: "#33251f", hat: "#bd9650", hatStyle: "wide", prop: "grain" },
  "villager-02": { skin: "#d8a980", hair: "#382b28", shirt: "#635247", coat: "#756044", pants: "#3d3431", boots: "#292326", hat: "#62523d", hatStyle: "hood", prop: "axe" },
  "villager-03": { skin: "#edc59d", hair: "#5e4035", shirt: "#485267", coat: "#713d56", pants: "#40354b", boots: "#29222e", hat: "#a37b65", hatStyle: "hood", prop: "pack" },
  "villager-04": { skin: "#e1b58b", hair: "#403232", shirt: "#435d58", coat: "#73354b", pants: "#343641", boots: "#26242b", hat: "#92939a", hatStyle: "helmet", prop: "lantern" },
  "villager-05": { skin: "#f0c7a2", hair: "#704452", shirt: "#694b70", coat: "#833d58", pants: "#49374e", boots: "#30252f", hat: "#b28aa6", hatStyle: "wrap", prop: "staff" },
  "villager-06": { skin: "#dcae84", hair: "#473329", shirt: "#7a493e", coat: "#a46643", pants: "#463b38", boots: "#2b2524", hat: "#81543f", hatStyle: "cap", prop: "hammer" },
  "villager-07": { skin: "#edc39a", hair: "#674633", shirt: "#526644", coat: "#72824c", pants: "#4b4432", boots: "#332a22", hat: "#c5a15e", hatStyle: "round", prop: "crook" },
  "villager-08": { skin: "#dcae8c", hair: "#513d37", shirt: "#6d5268", coat: "#9a5860", pants: "#4d3e48", boots: "#2c242a", hat: "#815d68", hatStyle: "cap", prop: "sack" },
  "villager-09": { skin: "#e2b994", hair: "#343232", shirt: "#4b5657", coat: "#695846", pants: "#36383d", boots: "#272629", hat: "#b48a51", hatStyle: "mine", prop: "pick" },
  "villager-10": { skin: "#edc39c", hair: "#6c4735", shirt: "#8a5942", coat: "#b16e4b", pants: "#5a4938", boots: "#382a24", hat: "#e0d1b3", hatStyle: "baker", prop: "bread" },
  "villager-11": { skin: "#d5a77e", hair: "#3c302c", shirt: "#55634b", coat: "#71414c", pants: "#41413b", boots: "#282526", hat: "#665440", hatStyle: "cap", prop: "bow" },
  "villager-12": { skin: "#e8bd92", hair: "#70513c", shirt: "#456574", coat: "#8c5962", pants: "#39454e", boots: "#29282b", hat: "#527080", hatStyle: "fisher", prop: "fish" },
  "villager-13": { skin: "#e7b891", hair: "#523142", shirt: "#664a5d", coat: "#8c4059", pants: "#4a3449", boots: "#2e222c", hat: "#a76276", hatStyle: "wrap", prop: "herbs" },
  "villager-14": { skin: "#f0caa4", hair: "#694c3b", shirt: "#8a5166", coat: "#b27787", pants: "#51404a", boots: "#332831", hat: "#b2798b", hatStyle: "beret", prop: "thread" },
  "villager-15": { skin: "#d9ad84", hair: "#4b3830", shirt: "#47585d", coat: "#734557", pants: "#393744", boots: "#28252c", hat: "#544151", hatStyle: "lamp", prop: "oil" },
  "villager-16": { skin: "#ebc49e", hair: "#5a4638", shirt: "#5a4b70", coat: "#873f59", pants: "#473e50", boots: "#2c252f", hat: "#9c81a1", hatStyle: "square", prop: "book" },
};

function CharacterSprite({ avatar, config = DEFAULT_AVATAR_CONFIG, fullBody = false, className = "" }: {
  avatar: string;
  config?: AvatarConfig;
  fullBody?: boolean;
  className?: string;
}) {
  const avatarId = PLAYER_AVATARS.find((item) => item === avatar) ?? PLAYER_AVATARS[0];
  // Cizilmis PNG (public/game/karakter/<id>.png) varsa onu goster; yuklenemezse asagidaki SVG'ye dus.
  const [pngFailed, setPngFailed] = useState<string | null>(null);
  if (pngFailed !== avatarId) {
    return (
      <span className={`character-sprite character-sprite-png${fullBody ? " character-sprite-full" : " character-sprite-head"} ${className}`.trim()} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/game/karakter/${avatarId}.png`} alt="" draggable={false} onError={() => setPngFailed(avatarId)} />
      </span>
    );
  }
  const design = CHARACTER_DESIGNS[avatarId];
  const skinColors = ["#f1d0ad", "#e8bb91", "#c98f69", "#875c4b"];
  const hairColors = ["#231f2a", "#57352d", "#a14c54", "#d9b66f", "#754879"];
  const outfitColors = [
    ["#687445", "#91763d"], ["#596277", "#704052"], ["#63364a", "#913e56"],
    ["#436b62", "#538478"], ["#815337", "#b16e4b"], ["#555062", "#886d9b"],
  ];
  const skin = skinColors[config.skin] ?? design.skin;
  const hair = hairColors[config.hairColor] ?? design.hair;
  const [shirt, coat] = outfitColors[config.outfitColor] ?? [design.shirt, design.coat];
  const hood = design.hatStyle === "hood";
  const renderHat = () => {
    if (design.hatStyle === "wide") return <><rect x="2" y="2" width="12" height="2" fill={design.hat} /><rect x="5" y="0" width="6" height="3" fill={design.hat} /><rect x="5" y="2" width="6" height="1" fill="#ead49a" /></>;
    if (design.hatStyle === "helmet" || design.hatStyle === "mine") return <><rect x="4" y="0" width="8" height="3" fill={design.hat} /><rect x="3" y="3" width="10" height="1" fill={design.hat} /><rect x="7" y="1" width="2" height="2" fill={design.coat} />{design.hatStyle === "mine" && <><rect x="7" y="0" width="2" height="1" fill="#f3d37e" /><rect x="7" y="1" width="2" height="1" fill="#f3d37e" /></>}</>;
    if (design.hatStyle === "baker") return <><rect x="5" y="0" width="6" height="2" fill={design.hat} /><rect x="4" y="1" width="8" height="2" fill={design.hat} /><rect x="3" y="3" width="10" height="1" fill={design.hat} /></>;
    if (design.hatStyle === "wrap") return <><rect x="5" y="1" width="6" height="2" fill={design.hat} /><rect x="4" y="3" width="8" height="1" fill={design.hat} /><rect x="7" y="1" width="2" height="1" fill="#e1b8c5" /></>;
    if (design.hatStyle === "square") return <><rect x="4" y="0" width="8" height="2" fill={design.hat} /><rect x="3" y="2" width="10" height="1" fill={design.hat} /><rect x="5" y="1" width="6" height="1" fill="#c8a6e2" /></>;
    if (design.hatStyle === "round") return <><rect x="5" y="0" width="6" height="2" fill={design.hat} /><rect x="4" y="1" width="8" height="2" fill={design.hat} /><rect x="3" y="3" width="10" height="1" fill={design.hat} /></>;
    if (design.hatStyle === "fisher") return <><rect x="5" y="0" width="7" height="2" fill={design.hat} /><rect x="4" y="2" width="9" height="1" fill={design.hat} /><rect x="8" y="0" width="1" height="2" fill="#d9c58a" /></>;
    if (design.hatStyle === "beret") return <><rect x="5" y="1" width="7" height="2" fill={design.hat} /><rect x="4" y="2" width="8" height="1" fill={design.hat} /><rect x="10" y="0" width="2" height="2" fill={design.coat} /></>;
    if (design.hatStyle === "lamp") return <><rect x="4" y="1" width="8" height="2" fill={design.hat} /><rect x="3" y="3" width="10" height="1" fill={design.hat} /><rect x="9" y="0" width="2" height="2" fill="#e8c777" /></>;
    return <><rect x="5" y="1" width="7" height="2" fill={design.hat} /><rect x="4" y="3" width="9" height="1" fill={design.hat} /></>;
  };
  const renderProp = () => {
    if (design.prop === "axe" || design.prop === "pick") return <><rect x="14" y="11" width="1" height="9" fill="#715142" /><rect x="12" y="11" width="3" height="3" fill={design.prop === "axe" ? "#9ba6a2" : "#bcae93"} /><rect x="13" y="10" width="2" height="1" fill="#c3c4b5" /></>;
    if (design.prop === "lantern" || design.prop === "oil") return <><rect x="13" y="11" width="1" height="3" fill="#574538" /><rect x="12" y="14" width="4" height="4" fill="#47352e" /><rect x="13" y="15" width="2" height="2" fill="#edc76f" /><rect x="13" y="18" width="2" height="1" fill="#a45b40" /></>;
    if (design.prop === "staff" || design.prop === "crook") return <><rect x="14" y="7" width="1" height="14" fill="#65442f" /><rect x="13" y="6" width="3" height="2" fill={design.prop === "staff" ? "#c58dda" : "#c3a36a"} /><rect x="14" y="5" width="1" height="2" fill={design.prop === "staff" ? "#dfb9f1" : "#8a6d43"} /></>;
    if (design.prop === "hammer") return <><rect x="14" y="12" width="1" height="8" fill="#71472f" /><rect x="12" y="11" width="4" height="2" fill="#aaa59c" /><rect x="12" y="10" width="2" height="1" fill="#d0c3b2" /></>;
    if (design.prop === "fish") return <><rect x="12" y="13" width="3" height="2" fill="#80a9ac" /><rect x="15" y="13" width="1" height="2" fill="#d3c084" /><rect x="13" y="12" width="1" height="1" fill="#9fc1be" /></>;
    if (design.prop === "herbs" || design.prop === "grain") return <><rect x="13" y="13" width="1" height="6" fill="#77563b" /><rect x="11" y="12" width="2" height="2" fill={design.prop === "grain" ? "#d9bd6c" : "#6e925c"} /><rect x="14" y="11" width="2" height="2" fill={design.prop === "grain" ? "#e4ca79" : "#789d62"} /></>;
    if (design.prop === "bread") return <><rect x="13" y="14" width="3" height="3" fill="#d5a454" /><rect x="14" y="13" width="2" height="1" fill="#efd28a" /><rect x="14" y="15" width="1" height="1" fill="#f4dc9d" /></>;
    if (design.prop === "book") return <><rect x="12" y="14" width="4" height="4" fill="#774258" /><rect x="13" y="15" width="2" height="2" fill="#e2c47d" /><rect x="12" y="14" width="1" height="4" fill="#bd8c57" /></>;
    if (design.prop === "thread") return <><rect x="13" y="13" width="3" height="4" fill="#a45067" /><rect x="14" y="14" width="1" height="2" fill="#edc5d3" /><rect x="13" y="17" width="3" height="1" fill="#d9b677" /></>;
    if (design.prop === "bow") return <><rect x="14" y="10" width="1" height="8" fill="#78543c" /><rect x="13" y="11" width="1" height="1" fill="#c79864" /><rect x="13" y="16" width="1" height="1" fill="#c79864" /></>;
    return <><rect x="12" y="11" width="3" height="5" fill={design.coat} /><rect x="13" y="12" width="1" height="3" fill="#b68b65" /></>;
  };

  return (
    <span className={`character-sprite${fullBody ? " character-sprite-full" : " character-sprite-head"} ${className}`.trim()} aria-hidden="true">
      <svg viewBox={fullBody ? "0 0 16 24" : "2 0 12 12"} role="presentation" shapeRendering="crispEdges" preserveAspectRatio="xMidYMid meet">
        {hood && <><rect x="3" y="2" width="10" height="7" fill={design.coat} /><rect x="4" y="1" width="8" height="2" fill={design.hat} /><rect x="3" y="4" width="2" height="4" fill={design.hat} /><rect x="11" y="4" width="2" height="4" fill={design.hat} /></>}
        <rect x="3" y="10" width="10" height="8" fill="#29202a" />
        <rect x="4" y="11" width="8" height="5" fill={shirt} />
        <rect x="3" y="12" width="2" height="4" fill={coat} />
        <rect x="11" y="12" width="2" height="4" fill={coat} />
        <rect x="4" y="15" width="8" height="2" fill={coat} />
        <rect x="7" y="11" width="2" height="4" fill={shirt} />
        <rect x="4" y="16" width="8" height="6" fill="#29202a" />
        <rect x="5" y="17" width="2" height="4" fill={design.pants} />
        <rect x="9" y="17" width="2" height="4" fill={design.pants} />
        <rect x="4" y="21" width="4" height="2" fill={design.boots} />
        <rect x="9" y="21" width="4" height="2" fill={design.boots} />
        <rect x="2" y="11" width="2" height="5" fill="#29202a" />
        <rect x="12" y="11" width="2" height="5" fill="#29202a" />
        <rect x="3" y="12" width="1" height="3" fill={shirt} />
        <rect x="12" y="12" width="1" height="3" fill={shirt} />
        <rect x="2" y="16" width="2" height="2" fill={skin} />
        <rect x="12" y="16" width="2" height="2" fill={skin} />
        <rect x="4" y="4" width="8" height="7" fill="#29202a" />
        <rect x="5" y="5" width="6" height="5" fill={skin} />
        <rect x="4" y="6" width="1" height="2" fill={skin} />
        <rect x="11" y="6" width="1" height="2" fill={skin} />
        {config.hairStyle !== 1 && <>
          <rect x="5" y={config.hairStyle === 2 ? 3 : 4} width="6" height="2" fill={hair} />
          <rect x="4" y="4" width="2" height={config.hairStyle === 2 ? 5 : 2} fill={hair} />
          <rect x="10" y="4" width="2" height={config.hairStyle === 2 ? 5 : 2} fill={hair} />
          {config.hairStyle === 3 && <><rect x="11" y="3" width="2" height="3" fill={hair} /><rect x="12" y="5" width="1" height="3" fill={hair} /></>}
        </>}
        <rect x="6" y="7" width="1" height="1" fill="#2a1c24" />
        <rect x="9" y="7" width="1" height="1" fill="#2a1c24" />
        <rect x="7" y="9" width="2" height="1" fill="#9e615f" />
        {renderHat()}
        {config.accessory === 1 && <><rect x="5" y="7" width="6" height="2" fill="#2c1e31" /><rect x="6" y="7" width="2" height="1" fill="#d2a0e3" /><rect x="9" y="7" width="1" height="1" fill="#d2a0e3" /></>}
        {config.accessory === 2 && <><rect x="4" y="10" width="8" height="2" fill="#9d334e" /><rect x="8" y="11" width="2" height="3" fill="#bd5367" /></>}
        {config.accessory === 3 && <><rect x="10" y="0" width="2" height="3" fill="#8d4063" /><rect x="11" y="0" width="2" height="2" fill="#c87c8c" /></>}
        {config.accessory === 4 && <><rect x="4" y="3" width="2" height="2" fill="#d48182" /><rect x="5" y="4" width="2" height="1" fill="#e1bb75" /></>}
        {renderProp()}
      </svg>
    </span>
  );
}

export const AVATAR_CONFIG_FIELDS: { key: keyof AvatarConfig; label: string; values: string[] }[] = [
  { key: "skin", label: "Ten", values: ["Açık", "Buğday", "Esmer", "Koyu"] },
  { key: "hairStyle", label: "Saç biçimi", values: ["Kısa", "Açık", "Uzun", "At kuyruğu"] },
  { key: "hairColor", label: "Saç rengi", values: ["Gece", "Kestane", "Kızıl", "Altın", "Mor"] },
  { key: "outfitColor", label: "Kıyafet", values: ["Toprak", "Mavi", "Bordo", "Orman", "Bakır", "Mürdüm"] },
  { key: "accessory", label: "Aksesuar", values: ["Yok", "Maske", "Atkı", "Tüy", "Çiçek"] },
];

export function AvatarConfigEditor({ avatar, name, config, disabled, onChange }: {
  avatar: string;
  name: string;
  config: AvatarConfig;
  disabled?: boolean;
  onChange: (config: AvatarConfig) => void;
}) {
  return (
    <div className="avatar-config-editor" aria-label="Karakter parçaları">
      <div className="avatar-config-preview">
        <span className="avatar-config-sprite"><CharacterSprite avatar={avatar} config={config} fullBody /></span>
        <span><strong>{name}</strong><small>{PLAYER_AVATAR_NAMES[avatar as PlayerAvatarId] ?? "Köylü"}</small></span>
        <button
          type="button"
          className="button button-secondary button-small avatar-config-random"
          disabled={disabled}
          onClick={() => onChange({
            skin: Math.floor(Math.random() * 4),
            hairStyle: Math.floor(Math.random() * 4),
            hairColor: Math.floor(Math.random() * 5),
            outfitColor: Math.floor(Math.random() * 6),
            accessory: Math.floor(Math.random() * 5),
          })}
        >
          Rastgele
        </button>
      </div>
      {AVATAR_CONFIG_FIELDS.map(({ key, label, values }) => (
        <div className="avatar-config-control" key={key}>
          <span className="avatar-config-label">{label}</span>
          <button type="button" aria-label={`${label} önceki`} disabled={disabled} onClick={() => onChange({ ...config, [key]: (config[key] + values.length - 1) % values.length })}>◀</button>
          <strong>{values[config[key]]}</strong>
          <button type="button" aria-label={`${label} sonraki`} disabled={disabled} onClick={() => onChange({ ...config, [key]: (config[key] + 1) % values.length })}>▶</button>
        </div>
      ))}
    </div>
  );
}

export function AvatarPicker({ player, players, disabled, onChange, onRandom }: {
  player: PlayerView;
  players: PlayerView[];
  disabled?: boolean;
  onChange: (avatar: string) => void;
  onRandom: () => void;
}) {
  return (
    <>
    <div className="avatar-picker" role="radiogroup" aria-label="Lobi karakterini seç">
      {PLAYER_AVATARS.map((avatar) => {
        const owner = players.find((other) => other.id !== player.id && other.avatarLocked && other.cosmetics.avatar === avatar);
        const selected = player.cosmetics.avatar === avatar;
        const ownLock = player.avatarLocked && selected;
        const isDisabled = Boolean(owner) || Boolean(disabled) || player.avatarLocked;
        const status = owner ? `${owner.name} kilitledi` : ownLock ? "Sen kilitledin" : selected ? "Seçili · boşta" : "Boşta";
        return (
          <button
            key={avatar}
            type="button"
            className={`avatar-option${selected ? " selected" : ""}${owner ? " unavailable" : ""}${ownLock ? " own-locked" : ""}`}
            role="radio"
            aria-checked={selected}
            aria-label={`${PLAYER_AVATAR_NAMES[avatar]}${owner ? `, ${owner.name} tarafından kilitlendi` : ownLock ? ", senin karakterin" : ", boşta"}`}
            disabled={isDisabled}
            onClick={() => onChange(avatar)}
          >
            <span className="avatar-option-sprite"><CharacterSprite avatar={avatar} config={selected ? player.cosmetics.avatarConfig : defaultAvatarConfig(avatar)} fullBody /></span>
            <strong>{PLAYER_AVATAR_NAMES[avatar]}</strong>
            <small>{status}</small>
          </button>
        );
      })}
    </div>
    <button className="button button-secondary button-small avatar-random" type="button" disabled={disabled || player.avatarLocked} onClick={onRandom}>Rastgele boş karakter</button>
    </>
  );
}

export function VillageCharacters({ players, resting = false }: { players: PlayerView[]; resting?: boolean }) {
  return (
    <div className={`village-npcs${resting ? " resting" : ""}`} role="list" aria-label="Köy sakinleri">
      {players.map((player) => (
        <span className={`village-npc${player.alive ? "" : " dead"}`} key={player.id} role="listitem" aria-label={`${player.name}, ${PLAYER_AVATAR_NAMES[player.cosmetics.avatar as PlayerAvatarId] ?? "Köylü"}`}>
          <span className="village-npc-sprite">
            <CharacterSprite avatar={player.cosmetics.avatar} config={player.cosmetics.avatarConfig} fullBody />
          </span>
          <span className="village-npc-name">{player.name}</span>
          {resting && player.alive && <span className="village-npc-sleep">Zz</span>}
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
  fullBody = false,
}: {
  player: PlayerView;
  effectClass?: string;
  actionArt?: string;
  garlic?: boolean;
  mayor?: boolean;
  /** Köyde kapı önünde duran tam boy karakter. */
  fullBody?: boolean;
}) {
  const layers = fullBody ? [] : cosmeticLayers(player.cosmetics);

  return (
    <span className={`avatar pixel-art-surface${fullBody ? " avatar-full" : ""}${player.alive ? "" : " avatar-dead"}${effectClass ? ` ${effectClass}` : ""}`} aria-hidden="true">
      {player.alive && <CharacterSprite avatar={player.cosmetics.avatar} config={player.cosmetics.avatarConfig ?? DEFAULT_AVATAR_CONFIG} fullBody={fullBody} />}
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
            <span className="role-card-small">Gizli rol</span>
            <strong>Basılı tut</strong>
            <span className="role-card-small">Yalnızca sen gör</span>
          </span>
          <span className="role-card-face role-card-front" aria-hidden={!revealed}>
            <PixelArtImage src={roleCardAsset(role)} alt="" className="role-card-image" fill sizes="(max-width: 760px) 250px, 310px" />
            <span className="role-card-small">Senin gizli rolün</span>
            <strong>{ROLE_NAMES[role]}</strong>
            <span>{ROLE_TASKS[role]}</span>
          </span>
        </span>
      </button>
      <p className="note role-card-hint">{seen ? "Kartı tekrar basılı tutarak yeniden görebilirsin." : "Telefonunu masada gizle ve kartı basılı tut."}</p>
      {seen && <span className="role-card-seen">Rolünü gördün</span>}
    </div>
  );
}

export function VillageScene({ time }: { time: "day" | "night" }) {
  const asset = time === "day" ? PIXEL_ASSETS.scenes.day.village : PIXEL_ASSETS.scenes.night.village;
  return (
    <div className={`village-scene village-scene-${time} pixel-art-surface`} aria-hidden="true">
      <span className="village-scene-placeholder" />
      <PixelArtImage src={pixelAssetUrl(asset)} alt="" className="village-scene-image" fill sizes="(max-width: 760px) 100vw, 700px" />
      <span className="village-scene-label">{time === "day" ? "Gün doğarken" : "Köy uyurken"}</span>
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
