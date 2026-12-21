import { connection } from "next/server";

import { handleStatsGet } from "@/lib/api";

export async function GET(): Promise<Response> {
  await connection();
  return handleStatsGet();
}
