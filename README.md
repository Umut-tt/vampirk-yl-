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
- Temel roller ücretsizdir: Köylü, Vampir ve Doktor. Gözcü, Soytarı, Avcı, Cadı ve Muhtar yalnızca kurucu Pro test seçeneği veya bu oda için simüle ödüllü reklam akışıyla açılır; katılan diğer oyunculardan satın alma/reklam işlemi istenmez.
- 30 saniyelik gece turunda herkes aynı pixel-art hasat mini oyununu görür. Rol aksiyonları kart seçimiyle yapılır; vampirlerin hepsinin aynı hedefi seçmesi gerekir.
- Doktor aynı kişiyi ardışık gecelerde koruyamaz. Gözcü gecede en fazla bir kişiye bakar; toplam hakkı `max(1, floor(oyuncu/3))` olur ve sonucu yalnızca kendi ekranında görür. Gündüz oylamasında Soytarı asılırsa tek başına kazanır, Avcı elenince ek hedef seçer, Cadı oyun başına bir kez yaşayan bir oyuncuyu o gecenin saldırısına karşı koruyabilir (saldırı olmasa da hak harcanır, ölüler diriltilemez) ve bir kez zehirleme yapabilir, Muhtarın oyu iki sayılır.
- En yüksek hasat skorunu alan oyuncu beraberlik halinde de ödül kazanır: sonraki gece için tek kullanımlık sarımsak veya bir sonraki oylama için +1 oy ağırlığı.
- Gün sonucu, yaşayan oyuncuların oylaması ve kazanan koşulu sunucuda hesaplanır.

## Pixel-art asset kataloğu

Asset yolları [pixel-assets.ts](./src/lib/pixel-assets.ts) içindeki tek manifestten gelir. Dosyalar isteğe bağlıdır: PNG yoksa veya yüklenemezse `PixelArtImage` hata durumunu yakalar ve bileşen fallback'ine döner; canvas sahnesi ise mevcut çizimle devam eder. Görsel yükleyici `image-rendering: pixelated` ve `crisp-edges` kullanır, `object-fit: contain` ile sprite oranını korur.

| Dosya yolu (`public/` altından) | Göründüğü yer | Önerilen mantıksal boyut |
| --- | --- | --- |
| `assets/cards/role-back.png` | Gizli rol kartının arkası | 96×144 |
| `assets/cards/villager.png`, `vampire.png`, `doctor.png`, `seer.png`, `jester.png`, `hunter.png`, `witch.png`, `mayor.png` | `ROLE_REVEAL` kartının ön yüzü | 96×144 |
| `assets/avatars/villager-01.png` | Oyuncu kartlarının avatarı; dosya anahtarı `cosmetics.avatar` ile seçilir | 32×32 veya 48×48; 16×16/24×24 de oranı bozulmadan ölçeklenir |
| `assets/death/death-overlay.png` | Elenmiş oyuncu avatarının katmanı | 48×48, saydam |
| `assets/death/ghost.png`, `grave.png` | Ölüm katmanı için alternatif görseller; sırayla fallback | 48×48, saydam |
| `assets/scenes/night/farm-background.png` | Gece mini oyununun arka planı | 160×90 |
| `assets/scenes/night/farmer.png`, `crop.png` | Canvas üzerindeki köylü ve ekin sprite'ları | 16×24 / 24×24 |
| `assets/scenes/night/village-background.png`, `assets/scenes/day/village-background.png` | Gece ve gün sonucu köy sahnesi | 160×90 veya aynı en-boy oranı |
| `assets/items/garlic.png`, `garlic-shield.png` | Sarımsak envanteri ve koruma bildirimi | 16×16 veya 24×24, saydam |
| `assets/cosmetics/outfits/<id>.png`, `hats/<id>.png`, `accessories/<id>.png` | Avatar üstüne katman olarak çizilir; `cosmetics` slotundaki `<id>` dosya adını seçer | 32×32 veya 48×48, saydam |

Kart, avatar ve ölüm katmanları [player-art.tsx](./src/components/player-art.tsx) içinde; sahne sprite'ları gece canvas'ında ve `VillageScene` bileşeninde kullanılır. Mevcut `cosmetics` alanları korunmuştur; `avatar` ve isteğe bağlı katman anahtarlarıyla ilerideki görsel envanterine hazırdır. Gerçek PNG’ler bu MVP kapsamında üretilmez.

## Supabase ve Vercel kurulumu

