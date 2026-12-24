import type { Metadata } from "next";
import SquadBuilder from "@/components/SquadBuilder";
import { getFplData } from "@/lib/data";

export const metadata: Metadata = { title: "Squad builder" };

export default async function BuilderPage() {
  return <SquadBuilder data={await getFplData()} />;
}
