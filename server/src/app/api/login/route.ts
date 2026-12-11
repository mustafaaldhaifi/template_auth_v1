import { add_signin_key, get_signin_key, get_signin_key_by_uuid } from "../../../../jwt/kms";

export async function POST(): Promise<Response> {
  // const JWT_KEY = await get_signin_key_by_uuid('89d5ac22-00bc-4c83-b240-232f60e583ca');
  const JWT_KEY = await get_signin_key();

  // const signin_key = await get_signin_key(1);
  // if (!signin_key) {
  //   return Response.json({ error: "Signing key not found" }, { status: 404 });
  // }

  // const { JWT_KEY_ID, JWT_KEY_IAT, JWT_KEY_EXP ,JWT_KEY } = signin_key;
  return Response.json({ JWT_KEY });
}

// export async function POST(): Promise<Response> {

//   const signin_key = await get_signin_key();

//   return new Response(null, { status: 204 })
// }
