/**
 * `verifiedUserId`-in YERLI yolunu yoxlayir (bax src/lib/supabase/claims.ts).
 *
 * Sual: `getClaims(token, { keys })` hequiqeten oz icinde dogrulayirmi,
 * yoxsa sessizce Supabase-e gedirmi? Burada OZ ES256 acarimizi uredib oz
 * tokenimizi imzalayiriq. Supabase bu tokeni tanimir — demeli cavab
 * gelirse, dogrulama YERLI olmusdur.
 *
 * Isletmek: node scripts/yerli-token-dogrulama-testi.js
 */
const crypto = require("crypto");

function b64url(buf) {
  return Buffer.from(buf).toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

(async () => {
  const { createClient } = await import("@supabase/supabase-js");

  // 1) Oz ES256 acar cutumuz.
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const jwk = publicKey.export({ format: "jwk" });
  const kid = "test-acar-1";

  // 2) Oz tokenimiz.
  const header = { alg: "ES256", typ: "JWT", kid };
  const payload = {
    sub: "11111111-2222-3333-4444-555555555555",
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const signingInput =
    `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = crypto.sign("sha256", Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: "ieee-p1363", // JWT ES256 formati
  });
  const token = `${signingInput}.${b64url(sig)}`;

  // 3) Client qurulur. Sebeke tamamile kesilir: fetch cagirilsa test dusur.
  let networkCalls = 0;
  const client = createClient(
    "https://nə-olursa-olsun.supabase.co",
    "anon-acar-yerine",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (...args) => {
          networkCalls++;
          throw new Error("SEBEKE CAGIRISI OLDU: " + String(args[0]));
        },
      },
    },
  );

  const { data, error } = await client.auth.getClaims(token, {
    keys: [{ ...jwk, kid, alg: "ES256", use: "sig", key_ops: ["verify"] }],
  });

  const sub = data && data.claims && data.claims.sub;
  const ok = sub === payload.sub && networkCalls === 0;
  console.log("gelen sub       :", sub);
  console.log("sebeke cagirisi :", networkCalls);
  console.log("xeta            :", error ? error.message : "yox");
  console.log(ok
    ? "KECDI — token yerli dogrulandi, Supabase-e hec bir sorgu getmedi."
    : "DUSDU — yerli dogrulama islemir, kod ehtiyat yola (getUser) duser.");

  // 4) Saxta imza qebul edilmemelidir.
  const bad = `${signingInput}.${b64url(Buffer.alloc(64, 7))}`;
  const { data: badData } = await client.auth.getClaims(bad, {
    keys: [{ ...jwk, kid, alg: "ES256", use: "sig", key_ops: ["verify"] }],
  });
  console.log(
    badData && badData.claims
      ? "TEHLUKE — saxta imza qebul edildi!"
      : "KECDI — saxta imza red edildi.",
  );

  process.exit(ok && !(badData && badData.claims) ? 0 : 1);
})();
