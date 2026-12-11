import { get_signin_key, get_signin_key_by_uuid } from "../../../../lib/sigining_key/kms";

export async function POST(): Promise<Response> {
  // const SIGNING_KEY = await get_signin_key_by_uuid(
  //   "96b4e2b7-cfbb-49a7-9f0f-5ffae12c38e9",
  // );
  const SIGNING_KEY = await get_signin_key();
  return Response.json({ SIGNING_KEY });
}
