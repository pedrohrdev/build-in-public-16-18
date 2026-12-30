import { connection } from "next/server";
import DashboardView from "@/components/dashboard";
import { localToday } from "@/lib/format";

export default async function Home() {
  await connection();
  return <DashboardView today={localToday()} />;
}
