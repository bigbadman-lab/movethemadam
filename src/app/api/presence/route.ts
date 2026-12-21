import { connection } from "next/server";

import { handlePresencePost } from "@/lib/api";

export async function POST(request: Request): Promise<Response> {
  await connection();
  return handlePresencePost(request);
}
