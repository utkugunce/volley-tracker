import { NextResponse } from "next/server";
import { RateLimiter, getClientIp } from "@/utils/rateLimit";
import { dispatchScrapeWorkflow, isLocalScrapeAllowed, runLocalScraper } from "@/utils/scrapeTrigger";
import { requireConfiguredSecret } from "@/utils/apiSecurity";
import { trLower, trIncludes } from "@/utils/turkishLocale";
import { isCityHidden } from "@/utils/cityHelper";
import { slugify } from "@/utils/slugify";
import { loadFixtures } from "@/utils/loadFixtures";
import { getAuthenticatedUser } from "@/utils/supabaseAuth";

// Max 2 refresh triggers per 2 minutes per IP to prevent GitHub Actions / server load abuse
const refreshLimiter = new RateLimiter({
  name: "fixtures-refresh",
  windowMs: 120 * 1000,
  maxRequests: 2,
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawCity = searchParams.get("city") || "istanbul";
    const citySlug = slugify(rawCity);
    const refresh = searchParams.get("refresh");
    const category = searchParams.get("category");
    const ageGroup = searchParams.get("age_group");
    const gender = searchParams.get("gender");
    const hall = searchParams.get("hall");
    const rawSearch = searchParams.get("q");
    const searchQuery = rawSearch ? trLower(rawSearch).trim() : "";
    const status = searchParams.get("status");
    const date = searchParams.get("date");

    let isAdminAuthorized = false;
    let syncMeta:
      | { attempted: boolean; success: boolean; mode: string; message: string }
      | undefined;

    if (refresh === "1") {
      const secretAuthError = requireConfiguredSecret(request, "ADMIN_TOKEN");
      isAdminAuthorized = secretAuthError === null;
      if (!isAdminAuthorized) {
        const authUser = await getAuthenticatedUser(request);
        isAdminAuthorized = Boolean(authUser && (authUser.role === "admin" || authUser.role === "editor"));
      }
      if (!isAdminAuthorized) {
        syncMeta = {
          attempted: false,
          success: true,
          mode: "cached",
          message: "Canlı tarama tetikleme yetkisi yönetici paneli ile sınırlandırılmıştır.",
        };
      } else {
        const clientIp = getClientIp(request);
        const limitCheck = await refreshLimiter.check(clientIp);

        if (!limitCheck.allowed) {
          syncMeta = {
            attempted: false,
            success: true,
            mode: "rate_limited",
            message: `Fikstür yenileme isteği yakın zamanda tetiklendi. Lütfen ${limitCheck.retryAfterSeconds || 60} saniye sonra tekrar deneyin. Önbellekteki güncel veriler gösteriliyor.`,
          };
        } else if (isLocalScrapeAllowed()) {
          // Yalnızca yerel geliştirmede: Python scraper'ı event loop'u bloklamadan çalıştır.
          try {
            // Kullanıcı tam tarama talep ettiği için her yenilemede 81 ilin tamamı ve Volleybox tam taranır
            const outcome = await runLocalScraper("scripts/scrape_all_provinces.py", 120000);

            syncMeta = {
              attempted: outcome !== "skipped",
              success: outcome !== "partial",
              mode: "local_python",
              message: {
                success: "81 ilin bülteni ve Volleybox verileri tam tarama ile başarıyla senkronize edildi.",
                partial: "Tarama eksik tamamlandı: bazı illerde eski veri korundu.",
                skipped: "Tarama atlandı: iki tarama arasında en az 60 dakika olmalı.",
              }[outcome],
            };
          } catch (err) {
            syncMeta = {
              attempted: true,
              success: false,
              mode: "local_python",
              message: "Tam tarama sırasında bağlantı hatası oluştu, önbellekteki veriler gösteriliyor.",
            };
            console.warn("Live scraper refresh warning (falling back to cached data):", err);
          }
        } else {
          // Üretimde istek içinde senkron Python çalıştırılmaz; tarama GitHub Actions'a devredilir.
          const dispatch = await dispatchScrapeWorkflow();
          if (dispatch.status === "dispatched") {
            syncMeta = {
              attempted: true,
              success: true,
              mode: "github_actions_dispatch",
              message:
                "Canlı tarama GitHub Actions üzerinde başlatıldı! Yaklaşık 1-2 dakika içinde bülten ve Volleybox verileri güncellenecektir.",
            };
          } else if (dispatch.status === "failed") {
            syncMeta = {
              attempted: true,
              success: false,
              mode: "github_actions_dispatch",
              message: dispatch.httpStatus
                ? `Canlı tarama tetiklenemedi (Durum kodu: ${dispatch.httpStatus}). Lütfen daha sonra tekrar deneyin.`
                : "Canlı tarama servisine bağlanırken bir hata oluştu.",
            };
          } else {
            syncMeta = {
              attempted: true,
              success: false,
              mode: "github_actions_cron",
              message:
                "Bulut ortamında canlı fikstür ve Volleybox taraması GitHub Actions ile periyodik çalışmaktadır.",
            };
          }
        }
      }
    }

    if (isCityHidden(citySlug)) return NextResponse.json({ error: "Bu il için fikstür bulunamadı." }, { status: 404 });
    // Paylaşılan sunucu önbelleğini yalnızca yetkili yenileme (admin/editor refresh=1) temizler.
    // Anonim _t / no-cache sorgularının önbelleği silmesi DoS ve CPU tüketimine yol açar.
    if (refresh === "1" && isAdminAuthorized) {
      const { clearSupabaseFixturesCache } = await import("@/utils/supabaseFixtures");
      clearSupabaseFixturesCache();
    }
    const data = await loadFixtures(citySlug);
    const filterCategory = category && category !== "Tümü" ? category : null;
    const filterAgeGroup = ageGroup && ageGroup !== "Tümü" ? ageGroup : null;
    const filterGender = gender && gender !== "Tümü" ? gender : null;
    const filterHall = hall && hall !== "Tümü" ? hall : null;
    const filterStatus = status && status !== "Tümü" ? status : null;
    const hasFilters = Boolean(
      filterCategory || filterAgeGroup || filterGender || filterHall || filterStatus || date || searchQuery
    );

    const matches = hasFilters
      ? data.matches.filter((m) => {
          if (filterCategory && m.category !== filterCategory) return false;
          if (filterAgeGroup && m.age_group !== filterAgeGroup) return false;
          if (filterGender && m.gender !== filterGender) return false;
          if (filterHall && m.hall !== filterHall) return false;
          if (filterStatus && m.status !== filterStatus) return false;
          if (date && m.date !== date) return false;
          if (searchQuery) {
            return (
              trIncludes(m.home_team || "", searchQuery) ||
              trIncludes(m.away_team || "", searchQuery) ||
              trIncludes(m.hall || "", searchQuery) ||
              trIncludes(m.category || "", searchQuery)
            );
          }
          return true;
        })
      : data.matches;

    const headers: Record<string, string> = {};
    if (refresh === "1" && isAdminAuthorized) {
      headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
    } else {
      // Bu rota maçları ve puan durumunu deploy beklemeden Supabase'den (ve admin override'larından) okur,
      // bu yüzden 24 saatlik CDN önbelleği deploy'suz importları ve elle düzeltmeleri gizliyordu.
      // s-maxage=270 + instance içi 30 sn paylaşım = yeni skorlar en geç ~5 dakikada görünür.
      headers["Cache-Control"] = "public, s-maxage=270, stale-while-revalidate=600";
    }

    return NextResponse.json(
      {
        city: data.city || "İstanbul",
        title: data.title || "TVF İstanbul Genç & Yıldız Kızlar Süper Lig",
        updated_at: data.updated_at,
        last_attempt_at: data.last_attempt_at,
        last_success_at: data.last_success_at,
        content_changed_at: data.content_changed_at,
        refresh_state: data.refresh_state,
        total_matches: matches.length,
        unfiltered_total: data.total_matches,
        source: data.source,
        data_source: data.data_source,
        filters: data.filters,
        matches,
        standings: data.standings || {},
        sync: syncMeta,
      },
      { headers }
    );
  } catch (error) {
    console.error("API Error:", error);
    return NextResponse.json(
      { error: "Fikstür verisi okunurken hata oluştu." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
