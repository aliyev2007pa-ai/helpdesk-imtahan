/**
 * Sehifelerin ARXA terefdeki sorgu suresini olcur.
 *
 * Istifadeci (07.12.2026) "sayfalar arasi gecislerde donmalar var,
 * sinavda cevap verince kasilma oluyor" dedi. Brauzerdeki gecis
 * olculmusdu (5-6 ms), demeli yavaslik ARXA terefdedir: her sehife
 * acilanda Supabase-e gedis-gelis. Bu betik o gedis-gelisleri
 * tek-tek olcur ki, hansinin agir oldugu bilinsin.
 *
 * Isletmek: node scripts/sorgu-suresi-olcumu.js
 */
const fs=require("fs"),path=require("path");
for(const line of fs.readFileSync(path.join(__dirname,"..",".env.local"),"utf8").split(/\r?\n/)){
  const m=/^([A-Z0-9_]+)=(.*)$/.exec(line.trim()); if(m) process.env[m[1]]=m[2].trim();
}
const URL=process.env.NEXT_PUBLIC_SUPABASE_URL, SRK=process.env.SUPABASE_SERVICE_ROLE_KEY;
const H={apikey:SRK,Authorization:`Bearer ${SRK}`,"Content-Type":"application/json"};

async function time(label, run, times=5){
  const ms=[];
  for(let i=0;i<times;i++){ const t=Date.now(); await run(); ms.push(Date.now()-t); }
  ms.sort((a,b)=>a-b);
  const med=ms[Math.floor(ms.length/2)];
  console.log(`${label.padEnd(42)} orta=${String(med).padStart(5)} ms   (${ms.join(", ")})`);
  return med;
}
const get=(p)=>fetch(`${URL}/rest/v1/${p}`,{headers:H}).then(r=>r.text());
const rpc=(fn,body={})=>fetch(`${URL}/rest/v1/rpc/${fn}`,{method:"POST",headers:H,body:JSON.stringify(body)}).then(r=>r.text());

(async()=>{
  console.log("--- tek-tek sorgular (service role, Frankfurt) ---");
  await time("get_analytics() RPC", ()=>rpc("get_analytics"));
  await time("lessons siyahisi", ()=>get("lessons?select=id,lesson_number,title,status&order=lesson_number"));
  await time("is_admin() RPC", ()=>rpc("is_admin"));
  await time("son bitmis imtahan", ()=>get("exams?finished_at=not.is.null&select=id,score_percent,finished_at&order=finished_at.desc&limit=1"));
  await time("emal olunan ders", ()=>get("lessons?status=not.in.(ready,failed)&select=id,lesson_number,title,status&limit=1"));
  const ex="46355996-42e5-4475-80df-3a65ee7dbbde";
  await time("imtahan + cavablar", ()=>get(`exam_answers?exam_id=eq.${ex}&select=question_id,answer,score,is_correct`));
  console.log("\n--- esas sehifenin HEQIQI yuku (paralel) ---");
  await time("home: get_analytics + son imtahan + emal", ()=>Promise.all([
    rpc("get_analytics"),
    get("exams?finished_at=not.is.null&select=id,score_percent,finished_at&order=finished_at.desc&limit=1"),
    get("lessons?status=not.in.(ready,failed)&select=id,lesson_number,title,status&limit=1"),
  ]));
  await time("dersler: lessons + is_admin + analytics", ()=>Promise.all([
    get("lessons?select=id,lesson_number,title,status&order=lesson_number"),
    rpc("is_admin"), rpc("get_analytics"),
  ]));
})();
