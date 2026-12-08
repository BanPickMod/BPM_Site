import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLang } from "@/lib/i18n/config";
import { Workbench } from "@/components/workshop/Workbench";

export async function generateMetadata({ params }: PageProps<"/[lang]/workshop">): Promise<Metadata> {
  const { lang } = await params;
  return { title: lang === "ko" ? "병기창" : "Armory", description: lang === "ko" ? "공성 전차를 조립하고 도색하는 팬 제작 모형 조립실" : "Assemble and paint a fan-made Crucio Siege Tank model" };
}
export default async function WorkshopPage({ params }: PageProps<"/[lang]/workshop">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return <Workbench lang={lang} />;
}
