import type { Cosmetics, Role } from "@/lib/game";

export const PIXEL_ASSETS = {
  cards: {
    back: "/game/kartArka.png",
    roles: {
      VILLAGER: "/game/kartKoylu.png",
      VAMPIRE: "/game/kartVampir.png",
      DOCTOR: "/game/kartDoktor.png",
      SEER: "/game/kartGozcu.png",
      JESTER: "/game/kartSoytari.png",
      HUNTER: "/game/kartAvci.png",
      WITCH: "/game/kartCadi.png",
      MAYOR: "/game/kartVali.png",
    } satisfies Record<Role, string>,
  },
  avatars: {
    default: "avatars/villager-01.png",
  },
  death: {
    overlay: "/game/avatarOlum.png",
    ghost: "death/ghost.png",
    grave: "death/grave.png",
  },
  scenes: {
    day: {
      village: "/game/kotSabah.png",
    },
    night: {
      village: "/game/koyAksam.png",
      farm: "/game/koyTarla.png",
      farmer: "scenes/night/farmer.png",
      crop: "/game/ekinFinal.png",
    },
  },
  items: {
    garlic: "/game/avatarSarimsakKorumasi.png",
    garlicShield: "/game/avatarSarimsakKorumasi.png",
  },
  cosmetics: {
    outfit: "cosmetics/outfits",
    hat: "cosmetics/hats",
    accessory: "cosmetics/accessories",
  },
} as const;

export type CosmeticSlot = "outfit" | "hat" | "accessory";

export interface CosmeticRenderLayer {
  slot: CosmeticSlot;
  src: string;
  zIndex: number;
}

const SAFE_ASSET_ID = /^[a-zA-Z0-9_-]+$/;

// "/game/..." ile başlayan yollar public/game altındaki gerçek PNG'lerdir ve olduğu gibi döner.
// Diğerleri henüz çizilmemiş isteğe bağlı görsellerdir (public/assets/...); yoksa bileşen fallback'e düşer.
export function pixelAssetUrl(asset: string): string {
  if (asset.startsWith("/game/")) return asset;
  return `/assets/${asset.replace(/^\/+/, "")}`;
}

export function roleCardAsset(role: Role): string {
  return pixelAssetUrl(PIXEL_ASSETS.cards.roles[role]);
}

export function avatarAsset(avatar?: string | null): string {
  const assetId = avatar && SAFE_ASSET_ID.test(avatar) ? avatar : "villager-01";
  return pixelAssetUrl(`avatars/${assetId}.png`);
}

export function cosmeticLayers(cosmetics: Cosmetics): CosmeticRenderLayer[] {
  const slots: { slot: CosmeticSlot; value: string | null | undefined; zIndex: number }[] = [
    { slot: "outfit", value: cosmetics.layers?.outfit ?? cosmetics.outfit, zIndex: 2 },
    { slot: "hat", value: cosmetics.layers?.hat ?? cosmetics.hat, zIndex: 3 },
    { slot: "accessory", value: cosmetics.layers?.accessory ?? cosmetics.accessory, zIndex: 4 },
  ];

  return slots.flatMap(({ slot, value, zIndex }) => {
    if (!value || value === "village" || !SAFE_ASSET_ID.test(value)) return [];
    return [{
      slot,
      src: pixelAssetUrl(`${PIXEL_ASSETS.cosmetics[slot]}/${value}.png`),
      zIndex,
    }];
  });
}
