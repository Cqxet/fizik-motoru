/**
 * BMW E46 M3 Coupé (AB, 6 vites manuel, S54B32 343 PS) — kaynak listesi.
 *
 * Pazar seçimi (provenance.md, R8): AB coupe, 6 vites manuel. Kullanıcı
 * kararı, 2026-12-21. ABD kaynakları yalnızca pazardan bağımsız değerler
 * (geometri, oranlar, ölçüler) için kullanılır; her kayıtta notla belirtilir.
 */
import type { SourceRef } from '../../schemas/provenance.ts';

export const E46_M3_SOURCES: readonly SourceRef[] = [
  {
    id: 'bmwag-2005-m3-coupe-td',
    title: 'BMW AG, "Technische Daten BMW M Fahrzeuge (M3 Coupé …)" — M3 Coupé veri sayfası (AB, 6 vites manuel)',
    url: 'https://newsroom.bmwgroup.com/global/de/technische-daten-bmw-m-fahrzeuge-m3-coupe-m3-cabrio-m5-m6-z4-coupe-und-z4-m-roadster',
    locator: 'BMW Group PressClub, 1 Şubat 2005; "M3 Coupé" Word eki (tek sayfa tablo). Kullanıcı indirdi; kopyası proje klasöründe.',
    accessed: '2026-12-21',
  },
  {
    id: 'bmwna-2001-m3-my2002',
    title: 'BMW of North America, "BMW M3 for 2002: New Sequential Manual Gearbox and Detail Refinements" (basın bülteni, ABD pazarı)',
    url: 'https://www.press.bmwgroup.com/usa/article/attachment/T0022127EN_US/41382',
    locator: '15 Kasım 2001; iz genişliği, ağırlık dağılımı, son çevrim, jant/lastik, disk kalınlıkları',
    accessed: '2026-12-21',
  },
  {
    id: 'bmw-training-s54b32',
    title: 'BMW eğitim modülü "M Engines - S54B32" (E46 M3, M roadster/coupe; ABD)',
    url: 'https://www.billswebspace.com/MS54B32TrainingModule.pdf',
    locator: 'Teknik veri tablosu: çap/strok, sıkıştırma, en yüksek devir, supap ölçüleri, VANOS aralıkları',
    accessed: '2026-12-21',
  },
];

export const E46_M3_SOURCE_IDS: ReadonlySet<string> = new Set(E46_M3_SOURCES.map((s) => s.id));
