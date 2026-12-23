# Değişiklik Günlüğü

En yeni kayıt en üstte. Her kayıt: tarih, ne değişti, hangi dosyalar.

## 2026-12-23: Telefona kurulabilir uygulama (PWA)

- `public/sw.js`: sayfa önce ağdan, çizimler telefondan; oyun durumu saklanmaz. İnternet yokken `public/offline.html`. Önbellek kuralı değişirse `CACHE` adındaki sürüm artırılır.
- "Telefona ekle" düğmesi (`InstallApp.tsx`): Android'de kurulum penceresi, iPhone'da adımlar. Kurulu uygulamada görünmez.
- iPhone simgesi ve açılış ekranları (`public/icons/`, ölçüler `src/lib/app-shell.ts`).
- İnternet kesilince oyuncu odadan düşmez; uygulama açılınca ya da kilitten dönünce hemen yenilenir.
- Kısa ekranlarda (tarayıcı çubukları açık telefon) tarla yatakları ezilip oynanamıyordu, düzeltildi. Çentik ve alt çubuk payları eklendi.
- Telefonda davet, sistemin paylaşım menüsünü açar.

## 2026-12-23: Yeni yerleşim ve gerçek hasat oyunları

- Üç tarla gecesi baştan yazıldı (`night-games.ts`, `NightField.tsx`, `field.css`): ekip sulama, koşan kunduzları kovma, parmakla biçme. Seri ve hız puanı var; ödül en yüksek puana gider. Gece varsayılanı 45 saniye.
- Oda ekranı tek düzene geçti (`room.css`): köy hep görünür, içerik kendi panelinde kayar, düğmeler altta sabit. Dikeyde köy üstte, yatayda solda. Tarla sırasında herkesin kartı ekranda kalır.
- Gün sonucu, oylama ve oyun sonunda rol kartları (`ResultCards.tsx`). Rolü açılmayan oyuncunun kartı kapalı durur.
- Lobi üç sekme: Karakterim, Evim, Oda ayarları. Giriş ekranı iki sekme: Köy kur, Köye katıl.
- Pro ve reklam simülasyonu kaldırıldı, bütün roller açık.
- 7 ve 14 kişide herkesin meydanda aynı noktada durması düzeltildi (`village-layout.ts`).
- Kış zemini, bahçe ve tarla çizimleri `scripts/gorsel-uret.py` ile yenilendi. Kullanılmayan stiller ile `CropGrow` ve `PixelImg` silindi.

## 2026-12-22 — Eksikleri tamamlama: sürgün, mevsim, ilerleme, kural düzeltmeleri

- **Sürgün sahnesi** (`ExileScene.tsx`): köylüler meydanda toplanır, sürgün edilen fenerle yoldan uzaklaşır, evinin ışığı söner, kapısı tahtalanır, rolü açıklanır. Sürgün edilenin evinde mezar taşı yerine tahtalı kapı kalır (`PlayerView.exit`).
- **Mevsim ve hava** (`season.ts`, `WeatherLayer.tsx`): gerçek tarihe ve İstanbul saatine bağlı. Kar aralık–şubat, yağmur ya da bulut mart–nisan ve ekim–kasım, güneş mayıs–eylül.
- **İlerleme ve kozmetik** (`progress.ts`, `house-cosmetics.ts`, `HouseDecor.tsx`): oyun 20, galibiyet +30, hayatta kalmak +10 puan. Çatı, duvar, bahçe süsü, fener ve pelerin seviyeyle açılır. Cihazda saklanır.
- **Oyun sonu özeti** (`GameSummary.tsx`): roller, gece olayları, kim kime oy verdi. Oyun sürerken sunucu bu kaydı göndermez.
- **Kural düzeltmeleri** (`game.ts`): iki doktorun seçimi birbirini eziyor ve birbirine görünüyordu; seçim yapmayan vampir saldırıyı iptal ediyordu; vampirler çoğunlukla başlanabiliyordu; avcının vurduğu kişi gündüz sonucunda yazmıyordu.
- **Tıkanan oyunlar:** ayrılma sunucuya bildirilir, kurucu oyuncu çıkarabilir ve yönetimi devredebilir, bağlantısı kopan kurucunun yerine geçilebilir, avcı beklenmeden devam edilebilir, oylamada çekimser kalınabilir, cadı seçimini geri alabilir.
- **Oda ayarları** lobiye geldi (`configure-room`). Geri sayım sunucu saatine göre.
- **Kolaylıklar:** Rolüm düğmesi (vampire takımı, gözcüye defteri), Nasıl oynanır, ekranın açık kalması, ana ekrana ekleme.
- **Yazı tipleri repoda** (`src/app/fonts/`): Vercel derlemesi Google Fonts yanıtını okuyamayıp `next/font` hatasıyla duruyordu; derleme artık dışarıdan yazı tipi indirmiyor.
- Silinenler: `fx-demo`, `pixel-assets.ts`, boş `public/assets/`, kullanılmayan `RoleRevealCard` ve `VillageScene`.
- Testler: `rules.spec.ts` (kurallar, tarayıcısız) ve `exile-and-progress.spec.ts`. Supabase modu yalnızca kod okunarak kontrol edildi; şema değişmedi, yeni migration gerekmez.

