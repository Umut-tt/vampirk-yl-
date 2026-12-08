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
  48,
  48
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
  192,
  288
 ],
 "kartAvci": [
  192,
  288
 ],
 "kartCadi": [
  192,
  288
 ],
 "kartDoktor": [
  192,
  288
 ],
 "kartGozcu": [
  192,
  288
 ],
 "kartKoylu": [
  192,
  288
 ],
 "kartSoytari": [
  192,
  288
 ],
 "kartVali": [
  192,
  288
 ],
 "kartVampir": [
  192,
  288
 ],
 "kotSabah": [
  768,
  432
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
 ],
 "koyluEkinci": [
  96,
  96
 ],
 "evAhsap": [
  40,
  36
 ],
 "evTas": [
  40,
  36
 ],
 "evSiva": [
  40,
  36
 ],
 "evSaman": [
  40,
  36
 ],
 "bahce": [
  44,
  16
 ],
 "mezarTasi": [
  10,
  12
 ],
 "fener": [
  10,
  24
 ],
 "koyZeminGunduz": [
  160,
  100
 ],
 "koyZeminGece": [
  160,
  100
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
