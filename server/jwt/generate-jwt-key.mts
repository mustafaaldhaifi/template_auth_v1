// import { randomBytes, randomUUID } from "node:crypto";
// import { decrypt, encrypt } from "./crypto.ts";
// import { RedisREAD, RedisWrite, read_all_signin_keys } from "./redis.ts";
// import { SignJWT } from "jose";
import { add_signin_key } from "./kms";


await add_signin_key(0);



// /**
//  * Reads and decrypts the key selected by the supplied Redis ID.
//  * 1. Read and print the stored Base64 value.
//  * 2. Decode and decrypt it, then print the original payload.
//  */
// async function process_read_decrypt__JWT_KEY(key: string) {
//   // STEP 1: Fetch the stored value using the caller's ID.
//   const JWT_KEY_STRING_DATA_ENCRYPTED_DECODED = await RedisREAD(key);

//   process.stdout.write(
//     `JWT_KEY_STRING_DATA_ENCRYPTED_DECODED=${JWT_KEY_STRING_DATA_ENCRYPTED_DECODED}\n`,
//   );
//   // STEP 2: Decode and decrypt the same value.
//   const JWT_KEY_STRING_DATA_ENCRYPTED_DECODED_ENCODED = JSON.parse(
//     Buffer.from(JWT_KEY_STRING_DATA_ENCRYPTED_DECODED, "base64").toString(
//       "utf8",
//     ),
//   );

//   const decrypted = decrypt(JWT_KEY_STRING_DATA_ENCRYPTED_DECODED_ENCODED);

//   return JSON.parse(decrypted) as {
//     JWT_KEY: string;
//     JWT_KEY_IAT: number;
//     JWT_KEY_EXP: number;
//   };
// }

// const kid = "476cea5b-6656-4b29-9760-8081f2edf79a";
// // await process_encrypt_store_JWT_KEY();

// const keyData = await process_read_decrypt__JWT_KEY(kid);

// // const keyData = await process_read_decrypt__JWT_KEY("معرف_المفتاح");
// const now = Math.floor(Date.now() / 1000);

// if (now >= keyData.JWT_KEY_EXP) {
//   throw new Error("Signing key has expired");
// }

// async function login(sub: string) {
//   const access_token = await new SignJWT({ sub: "user-123" })
//     .setProtectedHeader({
//       kid: kid,
//       alg: "HS256",
//       typ: "at",
//       kiat: keyData.JWT_KEY_IAT,
//     })
//     .setIssuedAt(now)
//     .setExpirationTime(now + 5 * 60)
//     .sign(Buffer.from(keyData.JWT_KEY, "hex"));

//   const refresh_token = await new SignJWT({ sub: "user-123" })
//     .setProtectedHeader({
//       kid: kid,
//       alg: "HS256",
//       typ: "rt",
//       kiat: keyData.JWT_KEY_IAT,
//     })
//     .setIssuedAt(now)
//     .setExpirationTime(now + 30 * 24 * 60 * 60)
//     .sign(Buffer.from(keyData.JWT_KEY, "hex"));

//   return {
//     at: access_token,
//     rt: refresh_token,
//   };
// }

// const loginData = await login("user-1");

// console.log(`access_token=${loginData.at}`);
// console.log(`refresh_token=${loginData.rt}`);

// // process.stdout.write(`JWT_KEY = ${jwt_signing_key_data.JWT_KEY}\n\n`);
