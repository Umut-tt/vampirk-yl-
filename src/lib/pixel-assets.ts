import type { Cosmetics, Role } from "@/lib/game";

export const PIXEL_ASSETS = {
  cards: {
    back: "cards/role-back.png",
    roles: {
      VILLAGER: "cards/villager.png",
      VAMPIRE: "cards/vampire.png",
      DOCTOR: "cards/doctor.png",
      SEER: "cards/seer.png",
      JESTER: "cards/jester.png",
      HUNTER: "cards/hunter.png",
      WITCH: "cards/witch.png",
      MAYOR: "cards/mayor.png",
    } satisfies Record<Role, string>,
  },
  avatars: {
    default: "avatars/villager-01.png",
  },
  death: {
    overlay: "death/death-overlay.png",
    ghost: "death/ghost.png",
    grave: "death/grave.png",
  },
  scenes: {
    day: {
      village: "scenes/day/village-background.png",
    },
    night: {
      village: "scenes/night/village-background.png",
      farm: "scenes/night/farm-background.png",
      farmer: "scenes/night/farmer.png",
      crop: "scenes/night/crop.png",
    },
  },
  items: {
    garlic: "items/garlic.png",
    garlicShield: "items/garlic-shield.png",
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

export function pixelAssetUrl(asset: string): string {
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
