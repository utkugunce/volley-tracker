import { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLeagueData } from "@/utils/leagueData";
import { LeagueHubClient } from "@/components/league/LeagueHubClient";
import { slugify } from "@/utils/slugify";
import { readAllCityFiles } from "@/utils/cityFiles";

export const revalidate = 300;

interface PageProps {
  params: Promise<{ slug: string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!slug || slug.length === 0) {
    return { title: "Lig Sayfası" };
  }

  const citySlug = slug[0];
  const leagueSlug = slug.length > 1 ? slug[1] : slug[0];

  const league = getLeagueData(citySlug, leagueSlug);
  if (!league) {
    return {
      title: "Lig Bulunamadı",
    };
  }

  const title = `${league.leagueName} Puan Durumu, Fikstür & İstatistikler`;
  const description = `${league.city} ili ${league.category} güncel puan durumu, fikstür maç programı, kesinleşmiş maç sonuçları ve kulüp istatistikleri.`;
  const canonicalUrl = `https://altyapivoleybol.com.tr/lig/${league.citySlug}/${league.leagueSlug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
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

export function generateStaticParams() {
  return readAllCityFiles().flatMap(({ slug, data }) => {
    const citySlug = slugify(data.city || slug);
    return (data.filters?.categories || [])
      .filter((category) => category !== "Tümü")
      .map((category) => ({ slug: [citySlug, slugify(category)] }));
  });
}

export default async function LeagueSlugPage({ params }: PageProps) {
  const { slug } = await params;
  if (!slug || slug.length === 0) {
    notFound();
  }

  const citySlug = slug[0];
  const leagueSlug = slug.length > 1 ? slug[1] : slug[0];

  const league = getLeagueData(citySlug, leagueSlug);
  if (!league) {
    notFound();
  }

  return <LeagueHubClient league={league} />;
}
