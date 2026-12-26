# 🏐 Altyapı Voleybol - TVF Voleybol Takip Platformu

Türkiye Voleybol Federasyonu (TVF) **81 il** il temsilciliklerindeki resmi kulüp altyapı liglerini (**Genç Kızlar Süper Lig / 1. Lig**, **Yıldız Kızlar Süper Lig**; Kastamonu, Van ve Yozgat için Gelişim Ligleri) ve resmi puan cetvellerini takip edebileceğiniz, Volleybox senkronizasyonlu modern ve hızlı bir web uygulaması.

Canlı site: [altyapivoleybol.com.tr](https://altyapivoleybol.com.tr)

---

## ⚡ Özellikler

- **Resmi Canlı Veri Kaynakları (81 İl):**
  - TVF İl Temsilcilikleri (ör. [istanbul.voleyboliltemsilciligi.com](https://istanbul.voleyboliltemsilciligi.com/Fiksturler), Ankara ve diğer 79 il)
  - Yalnızca resmi kulüp altyapı ligleri taranır; Okul Sporları, Kamu Sporları ve kurumlar arası/özel turnuvalar filtrelenir.
- **Operatör Paneli ve Görünümler:**
  - Ana sayfa (`/`): Volleybox senkronizasyon iş akışları ve özet görünüm (`WorkbenchHome`).
  - İl bazlı sayfalar (`/[city]`): Fikstür, puan durumu, grup durumu ve takım detayları.
  - Ek rotalar: `/gunun-maclari`, `/fikstur`, `/sonuclar`, `/puan-durumu`, `/grup-durumu`, `/takim/[slug]`, `/lig/[slug]`, `/sampiyonlar`, `/istatistikler`, `/karsilastir`, `/takvim`, `/panel`, `/rehber`, `/admin`.
- **Fikstür ve Puan Durumu:**
  - Sütunlar: `Tarih - Saat - Yer - A Takımı - B Takımı - Skor - Set Skorları`
  - 5-set dökümü (`25:10`, `25:14` vb.), durum filtreleri (`[HEPSİ]` `[OYNANACAK]` `[BİTENLER]`), kulüp/salon araması ve favori takibi.
  - Resmi puan cetveli: Sıra (`#`), Takım, `O`, `G`, `M`, `AS-VS`, Set Oranı, `AP-VP`, `P`, form rozetleri (`G`/`M`) ve Play-Off göstergesi.
- **Veri Senkronizasyonu & Önbellek Mimarisi:**
  - **Manuel veri güncellemesi:** GitHub Actions üzerinden `TVF Scraper Sync` iş akışı elle başlatılır; zamanlanmış tarama yoktur.
  - **Yerel geliştirme:** `GET /api/fixtures?refresh=1` yerel Python tarayıcısını tetikleyebilir. Vercel sunucusuz ortamında ise CDN/build önbelleği kullanılır.
  - **Sağlık kontrolü:** `GET /api/health` yerel snapshot kapsamını, 24 saatlik güncelliğini, şehir dosyası sayısını, maç toplamını ve yapılandırma durumunu döndürür.
  - **Supabase geçişi & Auth:** `supabase/migrations/001_backend_schema.sql` ve `002_auth_roles.sql` hazırdır. `admin`, `editor` ve `viewer` rolleri desteklenir; JWT doğrulaması `GET /api/auth/me` ile yapılır. Değişkenler yokken uygulama yerel JSON fallback'iyle çalışır.
  - **Güvenlik & Maliyet Koruması:** `src/proxy.ts` ve `src/utils/securityGuard.ts` üzerinden rate limiting, cache-buster ve bot engellemesi uygulanır.

---

## 🚀 Hızlı Başlangıç

### 1. Gereksinimler
- Node.js 22+ ve npm (CI'da Node 22 kullanılır)
- Python 3.10+ (`scripts/requirements.txt`)

### 2. Bağımlılıkları Yükleme
```bash
# Node.js bağımlılıkları
npm install

# Python bağımlılıkları
python -m pip install -r scripts/requirements.txt
```

### 3. Fikstür ve Puan Durumunu Çekme (Python)
```bash
# 81 İl Verisini Eşzamanlı Çekme (bitince Volleybox senkronizasyonu otomatik çalışır):
npm run scrape
# veya:
python scripts/scrape_all_provinces.py

# Supabase'e de yazmak için açıkça isteyin (varsayılan: yazılmaz):
python scripts/scrape_all_provinces.py --push-supabase

# Bilinen bir maç kaybolursa il eski veriyle kalır; eksik maçlar ve parmak izi
# çıktıda ve data/cities.json "review" alanında listelenir. Kontrol ettikten sonra:
python scripts/scrape_all_provinces.py --city ordu --accept-shrink <parmak-izi> --reason "TVF maçı iptal etti"
# Kabuller ve kuralla elenen maçlar data/scrape-overrides.json dosyasına yazılır.

# Çıkış kodları: 0 başarılı, 1 başarısız, 3 kısmi, 4 atlandı (60 dk kuralı)

# Sadece yerel JSON güncellemesi (Volleybox ve Supabase atlanır):
python scripts/scrape_all_provinces.py --local-only

# Sadece 24 saatten eski şehir snapshot'larını yerel yenileme:
python scripts/scrape_all_provinces.py --local-only --stale-only --workers 4

# Sadece Volleybox maç senkronizasyonu:
npm run sync:volleybox
```

> [!NOTE]
> **Geliştirme ve veri güncelleme ayrı işlemlerdir.** Kod kontrolleri canlı kaynaklara yazmadan çalışır. 81 il taraması açık veri güncelleme talebiyle yapılır; iki tarama arasında minimum 60 dakika vardır. `--force` yalnızca açık kullanıcı talebiyle kullanılabilir.

### 4. Arayüzü Başlatma (Next.js)
```bash
npm run dev
```
Tarayıcınızda [http://localhost:3000](http://localhost:3000) adresine giderek uygulamayı kullanabilirsiniz.

---

## 📁 Proje Mimarisi

```text
volley-tracker/
├── config/                     # Yapılandırma dosyaları
├── data/
│   ├── cities.json             # 81 il özet indeksi
│   ├── cities/                 # İl bazlı maç ve puan durumu JSON dosyaları
│   ├── scrape-status.json      # Son tarama zamanı ve başarı durumu
│   └── fixtures.json           # İstanbul canlı bülten verisi
├── deploy/standby/             # Vercel duraklamasına karşı Docker/VPS yedeği
├── docs/                       # Operasyon ve güvenlik dokümanları
├── scripts/
│   ├── parsers/                # İl bazlı resmi TVF HTML/AJAX parser'ları
│   ├── scrape_all_provinces.py # 81 il ana tarama motoru
│   ├── sync_volleybox_matches.py # Volleybox maç eşleştirme ve senkronizasyon
│   ├── export_volleybox_excel.py # Volleybox Excel (.xlsx) toplu dışa aktarım
│   ├── generate_city_slugs.py  # src/utils/citySlugs.ts allowlist üreticisi
│   ├── import_json_to_supabase.mjs # Yerel JSON -> Supabase aktarım betiği
│   └── validate_data_files.py  # Veri ve Volleybox bütünlük doğrulaması
├── supabase/                   # Veritabanı migration'ları ve RLS politikaları
├── tests/                      # Python birim ve Playwright E2E testleri
└── src/
    ├── app/
    │   ├── page.tsx            # Ana sayfa (WorkbenchHome)
    │   ├── [city]/             # İl bazlı dinamik rotalar
    │   ├── api/                # fixtures, health, auth, admin, notifications API rotaları
    │   ├── takim/ & lig/       # Takım ve lig detay sayfaları
    │   ├── gunun-maclari/      # Günün maçları görünümü
    │   ├── fikstur/ & sonuclar/ # Fikstür ve sonuç görünümleri
    │   ├── puan-durumu/ & grup-durumu/ # Puan ve grup tabloları
    │   ├── sampiyonlar/        # Şampiyonlar podyumu
    │   ├── istatistikler/ & karsilastir/ # İstatistik ve karşılaştırma
    │   ├── takvim/             # Takvim ve ICS dışa aktarım
    │   ├── panel/ & admin/     # Kulüp ve yönetim panelleri
    │   └── rehber/             # Kullanım rehberi
    ├── components/             # Modüler UI bileşenleri (dashboard, fixture, standings, team, league, ...)
    ├── proxy.ts                # Şehir allowlist (404), rate limiting ve bot kalkanı
    ├── types/                  # TypeScript veri modelleri
    └── utils/                  # Veri yükleyiciler, doğrulama, auth ve güvenlik yardımcıları
```

---

## 🔐 Ortam Değişkenleri (Environment Variables)

| Değişken | Açıklama | Zorunlu mu? |
|---|---|---|
| `ADMIN_TOKEN` | `/api/fixtures/upload` ve `/api/admin/override` endpoint'lerini yetkilendirmek için kullanılan gizli anahtar. Tanımlanmadığında 503 Service Unavailable döner. | Evet (Admin özellikleri için) |
| `CRON_SECRET` | `/api/notifications/dispatch` endpoint'i için gizli anahtar (`Authorization: Bearer <CRON_SECRET>`). | Evet (Otomatik bildirimler için) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase proje URL'si (GitHub Actions secret adı `SUPABASE_URL` olarak bağlanır). | Supabase kullanımı için Evet |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Tarayıcı oturumu için Supabase anon anahtarı. | Supabase Auth için Evet |
| `SUPABASE_SERVICE_ROLE_KEY` | Sunucu tarafı Supabase anahtarı; tarayıcıya gönderilmemelidir. | Supabase kullanımı için Evet |
| `BLOB_READ_WRITE_TOKEN` | Vercel salt-okunur dosya sisteminde manuel skor düzeltmelerini (`manual-overrides.json`) saklamak için Vercel Blob token'ı. | Vercel ortamında Evet |

> [!IMPORTANT]
> `ADMIN_TOKEN` için asla tahmin edilebilir veya varsayılan değerler kullanmayın. Güçlü bir token üretmek için:
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> # veya
> python -c "import secrets; print(secrets.token_hex(32))"
> ```
> Değeri yerelde `.env.local` dosyasına, bulut ortamında Vercel Dashboard (`Settings > Environment Variables`) üzerinden ekleyin.

---

## 🛠️ Geliştirme ve Veri Sözleşmesi

- SSR ve `/api/fixtures` aynı `loadFixtures` yükleyicisini kullanır: Supabase → yerelde bilinen skorların korunması → manuel düzeltmeler. Uzak okuma başarısızsa yerel JSON kullanılır. Her yanıt `data_source` bilgisini taşır.
- `/api/health` yerel snapshot kapsamını ve 24 saatlik güncelliğini denetler; Supabase veya scraper erişiminin canlı testi değildir.
- `updated_at` kaynak snapshot zamanıdır. `last_attempt_at`, `last_success_at` ve `content_changed_at` ayrı tutulur. Başarısız tarama eski verinin tarihini yenilemez.
- `src/utils/citySlugs.ts` elle düzenlenmez; `data/cities.json` veya statik rota değişikliklerinde `python scripts/generate_city_slugs.py` çalıştırılmalıdır.
- Kod değişiklikleri gerekli kontrollerden, veri güncellemeleri `validate_data_files.py` doğrulamasından geçtikten sonra PR açılmadan doğrudan `main` dalına gönderilir.

### Test Komutları

```bash
npm ci
python -m pip install -r scripts/requirements.txt pytest==9.0.2
npm run typecheck
npm run lint
npm test
python -m pytest tests -q
python scripts/generate_city_slugs.py --check
python scripts/validate_data_files.py
npm run build
# Ayrı terminalde npm start çalışırken:
python -m playwright install chromium
python -m pytest tests/e2e/visual_smoke.py -q
```

E2E testleri yalnızca yerel uygulamayı okur; scraping veya veri yazımı yapmaz. Sistem Chromium'u için `CHROMIUM_PATH=/usr/bin/chromium` kullanılabilir. Sabit şehir test verileri `tests/fixtures/cities/` altında tutulur.

---

## 📄 Lisans
MIT
