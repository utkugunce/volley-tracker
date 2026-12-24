import { Metadata } from "next";
import { DashboardClient } from "@/components/DashboardClient";
import { getInitialHomeFixtures } from "@/utils/loadFixtures";

export const revalidate = 900;

export function generateMetadata(): Metadata {
  const title = "2026/27 İl Şampiyonları";
  const description =
    "TVF 81 İl Temsilciliği Genç ve Yıldız Kızlar altyapı voleybol liglerinde şampiyonluğu kesinleşen kulüpler.";
  const url = "https://altyapivoleybol.com.tr/sampiyonlar";

  return {
    title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      locale: "tr_TR",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function ChampionsPage() {
  // Bu sekme maç listesi çizmez: hafif veriyle açılır, tam veri ilk boyamadan sonra tamamlanır.
  const initialData = await getInitialHomeFixtures();
  return <DashboardClient initialData={initialData} initialTab="champions" initialDataPartial />;
}
