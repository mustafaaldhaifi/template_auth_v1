import { get_signin_key } from "../../../../jwt/kms";


export async function POST(): Promise<Response> {

  // await add_signin_key();
  const signin_key = await get_signin_key(1);
  if (!signin_key) {
    return Response.json({ error: "Signing key not found" }, { status: 404 });
  }

  const { JWT_KEY_ID, JWT_KEY_IAT, JWT_KEY_EXP ,JWT_KEY } = signin_key;
  return Response.json({ JWT_KEY_ID, JWT_KEY_IAT, JWT_KEY_EXP ,JWT_KEY});
}

// export async function POST(): Promise<Response> {

//   const signin_key = await get_signin_key();
  
//   return new Response(null, { status: 204 })
// }
