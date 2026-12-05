# Teknik Borç ve Açık Sorular

Son güncelleme: 2026-12-05

Durum etiketleri: `[ ]` açık, `[x]` çözüldü, `(doğrulanmadı)` henüz kontrol edilmedi.

## Tutarsızlıklar (dokümanlar arası)

- [ ] **Cron sıklığı:** `README.md` "saat başı" diyor. `vercel.json` ise günlük `0 3 * * *` diyor. Hangisinin doğru olduğu kontrol edilmeli.
- [x] **Asset yolu düzeltmesi (2026-12-05):** İlk değerlendirmem yanlıştı. Aktif görseller `src/lib/game-assets.ts` içindeki `asset()` ile `/game/<ad>.png` olarak çekiliyor ve `PixelImg` bunu kullanıyor. `public/game/` yolu doğru.
- [ ] `src/lib/pixel-assets.ts` (`/assets/...` yolları, boş `public/assets/`) muhtemelen kullanılmıyor. Hiçbir yerde import edilip edilmediği doğrulanmalı. Kullanılmıyorsa silinmeli ya da net biçimde işaretlenmeli.
- [ ] `player-art.tsx` içinde hangi asset kaynağının kullanıldığı (`game-assets` mi `pixel-assets` mi) henüz okunmadı.
- [ ] `public/audio/narrator/` boş (yalnızca `.gitkeep`). Anlatıcı sesleri henüz yok, sistem sessizce atlıyor (README ile uyumlu).
- [ ] **Dosya adları:** Görsel klasöründe Türkçe karakterli adlar var: `ekinBaslangıc.png`, `ekinBüyüme.png`, `ekinToplanmıs.png`. Ana prompt'ta ASCII adlar yazıyor (`ekinBaslangic.png`). Bu, Linux/Vercel'de dosya bulunamamasına yol açabilir (doğrulanmadı).
- [ ] **Ana prompt ile README:** Ana prompt "1. Gece hasat ekme" için ayrı bir ödül sistemi anlatıyor. README ise yalnızca "en yüksek hasat skoru" ödülünden bahsediyor. Kural tek bir kaynakta tutulmalı.

- [ ] **Branch uyuşmazlığı:** Önceki notlarda `feat/fx-integration` yazıyordu. Yeni master prompt'a göre aktif dal `feat/gameplay-polish`, repo `Umut-tt/vampirk-yl-`. `proje-ozeti.md` buna göre düzeltildi. Yerel klon hangi dalda, git ile doğrulanmalı.
- [x] **Gözcü hakkı formülü (2026-12-05 çözüldü: kodda uygulanıyor, gecede en fazla 1 bakış eklendi):** Master prompt, hak sayısını `max(1, floor(oyuncuSayısı/3))` olarak tanımlıyor. Kodda uygulandığı doğrulanmadı.
- [ ] **Gece döngüsü:** Prompt "4. geceden sonra başa döner" diyor ve bunu varsayım olarak işaretliyor. Kod doğrulanmadı.

## Doğrulanmamış / açık

- [ ] Git durumu (uncommitted değişiklikler, aktif dal) kontrol edilmedi.
- [ ] `page.tsx` (~65 KB) ve `game.ts` (~34 KB) henüz satır satır okunmadı. Ayrıntılı akış buna bağlı.
- [ ] Ana prompt'taki "avatar* ikonlarının gizlilik kuralları" kodda uygulanmış mı, test edilmemiş.
- [ ] Ana prompt'taki "CAS 409 hatası oylamada tekrar ediyor" sorunu, tekrar üretilip üretilmediği bilinmiyor.
- [ ] Lobide "her oyuncu farklı karakter" kilitleme kuralı için kod ve test incelenmedi.
- [ ] `.env.local` var; içeriği bilerek okunmadı.

## Öneriler (karar bekliyor)

- [ ] `AGENT_MEMORY.md` boş şablon. İçini bu beyin klasörüne işaret eden kısa bir not ile doldurmak mümkün.
- [ ] `app/fx-demo/` demo sayfası, vk-kit entegrasyonu bitince silinecek.
- [ ] Görseller düşük çözünürlüklü. 32×32 elle yeniden çizim öneriliyor (vk-kit notu).
