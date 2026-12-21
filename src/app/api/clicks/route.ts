import { connection } from "next/server";

import { handleClicksPost } from "@/lib/api";

export async function POST(request: Request): Promise<Response> {
  await connection();
  return handleClicksPost(request);
}
