import { Metadata } from "next";
import { notFound } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { getInitialFixturesResolved as getInitialFixtures } from "@/utils/loadFixtures";
import { getCityNameFromSlug, isValidCitySlug, getAllCitiesList } from "@/utils/cityHelper";
import { slugify } from "@/utils/slugify";

export const revalidate = 900;

export function generateStaticParams() {
  const cities = getAllCitiesList();
  return cities
    .filter((c) => (c.matches_count || 0) > 0)
    .map((c) => ({ city: c.slug }));
}

interface PageProps {
  params: Promise<{ city: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { city } = await params;
  const citySlug = slugify(city);
  const cityName = getCityNameFromSlug(citySlug);

  const title = `${cityName} Voleybol Şampiyonları`;
  const description = `${cityName} ili Genç ve Yıldız Kızlar altyapı voleybol ligleri şampiyonları.`;
  const url = `https://altyapivoleybol.com.tr/sampiyonlar/${citySlug}`;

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

export default async function CityChampionsPage({ params }: PageProps) {
  const { city } = await params;
  const citySlug = slugify(city);

  if (!isValidCitySlug(citySlug)) {
    notFound();
  }

  const initialData = await getInitialFixtures(citySlug);
  return <DashboardClient initialData={initialData} initialTab="champions" initialCity={citySlug} />;
}