## 2026-12-08 — Bahçe ekimi, yeni köy zemini, kargalar ve kan izi

- Bahçe oyuncunun tarlasına göre değişir: ekilene kadar toprak (`bahceToprak`), ekilince filiz (`bahceFiliz`), korununca ya da hasat edilince yeşil (`bahce`). `PlayerView.garden` sunucuda hesaplanır.
- Köy zemini yenilendi (`koyZeminGunduz`/`koyZeminGece`, 320×200): ağaç sırası ComfyUI adayından alındı; çim, yollar ve taş meydan palet renkleriyle çizildi. Üretim betiği proje dosyalarında: `tasarim-araci/zemin_kur.py`.
- Oylamada her eve düşen oy kadar çatıya karga konar (en çok 3, fazlası sayıyla). `RoomView.voteTally` kişi başı 1 sayar, kimin verdiğini ve başkanın çift oyunu göstermez.
- Gece öldürülen oyuncunun kapısında gün boyu kan ve uzaklaşan ayak izleri görünür (`kanIzi`).
- Sırada bekleyen işler: `beyin/yapilacaklar.md`.

## 2026-12-08 — Canlı köy: her oyuncuya bir ev

- Sağdaki "Köy sakinleri" şeridi köy görünümüne dönüştü: evler meydanın arkasında bir ya da iki sıra (`src/lib/village-layout.ts`). Kartlar aynı `.player-card` olarak kaldı, seçim ve oy aynı yoldan çalışıyor.
- Gündüz karakter kapı önünde, oylamada meydanda; gece içeride ve pencereler yanıyor. Ölen oyuncunun evi kararır, bahçesinde mezar taşı çıkar.
- Yatayda köy alanı ekranın yarısı (lobide %40). Tarla mini oyununda eski kompakt şerit sürüyor.
- Köy görselleri şimdilik geçici çizimler; ComfyUI adaylarının nasıl yerleştirileceği `beyin/koy-gorselleri.md` içinde.
- Lint temiz, `next build` başarılı, 13/13 e2e testi geçti.

## 2026-12-07 — Tasarım dili: yol haritasının "Şimdi" aşaması

