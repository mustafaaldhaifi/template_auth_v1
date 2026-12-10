import { add_signin_key } from "../../../../jwt/kms";

export async function POST(): Promise<Response> {

  await add_signin_key(0);
  
  return new Response(null, { status: 204 })
}
