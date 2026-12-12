import { getUsers } from "../../../../lib/db/neon/db";
import { createJWT } from "../../../../lib/jwt/jwtms";

export async function POST(): Promise<Response> {
  
  const email = '';
  const password = ''
  const users =await getUsers()

  return Response.json(users);
}
