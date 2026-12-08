# Canlı köy görselleri

Köy sakinleri listesi artık köyün kendisi: her oyuncunun bir evi var (`src/lib/village-layout.ts`).
Şu an `public/game/` altındaki köy görselleri GEÇİCİ çizimler. ComfyUI adayları
`VampirKoylu\tasarim-adaylari\koy\` klasöründe (ayarlar: `ayarlar.txt`, betik: `D:\VKAI\uret-koy.py`).

## Hangi dosya nereye

| Oyun dosyası (`public/game/`) | ComfyUI adayı | Dönüştürme (`tasarim-araci/piksel.py`) |
| --- | --- | --- |
| `evAhsap.png` | `ev-ahsap_s*.png` | `py piksel.py ozel 64x58 <dosya>` |
| `evTas.png` | `ev-tas_s*.png` | `py piksel.py ozel 64x58 <dosya>` |
| `evSiva.png` | `ev-siva_s*.png` | `py piksel.py ozel 64x58 <dosya>` |
| `evSaman.png` | `ev-saman_s*.png` | `py piksel.py ozel 64x58 <dosya>` |
| `bahce.png` | `bahce_s*.png` | `py piksel.py ozel 66x24 <dosya>` |
| `mezarTasi.png` | `mezar-tasi_s*.png` | `py piksel.py ozel 16x20 <dosya>` |
| `koyZeminGunduz.png` | `koy-zemin-gunduz_s*.png` | `py piksel.py sahne <dosya>` |
| `koyZeminGece.png` | `koy-zemin-gece_s*.png` | `py piksel.py sahne <dosya>` |

Dosyayı aynı adla değiştirdikten sonra `src/lib/game-assets.ts` içindeki `SIZES` kaydını yeni ölçüye göre güncelle.
Evler alt kenara, kapı ortaya gelecek biçimde çizilmeli; kod evi alt ortasından hizalar.
`fener.png` hazır ama henüz kullanılmıyor.

## Davranış

- Gündüz: karakter kendi kapısının önünde, adı altında.
- Oylama (`VOTING`): yaşayan herkes meydana yürür; karaktere ya da eve dokunmak oy verir.
- Gece (`NIGHT`, tarla mini oyunu dışında): karakterler içeri girer, pencerelerde mum ışığı.
- Ölen oyuncu: ev kararır, bahçede mezar taşı çıkar, kapı önü boş.
- Tarla mini oyunu sırasında eski küçük kart şeridi kullanılır.
