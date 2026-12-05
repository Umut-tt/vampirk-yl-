# Beyin Klasörü — Vampir Köylü

Bu klasör, projenin "hafızasıdır". Yeni bir oturumda Claude projeyi baştan taramak yerine önce burayı okur.

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| `README.md` | Bu dosya: klasörün amacı ve kullanım kuralları |
| `proje-ozeti.md` | Ürün vizyonu, kapsam, teknoloji yığını, mevcut durum |
| `dosya-haritasi.md` | Hangi dosya ne işe yarıyor, nerede |
| `degisiklik-gunlugu.md` | Yapılan her değişikliğin kaydı (en yeni en üstte) |
| `teknik-borc.md` | Bilinen sorunlar, doğrulanmamış varsayımlar, yapılacaklar |

## Kurallar

1. Bir değişiklik yapıldığında `degisiklik-gunlugu.md` dosyasının en üstüne tarih ve kısa özet eklenir.
2. Yeni dosya/klasör eklenirse veya bir dosyanın işlevi değişirse `dosya-haritasi.md` güncellenir.
3. Mimari karar değişirse `proje-ozeti.md` güncellenir.
4. Bilinen bir sorun çözülürse `teknik-borc.md` içinde işaretlenir, silinmez.
5. Bilgi doğrulanmadıysa "(doğrulanmadı)" diye işaretlenir. Varsayım gerçek gibi yazılmaz.
6. `.env*` dosyalarının içeriği bu klasöre asla yazılmaz.
