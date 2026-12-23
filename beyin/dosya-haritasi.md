# Dosya Haritası

Kök: `Vampir Köylü\`

## Üç ana klasör

| Yol | Ne işe yarar |
| --- | --- |
| `VampirKoylu\` | Asıl Next.js uygulaması (git deposu burada) |
| `vk-kit\` | Görsel/animasyon/ses paketi. Kopyalanacak bileşenler ve sesler. |
| `Vampir köylü görseller\` | Ham pixel-art PNG kaynakları (Türkçe karakterli dosya adları) |

Taranmayan klasörler (üretilen veya büyük): `VampirKoylu\node_modules`, `VampirKoylu\.next`, `VampirKoylu\test-results`, `VampirKoylu\.git`.

## `VampirKoylu\` kök dosyaları

- `README.md`: kurulum, oyun akışı, Supabase/Vercel adımları.
- `AGENT_MEMORY.md`: bu klasöre yönlendirir.
- `scripts/gorsel-uret.py`: mevsim, boya ve süs görsellerini üretir.
- `package.json`: scriptler: `dev`, `build`, `lint`, `test:e2e`.
- `vercel.json`: günlük cron (`0 3 * * *`).
- `next.config.ts`, `tailwind.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `.eslintrc.json`: derleme ayarları.
- `playwright.config.ts`: e2e ayarları.
- `.env.example`: değişken şablonu. `.env.local` gerçek anahtarlar içerir, okunmaz ve paylaşılmaz.
- `supabase\migrations\20261201200000_create_vampir_koylu_schema.sql`: şema, RLS, temizlik fonksiyonu.

## `VampirKoylu\src\`

- `app/page.tsx`: ana ekran. En büyük dosya (~65 KB), oyun arayüzünün çoğu burada.
- `app/layout.tsx`: kök düzen. Stiller: `app/globals.css` (temel, köy, sürgün), `app/room.css` (giriş ve oda yerleşimi), `app/field.css` (tarla oyunu).
- `app/api/game/route.ts`: oyun HTTP uç noktası.
- `app/api/cron/cleanup/route.ts`: `CRON_SECRET` ile korunan temizlik.
- `app/fonts/`: Pixelify Sans ve Nunito dosyaları, lisanslarıyla.
- `app/manifest.ts`: ana ekrana ekleme bilgisi.
- `lib/game.ts`: oyun kuralları (~34 KB). Ana iş mantığı.
- `lib/game-service.ts`: servis katmanı, HTTP arayüzünü korur.
- `lib/game-repository.ts`: veri erişimi, bellek içi ve Supabase adaptörleri.
- `lib/game-constants.ts`: sabitler.
- `lib/farm-config.ts`, `lib/night-games.ts`: gece tarla oyunlarının sınırları, zamanlaması ve puanı.
- `lib/game-assets.ts`: görsel adları ve yolları (`public/game/`).
- `lib/season.ts`: takvime bağlı mevsim ve hava.
- `lib/house-cosmetics.ts`, `lib/progress.ts`: ev süsleri, seviye ve istatistik.
- `lib/village-layout.ts`: köydeki evlerin yerleşimi.

## `VampirKoylu\public\`

- `game/`: 31 gerçek PNG, ASCII adlı (`kartKoylu.png`, `koyTarla.png` vb.). Şu an uygulamada kullanılan kopya bu gibi görünüyor (kod taraması yapılmadı).
- `icons/`: uygulama simgeleri.
- `audio/narrator/`: 16 anlatıcı MP3 dosyası.
- `lib/player-avatars.ts`, `lib/player-name.ts`: avatar ve isim yardımcıları.
- `lib/sfx.ts`: sesler (sentez, placeholder).
- `lib/narrator-audio.ts`, `lib/narrator-assets.ts`: anlatıcı MP3 yükleme.
- `lib/supabase-admin.ts` (service-role, sadece sunucu), `lib/supabase-browser.ts` (anon).
- `components/player-art.tsx`: kart, avatar ve ölüm katmanı (~25 KB).
- `components/DayNightScene.tsx`, `FlipCard.tsx`, `pixel-art-image.tsx`: görsel bileşenler.
- `components/InstallApp.tsx`, `AppShell.tsx`, `lib/app-shell.ts`, `public/sw.js`, `public/offline.html`, `app/manifest.ts`: telefona kurulum ve çevrimdışı ekran.
- `components/NightField.tsx`: tarla oyunu ekranı. `components/ResultCards.tsx`: gün sonucu, oylama ve oyun sonu kartları.
- `components/ExileScene.tsx`, `WeatherLayer.tsx`, `HouseDecor.tsx`, `GameSummary.tsx`, `RolePeek.tsx`, `HowToPlay.tsx`, `ProgressPanel.tsx`: sürgün sahnesi, hava, ev süsleri, oyun sonu özeti, rol hatırlatma, kurallar, ilerleme.
- `components/game-fx.css`: efekt stilleri.

## `VampirKoylu\tests\e2e\`

- `rules.spec.ts`: oyun kuralları, tarayıcı açmadan.
- `exile-and-progress.spec.ts`: sürgün sahnesi, ev süsleri, özet ve seviye.
- `voting.spec.ts`: oylama.
- `night-three-game-over.spec.ts`: 3. gece ve oyun sonu.
- `seer-quota.spec.ts`: Gözcü kotası.
- `lobby-customization.spec.ts`: lobi özelleştirme.
- `badges-privacy.spec.ts`: rozet ve gizlilik.
- `farm-layout.spec.ts`, `landscape-layout.spec.ts`: düzen testleri.

## `vk-kit\`

- `README.md`: kurulum notları. Dosyaları `public/game/` ve `src/` altına kopyalama talimatı.
- `public/`: 31 görsel (ASCII adlı) ve ses dosyaları.
- `src/`: `FlipCard`, `DayNightScene`, `CropGrow`, `PixelImg`, `sfx`, `fx-demo` vb.
- Notlar: sprite arka planları silinmiş (şeffaf PNG). Sesler sentezlenmiş placeholder.
