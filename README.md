# Vampir Köylü — Gece nöbeti

Mobil öncelikli, aynı masada oynanan sosyal çıkarım oyunu. Next.js App Router, TypeScript ve Tailwind CSS kullanır.

## Çalıştırma

```bash
npm install
npm run dev
```

Geliştirme sunucusu `0.0.0.0:3000` üzerinde dinler; aynı yerel ağdaki telefonlardan bilgisayarın LAN adresiyle erişilebilir. Oda oluşturun, 4 haneli kodu veya QR davetini paylaşın, oyuncular katıldıktan sonra kurucu oyunu başlatsın.

## Oyun akışı

- Akış `LOBBY → ROLE_REVEAL → NIGHT → DAY_RESULT → VOTING` şeklindedir. Her oyuncu yalnızca kendi pixel-art rol kartını basılı tutarak açar; tüm oyuncular hazır olunca veya kurucu ilerletince gece başlar.
- Bütün roller ücretsizdir: Köylü, Vampir, Doktor ve lobide açılan ekstra roller Gözcü, Soytarı, Avcı, Cadı, Muhtar. Oyunda ücretli özellik ya da reklam yoktur.
- Gece turunda (30, 45 ya da 60 saniye) herkes aynı tarla oyununu oynar: ilk gece ekip sulama, ikinci gece kunduz kovma, üçüncü gece kaydırarak biçme (`src/lib/night-games.ts`, `src/components/NightField.tsx`). Rol seçimi köydeki evlere dokunarak yapılır. Vampirlerden seçim yapanların aynı hedefte anlaşması gerekir; hiç seçim yapmayan vampir saldırıyı engellemez.
- İki doktor varsa ayrı ayrı korurlar. Doktor aynı kişiyi ardışık gecelerde koruyamaz. Gözcü gecede en fazla bir kişiye bakar; toplam hakkı `max(1, floor(oyuncu/3))` olur ve sonucu yalnızca kendi ekranında görür. Gündüz oylamasında Soytarı sürgün edilirse tek başına kazanır, Avcı elenince ek hedef seçer, Cadı oyun başına bir kez yaşayan bir oyuncuyu o gecenin saldırısına karşı koruyabilir (saldırı olmasa da hak harcanır, ölüler diriltilemez) ve bir kez zehirleme yapabilir, Muhtarın oyu iki sayılır.
- İkinci ve üçüncü gecenin en yüksek puanını alan oyuncu beraberlik halinde de ödül kazanır: sonraki gece için tek kullanımlık sarımsak veya bir sonraki oylama için +1 oy ağırlığı.
- Kurucu lobide vampir ve doktor sayısını, gece ve tartışma süresini, hasat ödülünü ve rollerin ne zaman açılacağını (sürgünde, her ölümde, oyun sonunda) değiştirir. Vampirler masanın yarısından az olmalıdır.
- Oylamada çekimser kalınabilir. En çok oy alan sürgün edilir ve kısa bir sahne oynar; eşitlikte kimse gitmez.
- Masadan ayrılan oyuncu elenmiş sayılır. Kurucu oyuncu çıkarabilir, yönetimi devredebilir; kurucudan 90 saniye ses çıkmazsa başka bir oyuncu yönetimi devralabilir.
- Mevsim ve hava gerçek takvime bağlıdır (`src/lib/season.ts`). Seviye, istatistik ve ev süsleri oyuncunun cihazında saklanır (`src/lib/progress.ts`); süsler oyuna avantaj vermez.
- Gün sonucu, yaşayan oyuncuların oylaması ve kazanan koşulu sunucuda hesaplanır.

## Telefona kurulum

Oyun kurulabilir bir web uygulamasıdır (PWA). Android'de Chrome, iPhone'da Safari ile açılıp "Telefona ekle" düğmesiyle ana ekrana eklenir ve tam ekran çalışır. Arka plan betiği yalnızca üretim derlemesinde kayıtlıdır; yerelde denemek için `npm run build` ve `npx next start` kullanın. Oynamak için internet gerekir.

## Görseller

Bütün oyun görselleri `public/game/` altındadır ve `src/lib/game-assets.ts` içindeki `asset("<ad>")` ile çağrılır. Mevsimlik zeminler, kar katmanları, çatı ve duvar boyaları, bahçe süsleri ve uygulama simgesi mevcut çizimlerden `python3 scripts/gorsel-uret.py` ile üretilir (Pillow gerekir). Bir ev, bahçe ya da zemin çizimi değişirse betiği yeniden çalıştırın.

