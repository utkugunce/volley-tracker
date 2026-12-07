# Volleybox Import Match Excel (`.xlsx`) Rehberi

Bu doküman, Volleybox (`volleybox.net` / `women.volleybox.net`) toplu maç içe aktarma (**Import Matches**) aracı için hazırlanan `.xlsx` dosyalarının hem **genel Volleybox platform kurallarını** hem de **`volley-tracker` projesi içindeki otomatik üretim ve eşleştirme mantığını** tek yerde toplar.

---

## 1. Dosya ve Sayfa (Sheet) Yapısı

- **Dosya formatı:** `.xlsx`
- **Sayfa adı (Sheet name):** Kesinlikle **`Matches`** olmalıdır (büyük/küçük harf duyarlı).
- **Satır limiti:** Tek bir içe aktarmada en fazla **200 maç** kabul edilir:
  - UI sabiti: `VOLLEYBOX_EXCEL_MAX_ROWS = 200` ([volleyboxWorkbench.ts](file:///c:/projects/volley-tracker/src/utils/volleyboxWorkbench.ts#L569))
  - CLI sabiti: `MAX_MATCHES_PER_FILE = 200` ([export_volleybox_excel.py](file:///c:/projects/volley-tracker/scripts/export_volleybox_excel.py#L32))
  - 200'den fazla maç varsa dosyalar otomatik olarak `_part1.xlsx`, `_part2.xlsx` şeklinde bölünür.
  - Volleybox sistemde zaten kayıtlı olan maçları otomatik atlar; ancak 200 sınırına takılmamak için yalnızca eksik veya gelecek maçları eklemek daha güvenlidir.
- **Dosya Adlandırma (UI):**
  - Tek parça: `volleybox_import[_<city>]_<YYYY-MM-DD>.xlsx`
  - Çoklu parça: `volleybox_import[_<city>]_<YYYY-MM-DD>_part<N>.xlsx`
- **Sütunlar (kesin sıra ve başlık adları — `VOLLEYBOX_EXCEL_HEADERS` / `EXCEL_HEADERS`):**
  1. `Gender`
  2. `Date`
  3. `Time`
  4. `Tournament`
  5. `Season`
  6. `Round`
  7. `Home team`
  8. `Away team`
  9. `Home sets`
  10. `Away sets`
  11. `Arena`

---

## 2. Sütun Bazlı Genel Volleybox Kuralları

### `Gender`
- Yalnızca **`Men`** veya **`Women`** değerini alır (`volley-tracker` çıktılarında sabit `"Women"`).

### `Date`
- Format: **`YYYY-MM-DD`** (ör. `2026-11-29`).
- **Zorunlu alandır.** Tarihi kesinleşmemiş (`TBD` / TBA / ertelenmiş) maçlar boş `Date` ile dosyaya konulmamalıdır; Volleybox tarihsiz satırları reddeder.
- Tarih, turnuvanın Volleybox'ta tanımlı sezon tarih aralığı içinde olmalıdır.

### `Time`
- Format: **`HH:MM`** veya **`HH:MM:00`** (24 saatlik dilim; `volley-tracker` UI çıktısı `HH:MM:00` üretir).
- Saati henüz açıklanmamış maçlarda (`--:--`, `TBD`, `-`) boş (`null` / `None`) bırakılır.
- **Saat Dilimi Dönüşümü (Zorunlu):** Kaynak federasyonun yerel saati her zaman **`Europe/Istanbul` (`UTC+3`)** saatine çevrilmelidir:
  - Orta Avrupa Saati (`Europe/Berlin`, `Europe/Sarajevo`, `Europe/Zagreb`, `Europe/Podgorica`, `Europe/Budapest`, `Europe/Zurich`, `Europe/Madrid`, `Europe/Amsterdam`):
    - Yaz saati (CEST, Mart son Pazar 02:00 – Ekim son Pazar 03:00 arası): **+1 saat**
    - Kış saati (CET, Ekim son Pazar – Mart son Pazar arası): **+2 saat**
  - Doğu Avrupa Saati (`Europe/Bucharest`, `Europe/Sofia`):
    - Yaz saati (EEST): **0 saat** (aynı)
    - Kış saati (EET): **+1 saat**
  - Saat dönüşümü gece yarısını (`00:00`) aşarsa `Date` alanı da **+1 gün** kaydırılmalıdır.

### `Tournament`
- Turnuvanın Volleybox'taki **canonical ana adı** yazılır — **sezon eki olmadan**.
  - Doğru: `Swiss League 1L`, `Bosnian Prva Liga - RS`, `İstanbul Süper Ligi U18`
  - Yanlış: `/tr/` sayfalarındaki Türkçe arayüz çeviri adları (ör. `İsviçre Ligi 1L`) veya sonuna sezon eklenmiş adlar (ör. `Afyonkarahisar Süper Ligi U18 2026/27`).
- Ana turnuva adı, sezon sayfasındaki (`-oXXXXX`) veya ana turnuva sayfasındaki (`-ttXXXX`) `<h1>` başlığından ve breadcrumb yolundan doğrulanmalıdır.

### `Season`
- Format: **`YYYY/YY`** (ör. `2025/26`, `2026/27`).

### `Round`
- Volleybox'taki tur isimlendirmesiyle birebir aynı olmalıdır (`Turlar` → `Eklenmiş turlar` sekmesi kontrol edilmelidir).
- **Önemli Operatör Kuralı:** Bir ligde mevcutların dışında yeni bir round/tur açıldığında (ör. Mersin `Final Grubu` → `Final Round`), Excel'e otomatik olarak tahminle eklemeden önce mutlaka kullanıcıya danışılmalıdır.
- **Normal sezon haftaları:**
  - Genel şablon: `regular season - {n}{ek} round`
  - **Kritik Volleybox istisnası:** 12. ve 13. haftalar İngilizce kuralının aksine **`12nd`** ve **`13rd`** yazılır!
    - `1st`, `2nd`, `3rd`, `4th` ... `11th`, **`12nd`**, **`13rd`**, `14th` ... `20th`, `21st`, `22nd`, `23rd` ...
- **Play-off / Eleme Turları:**
  - `1/8 round`
  - `quarterfinal`
  - **`semi-final - 1st match`** *(eski `semifinals - 1st leg` değil)*
  - **`semi-final - 2nd match`** *(eski `semifinals - 2nd leg` değil)*
  - **`final - 1st match`** *(eski `final - 1st leg` değil)*
  - **`final - 2nd match`** *(eski `final - 2nd leg` değil)*
- **Gruplu / Bölgesel Ligler:** Turnuva sayfasında tanımlı birebir tur adı kullanılır (ör. `Group 1`, `Group A`, `Semi Final - Group B`, `Ankara - Group A`).

### `Home team` ve `Away team`
- **En kritik kural:** Volleybox Excel importer, puan tablosunda (*Classification*) veya maç listesinde görünen sponsorlu, sezonluk veya geçmiş adları (*Geçmiş adlar*) **kabul etmez / reddeder**.
- Her takım için mutlaka takımın kendi Volleybox profil sayfasındaki **`<h1>` başlığı** (`matched_as`) birebir alınmalıdır:
  - Profil `<h1>` başlığının yanındaki sıralama/madalya rozeti sayıları (ör. `825`, `680`) temizlenmelidir.
  - Büyük/küçük harf ve özel karakterler birebir korunmalıdır (ör. `Zok Gradiška`, `ŽOK Modriča`, `Fenerbahçe U16`).

### `Home sets` ve `Away sets`
- Oynanmış maçlar için tam sayı (`0`, `1`, `2`, `3`; hükmen sonuçlar `3-0` / `0-3` dahil).
- Henüz oynanmamış gelecek maçlar için boş (`null` / `None`) bırakılır.

### `Arena`
- Volleybox'ta kayıtlı olan birebir salon adı yazılır.
- **Mevcut salon kontrolü:** Birçok salon Volleybox'ta eski/alternatif adıyla veya yazım hatasıyla zaten kayıtlı olabilir (ör. `JU OŠ Mihana Džumidin`, `SD Glasinac`). Yeni salon açmadan önce mutlaka ülke/şehir filtresi ve isim araması yapılmalıdır.
- **Yeni salon ekleme:** Volleybox'ta hiç olmayan salonlar `add_item/arena` üzerinden (`Type: Hall`, `Country`, `Town`) oluşturulmalıdır.
- **Yasaklı karakterler:** Yeni salon adı oluştururken `.`, `,`, `"`, `/`, `|` karakterleri ve federasyon sistemlerinden gelen sayısal önekler (ör. SAMS kodları) mutlaka temizlenmelidir.

---

## 3. `volley-tracker` Projesi İçi Üretim Kuralları

### 3.1. Hangi Maçlar Dahil Edilir / Atlanır?
Excel çıktısı **Volleybox Çalışma Masası** içindeki `unsynced` (*VB'ye Girilmeyenler*) kuyruğundan beslenir:
- **Dahil edilme şartları (`buildVolleyboxWorkbench`):**
  1. Geçerli `YYYY-MM-DD` tarihine sahip olmalı (`TBD` hariç).
  2. `m.volleybox?.synced` değeri `false` / tanımsız olmalı.
  3. Salon `"Açıklanacak"` olmamalı (`!isUnannouncedHall(m.hall)`).
  4. Geçmiş tarihli olup henüz skoru girilmemiş olmamalı (`!isPastUnscoredMatch(m, todayStr)`), çünkü Volleybox skorsuz geçmiş maç girişine izin vermez.
- **Satır üretiminde atlanma şartı (`buildVolleyboxExcelRows`):**
  - `getVolleyboxTournamentName(category, city)` boş dönerse veya `leagueMapping.volleybox_url` yoksa (henüz Volleybox turnuva sayfası eklenmemiş yeni ligler), maç Excel'e yazılmaz ve `skippedCount` sayacına eklenir.
  - Ev sahibi veya deplasman takımının `data/volleybox-mappings.json` içinde Volleybox profil URL'si (`volleybox_url`) yoksa da maç Excel'e alınmaz (`skippedCount` artar).
  - **Yeni Lig Operasyon Kuralı:** TVF'de yeni bir lig açıldığında doğrudan Volleybox import Excel'ine alınmaz; önce kullanıcıya yeni ligin takımlarını içeren Excel gönderilip takım adları + Volleybox URL'leri istenir, `volleybox-mappings.json` güncellendikten sonra import Excel'ine dahil edilir.
  - **Canlı site notu:** Site maçları Supabase'ten okur ancak `volleybox-mappings.json` build anında bundle edilir. Yeni eklenen lig/takım eşleştirmeleri `main` dalına pushlanıp deploy alınmadıkça canlı sitedeki Excel indirmede o ilin maçları atlanır.

### 3.2. `Tournament` ve `Season` Çözümlemesi
- `getVolleyboxTournamentName`: `data/volleybox-mappings.json` → `leagues[].matched_as` değerinin sondaki ` 20XX/XX` sezon ekini temizler.
- `getVolleyboxTournamentSeason`: `leagues[].season` alanını okur; yoksa `matched_as` sonundan yakalar, o da yoksa `"2026/27"` döner.

### 3.3. `Round` Dönüşüm Önceliği (`mapGroupToVolleyboxRound`)
1. `N. Hafta` (Sultanlar / Kadınlar Ligleri) → `regular season - {vbOrdinal(n)} round` (`12nd`, `13rd` istisnası dahil).
2. `Yarı Final` → `Semi Final - Group A..E` / `Group 1..4` / `Semi Final`.
3. `3.'lük` / `3-4` → `3rd place match`.
4. `Final` → `Final - Group A/B/E` / `Final - Group 1..N` / `Final Round` / `final`.
5. `Play-Off` → `Playoff Group A..P` / `Play-Off`.
6. Tek gruplu turnuva, boş grup, `Gruplar` / `Tek Grup` / `Normal Sezon` veya **Kırklareli** → `1st round`.
7. `A..X Grubu` → `Group A..X`; `1..64. Grup` → `Group 1..64`.
8. Varsayılan → `1st round`.

### 3.4. `Arena` Çözümlemesi (`buildArenaResolver`)
1. Halihazırda Volleybox ile senkronize olmuş maçlardaki `(city, raw_hall) -> vb_hall` en sık kullanılan eşleşme.
2. Tüm iller genelindeki `raw_hall -> vb_hall` en sık kullanılan eşleşme.
3. Kürasyon / `data/hall-mappings.json` eşleştirmesi (`getResolvedVolleyboxHallName` / `apply_volleybox_halls`).

### 3.5. `Home sets` & `Away sets` (Skor ve Hükmen Kuralları)
- `home_score > 0 || away_score > 0` ise doğrudan set skorları yazılır.
- Skor `0-0` görünüp hükmen (forfeit) bilgisi varsa (`getMatchForfeitInfo`): ev sahibi galipse `3 - 0`, deplasman galipse `0 - 3` yazılır.
- Oynanmamış maçlarda her iki hücre de boş (`null`) bırakılır.

### 3.6. Üretim Yolları (UI ve CLI)
- **Web Arayüzü:** [VolleyboxWorkbenchPanel.tsx](file:///c:/projects/volley-tracker/src/components/dashboard/VolleyboxWorkbenchPanel.tsx#L234-L258) (`buildVolleyboxExcelRows` + `buildXlsxBytes`).
- **CLI Betiği:** [export_volleybox_excel.py](file:///c:/projects/volley-tracker/scripts/export_volleybox_excel.py):
  ```bash
  python scripts/export_volleybox_excel.py
  python scripts/export_volleybox_excel.py --city ankara
  python scripts/export_volleybox_excel.py --out data/exports --include-unmapped
  ```

---

## 4. Hızlı Kontrol Listesi ve Sorun Giderme

### Import Öncesi Kontrol Listesi
1. Sayfa adı `Matches`, 11 sütun sırası tam ve dosya başına satır sayısı `<= 200` mü?
2. `Tournament` adı sezon eki olmadan canonical `<h1>` adıyla aynı mı?
3. Tüm `Home team` ve `Away team` değerleri puan tablosundan değil, takım profil `<h1>` başlığından (`matched_as`) mı alındı?
4. `Round` adlarında `12nd` / `13rd` ve play-off için `semi-final - 1st/2nd match`, `final - 1st/2nd match` kullanıldı mı?
5. Tüm `Time` değerleri `Europe/Istanbul` (`UTC+3`) saatine çevrildi mi?
6. `Date` alanı boş olan (ertelenmiş/TBA) satır yok mu?
7. Tüm `Arena` adları Volleybox veritabanındaki isimlerle birebir eşleşiyor mu ve yasaklı karakter (`.`, `,`, `"`, `/`, `|`) içermiyor mu?

### Proje İçi Yaygın Sorunlar
- **Sayaç ile inen satır sayısı uyuşmuyor:** `Excel (.xlsx) İndir (47)` butonuna basınca daha az satır iniyorsa, eksik illerin `data/volleybox-mappings.json` → `leagues` kaydı `main` dalında henüz yoktur veya deploy edilmemiştir.
- **A / B Takım ve U16 / U18 çakışmaları:** `data/volleybox-mappings.json` içinde `city_slug` ve `internal_category` net tanımlanmazsa veya `aliases` içine başka kategorinin adı karışırsa Excel'e yanlış profil adı çıkabilir (ör. `Eker Spor Kulübü`, `Bahçelievler Belediyespor`, `İzmir Altınay`).
- **Salon adı kısaltmaları:** TVF bültenindeki kısa salon adı (ör. `Veysel Eroğlu`, `Fatsa 75. Yıl`, `Çavdır S.S.`) daha önce Volleybox'ta senkronize olmadıysa [hall-mappings.json](file:///c:/projects/volley-tracker/data/hall-mappings.json) dosyasına `<il_slug>::<normalize_salon>` anahtarıyla eklenmelidir.
- **Mükerrer satırlar:** Aynı gün ve saatte çift düşen maçlar Volleybox import sırasında reddedilebileceğinden içe aktarmadan önce temizlenmelidir.
