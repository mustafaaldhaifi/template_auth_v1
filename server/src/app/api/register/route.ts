import { addUser, getUsers } from "../../../../lib/db/neon/db";
import { createJWT } from "../../../../lib/jwt/jwtms";

export async function POST(): Promise<Response> {
  const email = "M@gmail.com";
  const password = "123456";
  // const users =await getUsers()
  const rows = await addUser("MUSTAFA", "AL-DHAIFI", email, password);

  return Response.json(rows);
}
