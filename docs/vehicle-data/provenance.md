# Araç verisi kaynak politikası

Uygulama: `packages/vehicle-data/src/schemas/provenance.ts`. Testler: `packages/vehicle-data/test/provenance.test.ts`.

## Kural

Araç ve parça dosyalarındaki her fiziksel sayı bir `Sourced` kaydıdır:

```ts
{
  value: 0.5,                 // SI cinsinden
  unit: "m",                  // SI birim etiketi
  provenance: "estimated",    // measured | calibrated | estimated
  sources: ["..."],           // SourceRef kimlikleri
  note: "...",                // varsayım veya kalibrasyon yöntemi
  uncertainty: 0.03,          // ± mutlak belirsizlik, aynı birimde (isteğe bağlı)
  original: { value: 18, unit: "in" } // kaynaktaki orijinal değer (isteğe bağlı)
}
```

| Sınıf | Anlamı | Zorunlu alanlar |
|---|---|---|
| `measured` | Güvenilir test veya üretici verisi | en az bir `sources` |
| `calibrated` | Gerçek performans verisine göre ayarlanmış | `sources` (referans alınan veri) ve `note` (yöntem) |
| `estimated` | Doğrulanmamış mühendislik varsayımı | `note` (varsayım ve gerekçesi) |

`validateProvenance` şunları reddeder:
- Kaynağı belirtilmemiş **çıplak sayılar**. Yalnızca açıkça muaf tutulan yollar hariç tutulur (ör. `schemaVersion`).
- Bilinmeyen kaynak kimlikleri.
- NaN veya Infinity değerler.
- Geçersiz sınıf etiketleri.
- Eksik birim etiketleri.

`summarizeProvenance` bir aracın verisinin ne kadarının ölçülmüş, kalibre veya tahmini olduğunu sayar. Bu sayılar araç ekranında ve test raporlarında gösterilecek, böylece tahmini veriler gerçek veri gibi sunulmayacak.

## Süreç (Aşama 5)

1. Bir kaynak eklenmeden o kaynağa dayanan hiçbir değer `measured` olarak girilemez.
2. Pazar sürümü (AB / ABD) açıkça seçilir ve bütün kaynaklar o sürüme göre toplanır. **Seçim (2026-12-21): AB coupe, 6 vites manuel.** Birincil kaynak BMW AG veri sayfası; ABD kaynakları yalnızca pazardan bağımsız değerler için ve notla.
3. Kalibrasyonla değişen bir parametrenin önceki değeri ve hangi teste göre değiştiği `note` alanına yazılır.
4. Şimdilik doğrulama testlerde yapılıyor (`vehicle-data/test/e46-m3-eu.test.ts`, `physics-tests/test/e46-m3.test.ts`); ayrı `tools/vehicle-validator` aracı henüz yazılmadı.

## Parça kataloğu (Aşama 8)

`packages/vehicle-data/src/parts/e46-m3-catalog.ts` içindeki parçalar geneldir: gerçek bir markanın ürünü değildir ve gerçek ürün verisi gibi sunulmaz. Bütün sayıları (kütle, konum, yay, amortisör, aero alanları, ayar aralıkları, fiyat) `estimated` olarak, varsayımı notunda yazılı biçimde tutulur; `catalog.test.ts` katalogda başka sınıf bulunmadığını denetler. Gerçek bir ürün eklenecekse değerleri üretici belgesinden `measured` olarak, kaynağıyla girilmelidir. Fiyatlar oyun ekonomisi içindir, piyasa fiyatı değildir.
