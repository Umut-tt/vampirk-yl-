// Köy yerleşimi: her oyuncuya bir ev. Evler meydanın arkasında bir ya da iki sıra halinde dizilir,
// gündüz oylamasında karakterler öndeki meydanda toplanır.
// Tüm değerler köy alanının yüzdesidir (x ve px genişliğe, y ve py yüksekliğe göre).

export const HOUSE_VARIANTS = ["evAhsap", "evTas", "evSiva", "evSaman"] as const;

export type VillageSlot = {
  /** Kapının orta noktası (köy alanı genişliğinin yüzdesi). */
  x: number;
  /** Kapı eşiği (köy alanı yüksekliğinin yüzdesi). */
  y: number;
  /** Ev genişliği, alan genişliğinin yüzdesi olarak. */
  w: number;
  /** Ev genişliği için yükseklikten gelen sınır (alan yüksekliğinin yüzdesi). */
  wByHeight: number;
  /** 0 ön sıra, 1 arka sıra. */
  row: 0 | 1;
  /** Meydanda durduğu yer. */
  px: number;
  py: number;
  variant: (typeof HOUSE_VARIANTS)[number];
};

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

export function villageLayout(count: number): VillageSlot[] {
  const n = Math.max(1, count);
  const twoRows = n > 5;
  const front = twoRows ? Math.ceil(n / 2) : n;
  const back = n - front;
  // Ön sıra en geniş sıradır; arka sıra yarım ev kaydırılır, aralardan görünür.
  const slot = 92 / (front + (back ? 0.5 : 0));
  const w = Math.min(20, slot * 0.7);
  const doorFront = twoRows ? 67 : 58;
  const doorBack = 34;
  const rowHeight = twoRows ? 28 : 40;
  // Komşu evlerin sakinleri meydanda yan yana yığılmasın diye sıra atlanır; adım kişi sayısıyla ortak bölen
  // taşımamalı, yoksa herkes aynı noktaya düşer.
  const step = [7, 5, 3, 1].find((candidate) => gcd(candidate, n) === 1) ?? 1;
  const slots: VillageSlot[] = [];
  for (let i = 0; i < n; i += 1) {
    const isBack = i >= front;
    const k = isBack ? i - front : i;
    const x = 4 + slot * (k + 0.5) + (isBack ? slot * 0.5 : 0) + (back ? 0 : (92 - slot * front) / 2);
    // Meydan: karakterler tek yay boyunca, sıra sıra öne-arkaya kaydırılarak dizilir.
    const order = (i * step) % n;
    const tt = n === 1 ? 0.5 : order / (n - 1);
    slots.push({
      x,
      y: isBack ? doorBack : doorFront,
      w: isBack ? w * 0.86 : w,
      // Ev görselleri 3:4; yükseklik sıranın yüksekliğine sığsın.
      wByHeight: rowHeight * 0.75 * (isBack ? 0.86 : 1),
      row: isBack ? 1 : 0,
      px: 14 + tt * 72,
      // Kalabalıkta iki sıra: biri biraz önde, biri biraz arkada, adlar üst üste binmesin.
      py: n > 6 ? (order % 2 === 0 ? 83 : 93) - Math.sin(tt * Math.PI) * 3 : 90 - Math.sin(tt * Math.PI) * 5,
      variant: HOUSE_VARIANTS[(i * 3 + (isBack ? 1 : 0)) % HOUSE_VARIANTS.length],
    });
  }
  return slots;
}
