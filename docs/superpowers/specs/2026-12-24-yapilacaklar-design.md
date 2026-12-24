# Yapılacaklar sayfası

**Amaç:** Volleybox'ta neyin eksik olduğunu tek bakışta görmek. Tek kullanıcı: site sahibi.

## Yaklaşımlar
1. Ana sayfadaki beş sekmeli paneli sadeleştirmek: ana sayfanın kalanıyla iç içe kalır.
2. **Ayrı `/yapilacaklar` sayfası, mevcut `buildVolleyboxWorkbenchData` üzerine (seçilen):** eksik mantığı tekrar yazılmaz, diğer sayfalar değişmez.
3. Python betiğiyle rapor: tıklanabilir bağlantı ve "geç" işareti zor olur.

## Kurallar
- Tüm iller tek listede, il ve lige göre gruplu.
- Bölüm sırası: skoru girilecekler, eklenecek maçlar, farklar.
- Oynanmamış (bugün ve sonrası) eklenecek maçlar varsayılan olarak gizli.
- Satırda Volleybox bağlantısı ve kopyalama düğmesi.
- "Geç" işareti tarayıcıda (localStorage) tutulur, geri alınabilir.
- Üstte verinin çekildiği zaman.

## Plan
1. `src/utils/todoList.ts` + test (`src/utils/__tests__/todoList.test.ts`).
2. `src/app/yapilacaklar/page.tsx` (noindex) ve `TodoList.tsx`; `generate_city_slugs.py`.
3. Kontroller, derleme, tarayıcıda deneme, `main`'e push.
