import { createJWT } from "../../../../lib/jwt/jwtms";

export async function POST(): Promise<Response> {

  const jwt = await createJWT();

  return Response.json({ jwt });
}