`GameService` HTTP arayüzü korunur. Sunucu tarafındaki repository, Supabase yapılandırılmışsa her istekte oda durumunu PostgreSQL'den yükler; mevcut oyun kurallarını uygular ve CAS sürüm kontrolüyle tek bir veritabanı fonksiyonunda oda, oyuncu, gece aksiyonu ve oy tablolarına atomik olarak kaydeder. Yarışan isteklerden biri eski sürümle yazmaya çalışırsa `409` alır ve istemci en yeni görünümü polling/Realtime üzerinden alır. Supabase anahtarları olmadan geliştirme için bellek içi adaptör çalışmaya devam eder.

Gizli tam oyun durumu `rooms.server_state` içinde tutulur. `anon` ve `authenticated` rollerine oyun tabloları için hiçbir tablo izni veya RLS politikası verilmez; service-role anahtarı yalnızca API sunucusunda kullanılır. İstemci Realtime kanalı yalnızca oda kodu ve sürüm içeren geçersizleştirme sinyali dinler, ardından oyuncuya özel filtrelenmiş görünümü API'den ister. Realtime yapılandırılmamış veya bağlantı kesilmişse istemci polling'e döner. `playerToken` localStorage'da kalır; veritabanındaki oyuncu token alanlarında SHA-256 özeti tutulur.

1. Supabase projesi oluşturun ve SQL Editor'de [ilk migration](./supabase/migrations/20261201200000_create_vampir_koylu_schema.sql) dosyasının tamamını çalıştırın. Alternatif olarak Supabase CLI kurup `npx supabase link --project-ref <project-ref>` ile projeyi bağlayın, ardından `npx supabase db push` çalıştırın.
2. `.env.example` dosyasını `.env.local` olarak kopyalayın. Supabase Project Settings → API'den `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` ve `SUPABASE_SERVICE_ROLE_KEY` değerlerini girin. Service-role anahtarını yalnızca sunucu/Vercel Environment Variables alanında tutun; `NEXT_PUBLIC_` öneki eklemeyin.
3. Vercel projesinde aynı değişkenleri Production, Preview ve Development için uygun şekilde tanımlayın. Vercel Cron temizliği günde bir kez, 03:00 UTC'de (`0 3 * * *`) `/api/cron/cleanup` çağırır; `CRON_SECRET` için rastgele bir gizli değer oluşturup Vercel'e ekleyin. Bu endpoint yalnızca `Authorization: Bearer <CRON_SECRET>` ile çalışır. `GAME_OVER` odaları bir saat, etkin olmayan odalar 24 saat sonra silinir; ilişkili kayıtlar `ON DELETE CASCADE` ile temizlenir. Kurucu **ODAYI KAPAT** düğmesiyle odayı hemen silebilir.
4. Lokal Supabase kullanmıyorsanız değişkenleri `.env.local` içinde ayarlayıp `npm run dev` başlatın. Supabase yapılandırılmamışsa bellek içi geliştirme modu kullanılır; Supabase anahtarları olmadan kalıcılık/Realtime doğrulanamaz.

SQL temizlik fonksiyonu `public.cleanup_stale_rooms(interval, interval)` service-role tarafından çağrılabilir. İleride online mod, sohbet ve istatistikler için ayrı tablolar eklenebilir; bu sürümde sohbet veya sesli sohbet yoktur. Oda kurucusunun cihazından çalınan anlatıcı için üst çubuktaki **ANLATICI SESİ AÇ / HAZIRLA** düğmesine basın. Ses yalnızca kurucu tarafında çalar, faz başına alternatiflerden biri seçilir ve yeni replik eski sesi durdurur. İsteğe bağlı MP3 dosyaları `public/audio/narrator/` altına şu adlarla eklenebilir:

`role-reveal-01.mp3`, `role-reveal-02.mp3`, `night-01.mp3`, `night-02.mp3`, `day-01.mp3`, `day-02.mp3`, `day-saved-01.mp3`, `day-saved-02.mp3`, `day-quiet-01.mp3`, `day-quiet-02.mp3`, `voting-01.mp3`, `voting-02.mp3`, `hunter-choice-01.mp3`, `hunter-choice-02.mp3`, `game-over-01.mp3`, `game-over-02.mp3`.

Dosyalar mevcut değilse veya oynatılamazsa anlatıcı sessizce atlanır; oyun durumu etkilenmez. Lint ve production derlemesini sırasıyla `npm run lint` ve `npm run build` ile doğrulayın.