- Palet koyu yeşil-griden gece moru, mum altını ve bordoya geçti (`globals.css` `:root`). Başlıklar Pixelify Sans, gövde Nunito (`layout.tsx`, `next/font`).
- Hiçbir yazı 12px altında değil; okunan metin 13-16px. Büyük harf ve harf aralığı kaldırıldı, arayüz metinleri cümle düzeninde.
- Üst bardaki düğmeler tek "Menü"de toplandı (davet, ses, anlatıcı, ayrıl, onaylı oda kapatma). Oda kodu üst barda.
- Rol kartı büyüdü; kart basılıyken yanında "Kimsin / Gece / Kazanmak" açıklaması çıkar (`ROLE_BRIEFS`).
- Dikey telefonda üstte sahne, altta görev kartı; ana düğme altta sabit. "Telefonu yatay tut" ipucu kaldırıldı.
- Ekstra roller ve Pro/reklam seçenekleri katlanır "Oda ayarları" çekmecesinde. QR yalnızca lobide.
- E2e testleri yeni metinlere göre güncellendi; 11/11 geçiyor.

## 2026-12-05 — Gözcü ve Cadı kuralları, yatay düzen, görsel yolları

- Gözcü: gecede en fazla bir bakış. İlk seçim kilitlenir, hak hemen düşer; aynı gece ikinci bakış ve sonradan pas geçme reddedilir. Toplam hak `max(1, floor(oyuncu/3))`. (`src/lib/game.ts`, `src/app/page.tsx`)
- Cadı: iyileştirme artık "koruma iksiri". Yalnızca yaşayan oyuncu seçilir; vampir o gece ona saldırırsa ölmez. Saldırı olmasa da hak harcanır. Ölüler diriltilemez. Gün sonucunda "Cadının iksiri saldırıyı engelledi" yazar (`nightResult.witchSaved`).
- 740×360 yatay ekranda lobi başlat düğmesi ve rol kartı düğmeleri panelin altına yapışıyor (`globals.css`).
- `pixel-assets.ts`: kart, ölüm, köy sahnesi ve sarımsak yolları `public/game/` PNG'lerine bağlandı.
- Testler yeni kurallara göre güncellendi: `seer-quota`, `farm-layout`, `badges-privacy`, `night-three-game-over`. 11/11 e2e testi bellek modunda geçti, `next build` başarılı. Supabase modu test edilmedi.
- README oyun kuralları güncellendi.

## 2026-12-05 — Önceki asset bulgusu düzeltildi, proje bağlamı güncellendi

- `PixelImg.tsx` ve `game-assets.ts` okundu. Aktif yol `/game/<ad>.png`, yani `public/game/`. Önceki "kritik kırık asset" bulgusu bu bileşenler için yanlıştı. Düzeltildi.
- Yeni master prompt alındı: repo `Umut-tt/vampirk-yl-`, dal `feat/gameplay-polish`, Vercel önizleme bağlantısı. `proje-ozeti.md` bunları ve oyun kurallarını içerecek şekilde güncellendi.
- `teknik-borc.md`: branch uyuşmazlığı, gözcü hakkı formülü ve gece döngüsü eklendi. `pixel-assets.ts` kullanımı açık bırakıldı.
- Proje kodu değiştirilmedi.

## 2026-12-05 — Asset yolu doğrulaması (yalnızca okuma)

- `src/lib/pixel-assets.ts` okundu ve `public/` ağacı listelendi.
- Bulgu: manifest `public/assets/...` yollarını bekliyor, ama bu klasörler boş. PNG'ler `public/game/` altında. Ayrıntı `teknik-borc.md` içinde.
- Güncellenen beyin dosyaları: `teknik-borc.md`, `dosya-haritasi.md`, bu kayıt.
- Proje kodu değiştirilmedi.

## 2026-12-05 — Beyin klasörü oluşturuldu

- Proje klasörü tarandı (node_modules, .next, .git ve test-results hariç).
- Okunan dosyalar: `AGENT_MEMORY.md`, `README.md`, `package.json`, `vercel.json`, `vk-kit/README.md`.
- Listelenen dosyalar: `src/`, `supabase/`, `tests/`, görsel klasörü.
- Oluşturulan: `beyin/README.md`, `proje-ozeti.md`, `dosya-haritasi.md`, `degisiklik-gunlugu.md`, `teknik-borc.md`.
- Proje kodu değiştirilmedi.