## Supabase ve Vercel kurulumu

`GameService` HTTP arayüzü korunur. Sunucu tarafındaki repository, Supabase yapılandırılmışsa her istekte oda durumunu PostgreSQL'den yükler; mevcut oyun kurallarını uygular ve CAS sürüm kontrolüyle tek bir veritabanı fonksiyonunda oda, oyuncu, gece aksiyonu ve oy tablolarına atomik olarak kaydeder. Yarışan isteklerden biri eski sürümle yazmaya çalışırsa `409` alır ve istemci en yeni görünümü polling/Realtime üzerinden alır. Supabase anahtarları olmadan geliştirme için bellek içi adaptör çalışmaya devam eder.

Gizli tam oyun durumu `rooms.server_state` içinde tutulur. `anon` ve `authenticated` rollerine oyun tabloları için hiçbir tablo izni veya RLS politikası verilmez; service-role anahtarı yalnızca API sunucusunda kullanılır. İstemci Realtime kanalı yalnızca oda kodu ve sürüm içeren geçersizleştirme sinyali dinler, ardından oyuncuya özel filtrelenmiş görünümü API'den ister. Realtime yapılandırılmamış veya bağlantı kesilmişse istemci polling'e döner. `playerToken` localStorage'da kalır; veritabanındaki oyuncu token alanlarında SHA-256 özeti tutulur.

1. Supabase projesi oluşturun ve SQL Editor'de [ilk migration](./supabase/migrations/20261201200000_create_vampir_koylu_schema.sql) dosyasının tamamını çalıştırın. Alternatif olarak Supabase CLI kurup `npx supabase link --project-ref <project-ref>` ile projeyi bağlayın, ardından `npx supabase db push` çalıştırın.
2. `.env.example` dosyasını `.env.local` olarak kopyalayın. Supabase Project Settings → API'den `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` ve `SUPABASE_SERVICE_ROLE_KEY` değerlerini girin. Service-role anahtarını yalnızca sunucu/Vercel Environment Variables alanında tutun; `NEXT_PUBLIC_` öneki eklemeyin.
3. Vercel projesinde aynı değişkenleri Production, Preview ve Development için uygun şekilde tanımlayın. Vercel Cron temizliği günde bir kez, 03:00 UTC'de (`0 3 * * *`) `/api/cron/cleanup` çağırır; `CRON_SECRET` için rastgele bir gizli değer oluşturup Vercel'e ekleyin. Bu endpoint yalnızca `Authorization: Bearer <CRON_SECRET>` ile çalışır. `GAME_OVER` odaları bir saat, etkin olmayan odalar 24 saat sonra silinir; ilişkili kayıtlar `ON DELETE CASCADE` ile temizlenir. Kurucu menüdeki **Odayı kapat** düğmesiyle odayı hemen silebilir.
4. Lokal Supabase kullanmıyorsanız değişkenleri `.env.local` içinde ayarlayıp `npm run dev` başlatın. Supabase yapılandırılmamışsa bellek içi geliştirme modu kullanılır; Supabase anahtarları olmadan kalıcılık/Realtime doğrulanamaz.

SQL temizlik fonksiyonu `public.cleanup_stale_rooms(interval, interval)` service-role tarafından çağrılabilir. İleride online mod, sohbet ve istatistikler için ayrı tablolar eklenebilir; bu sürümde sohbet veya sesli sohbet yoktur. Oda kurucusunun cihazından çalınan anlatıcı varsayılan olarak açıktır; Menü içinden kapatılır. Ses yalnızca kurucu tarafında çalar, faz başına alternatiflerden biri seçilir ve yeni replik eski sesi durdurur. İsteğe bağlı MP3 dosyaları `public/audio/narrator/` altına şu adlarla eklenebilir:

`role-reveal-01.mp3`, `role-reveal-02.mp3`, `night-01.mp3`, `night-02.mp3`, `day-01.mp3`, `day-02.mp3`, `day-saved-01.mp3`, `day-saved-02.mp3`, `day-quiet-01.mp3`, `day-quiet-02.mp3`, `voting-01.mp3`, `voting-02.mp3`, `hunter-choice-01.mp3`, `hunter-choice-02.mp3`, `game-over-01.mp3`, `game-over-02.mp3`.

Dosyalar mevcut değilse veya oynatılamazsa anlatıcı sessizce atlanır; oyun durumu etkilenmez. Lint ve production derlemesini sırasıyla `npm run lint` ve `npm run build` ile doğrulayın.
