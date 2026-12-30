import { connection } from "next/server";
import { GET as readConfig } from "@mustafaaldhaifi/auth-server/auth-config";

export async function GET() {
  await connection();
  return readConfig();
}
