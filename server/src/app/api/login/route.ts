import { getUser, getUsers } from "../../../../lib/db/neon/db";
import { createJWT } from "../../../../lib/jwt/jwtms";

export async function POST(): Promise<Response> {
  const user = await getUser("M@gmail.com", "123456");

  // const user_id = "user-1";
  // const installation_id = "410a74ad-f245-42ae-98e5-1a96e87950fc";
  // const token_id = "";
  // const jwt = await createJWT(user_id, installation_id, token_id);

  return Response.json(user);
}
