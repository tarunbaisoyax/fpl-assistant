import SquadBuilder from "@/components/SquadBuilder";
import { getFplData } from "@/lib/data";

export default async function Home() {
  return <SquadBuilder data={await getFplData()} />;
}
