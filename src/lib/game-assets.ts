// Native piksel boyutlari (olcekleme icin). Dosyalar: public/game/<ad>.png
export const SIZES: Record<string, [number, number]> = {
 "avatarCadi": [
  111,
  157
 ],
 "avatarGozcu": [
  57,
  47
 ],
 "avatarKoru": [
  52,
  57
 ],
 "avatarOldur": [
  47,
  45
 ],
 "avatarOlum": [
  86,
  111
 ],
 "avatarSarimsakKorumasi": [
  62,
  60
 ],
 "avatarVali": [
  148,
  152
 ],
 "ekinAnimasyon": [
  77,
  97
 ],
 "ekinBuyume": [
  55,
  45
 ],
 "ekinBaslangic": [
  57,
  42
 ],
 "ekinFinal": [
  108,
  92
 ],
 "ekinTopla": [
  105,
  100
 ],
 "ekinToplanmis": [
  102,
  62
 ],
 "ekinYetis": [
  62,
  67
 ],
 "kacanKunduz": [
  115,
  92
 ],
 "kartArka": [
  140,
  212
 ],
 "kartAvci": [
  137,
  212
 ],
 "kartCadi": [
  136,
  178
 ],
 "kartDoktor": [
  182,
  212
 ],
 "kartGozcu": [
  141,
  212
 ],
 "kartKoylu": [
  147,
  212
 ],
 "kartSoytari": [
  137,
  212
 ],
 "kartVali": [
  185,
  212
 ],
 "kartVampir": [
  140,
  207
 ],
 "kotSabah": [
  400,
  317
 ],
 "koyAksam": [
  400,
  316
 ],
 "koyTarla": [
  512,
  325
 ],
 "kudnuz": [
  107,
  97
 ],
 "orak": [
  103,
  95
 ],
 "orakAnimasyon": [
  97,
  122
 ],
 "vurulmusKundur": [
  95,
  110
 ]
};

export const asset = (name: string) => `/game/${name}.png`;

const CARD_ALIASES: Record<string, string> = {
  vampir: 'kartVampir', vampire: 'kartVampir',
  koylu: 'kartKoylu', villager: 'kartKoylu',
  doktor: 'kartDoktor', doctor: 'kartDoktor',
  gozcu: 'kartGozcu', seer: 'kartGozcu', watcher: 'kartGozcu',
  cadi: 'kartCadi', witch: 'kartCadi',
  avci: 'kartAvci', hunter: 'kartAvci',
  soytari: 'kartSoytari', jester: 'kartSoytari',
  vali: 'kartVali', mayor: 'kartVali', governor: 'kartVali',
};

/** Rol id'sini (TR/EN) kart gorseline cevirir. Bilinmeyen rol -> koylu. */
export function cardFor(role: string): string {
  const key = role.toLowerCase().replace(/[^a-z]/g, '');
  return CARD_ALIASES[key] ?? 'kartKoylu';
}
