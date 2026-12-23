# Proje Özeti

Son güncelleme: 2026-12-05 (ilk tarama)

## Ürün

- Aynı masada, fiziksel olarak toplanan arkadaş grubu için sosyal çıkarım oyunu ("Vampir Köylü" / "Gece nöbeti").
- Gündüz yüz yüze tartışma ve oylama. Gece her oyuncu kendi cihazında gizli aksiyon alır.
- Kapsam: yalnızca masa/lokal grup deneyimi. Online multiplayer şimdilik kapsam dışı.
- Görsel hedef: karanlık-mistik, koyu mor ve bordo tonlarında pixel-art. Pikseller keskin kalmalı (`image-rendering: pixelated`).

## Teknoloji

- Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS 3.
- Supabase (PostgreSQL) + RLS. Oyun tablolarına anon/authenticated için hiçbir izin verilmez; yalnızca service-role API sunucusunda kullanılır.
- CAS sürüm kontrolü (çakışmada 409) ve oyuncu token'ları için SHA-256 özeti.
- Vercel dağıtımı. `vercel.json` içinde günlük cron: `/api/cron/cleanup`, `0 3 * * *`.
- Test: Playwright (`tests/e2e/`, 7 spec dosyası).
- Supabase anahtarı yoksa bellek içi adaptör çalışır.

## Oyun akışı

`LOBBY → ROLE_REVEAL → NIGHT → DAY_RESULT → VOTING`

- Roller: Köylü, Vampir, Doktor; lobide açılan Gözcü, Soytarı, Avcı, Cadı, Muhtar. Hepsi ücretsiz.
- Gece mini oyunu: gecenin içinde 15, 22 ya da 32 sn; ekip sulama, kunduz kovma, kaydırarak biçme.
- Gün sonu ve oylama sunucuda hesaplanır.

## Repo ve yayın

- GitHub: `Umut-tt/vampirk-yl-`. Çalışma dalı: `feat/gameplay-polish`. `main`'e doğrudan push yok.
- Vercel önizleme bağlantısı (dal): https://vampirk-yl-git-feat-gameplay-polish-umku.vercel.app
- Veritabanı: Supabase (PostgreSQL). Migration: `supabase/migrations/20261201200000_create_vampir_koylu_schema.sql`.
- Gerçek anahtarlar `.env*` dosyalarında. Sohbete, commit'e veya bu klasöre asla yazılmaz.

## Çalışma kuralları (master prompt'tan)

- Önce oku, sonra değiştir. Eski "doğrulandı" notları kodla yeniden kontrol edilir.
- DB şeması ve migration'a dokunulmaz. Gerekirse durulup sorulur.
- Yeni oda alanları oda durumu JSON'u üzerinden eklenir.
- Gizli bilgi (rol, gece hedefi, gözcü sonucu ve hakkı, eşya) yalnızca ilgili oyuncunun payload'ında olur. CSS ile gizlemek güvenlik sayılmaz.
- Gece gizli seçimlerinde ses her zaman `sfx.secret()` olur. Rol ve hedefe göre ses, titreşim veya animasyon yok.
- `kill`, `death`, `protect` ses ve efektleri yalnızca herkese açık gündüz sonucunda çalar.
- Oy sayımında mevcut kuraldan fazla bilgi açılmaz.

## Oyun kuralları (prompt'a göre; kodda doğrulanmadı)

- Akış: LOBBY → ROLE_REVEAL → NIGHT → DAY_RESULT → VOTING / HUNTER_CHOICE → GAME_OVER.
- Roller: VAMPIRE, DOCTOR, SEER (gözcü), WITCH (cadı), MAYOR (muhtar/vali, oyu 2 sayılır), avcı, soytarı, köylü.
- Gece mini oyunu (tarla): 1. gece ekilip sulanan yatak sayısı sonraki geceye taşınır (en az 4), 2. gece kovulamayan kunduz bir ekin yer (en az 2 ekin kalır), 3. gece altın rengindeki ekinler biçilir. Art arda ve hızlı isabet daha çok puan getirir; ödül en yüksek puana gider.
- Gözcü hakkı: `max(1, floor(oyuncuSayısı/3))`. Gecede en fazla bir kişiye bakılır.

## Görsel ve arayüz yönü

- 31 görsel `public/game/` altında, ASCII adlarla. AI üretimi, gerçek pixel art değil. Düşük çözünürlük, yumuşak kenar.
- Yaklaşım: `image-rendering: pixelated`, tam sayı ölçek, `PixelImg` bileşeni. Sprite arka planları flood-fill ile silinmiş. Kenarlarda hafif koyu halka kalmış olabilir.
- `vk-kit` projeye entegre edilmiş: `PixelImg`, `FlipCard`, `DayNightScene`, `CropGrow`, `game-fx.css`, `sfx.ts`. Sesler sentetik ve placeholder.
- Tasarım yönü (henüz kodda yok): sahne + ince HUD. Sağda portre şeridi, altta tek satır konuşma bandı. Gece herkes için aynı görünür.
- Köy planı: katmanlı sahne (zemin, ev sprite'ları, ışık katmanı). Dikey telefonda `ceil(n/2)` satır sokak düzeni, 4-12 oyuncu için elle ayarlı tablo.

## Mevcut durum

- Okunan dosyalara göre: lobi, rol kartı, gece/gündüz akışı, Supabase migration, cron temizliği, anlatıcı sesi ve e2e testleri mevcut.
- Ayrıntılı durum ve sorunlar için `teknik-borc.md`.
