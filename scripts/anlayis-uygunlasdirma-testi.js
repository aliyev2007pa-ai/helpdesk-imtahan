/**
 * Anlayis uygunlasdirmasinin yoxlanmasi — Gemini-ye EHTIYAC YOXDUR.
 *
 * Isletmek: node scripts/anlayis-uygunlasdirma-testi.js
 *
 * Niye var (07.12.2026): sual ucu modelden 19 sual aldi ve 19-u da
 * `concept_name` uygun gelmediyi ucun atildi — bir axsamin payi bos
 * yere getdi. Mentiq ucpillelidir (etiket -> tam ad -> sozlere gore)
 * ve bu fayl onun hallarini yoxlayir. Mentiqi deyisirsen, bunu isled.
 *
 * DIQQET: buradaki mentiq `src/app/api/lessons/[id]/questions/route.ts`
 * icindekinin EYNISI olmalidir. Orada deyisiklik edirsen, burada da et.
 */
// Uc pilleli uygunlasdirmanin YOXLANMASI (Gemini-ye ehtiyac yoxdur).
// Ders 29-un heqiqi anlayis adlari isledilir.
const names=["Matriçli printerlər","Termo printerlər","Şırnaqlı (Inkjet) printerlər",
             "Lazer printerlər","Lazer çapının mərhələləri","Virtual printerlər"];
const group=names.map((n,i)=>({id:`id${i+1}`,name:n,topic_id:null}));

const byRef=(ref)=>{ if(!ref) return undefined;
  const m=/^\s*\[?\s*c\s*(\d{1,2})\s*\]?\s*$/i.exec(ref); if(!m) return undefined;
  const c=group[Number(m[1])-1]; return c?{id:c.id}:undefined; };
const words=(v)=>v.toLowerCase().replace(/ə/g,"e").replace(/ı/g,"i").replace(/ş/g,"s")
  .replace(/ç/g,"c").replace(/ğ/g,"g").replace(/ü/g,"u").replace(/ö/g,"o").replace(/İ/g,"i")
  .split(/[^a-z0-9]+/).filter(w=>w.length>1);
const byName=new Map(group.map(c=>[c.name.trim().toLowerCase(),{id:c.id}]));
const wordList=group.map(c=>({set:new Set(words(c.name)),value:{id:c.id}}));
const byFuzzy=(name)=>{ const mine=new Set(words(name)); if(mine.size===0) return undefined;
  const fits=(a,b)=>[...a].every(w=>b.has(w));
  const h=wordList.filter(n=>fits(mine,n.set)||fits(n.set,mine)); return h.length===1?h[0].value:undefined; };
const match=(ref,name)=>byRef(ref)??byName.get((name||"").trim().toLowerCase())??byFuzzy(name||"");

const cases=[
  ["c1","Matriçli printerlər","id1","etiket duz"],
  ["[c3]","her hansi sey","id3","etiket mötərizəli"],
  [" C6 ","","id6","etiket bosluqlu+boyuk"],
  [undefined,"Termo printerlər","id2","tam ad"],
  [undefined,"termo printerler","id2","diakritiksiz ad -> yaxinlasdirma"],
  [undefined,"Şırnaqlı printerlər","id3","eksik ad -> yaxinlasdirma"],
  [undefined,"Lazer çapının mərhələləri!","id5","noqteleme ferqi"],
  ["c9","yoxdur",null,"olmayan etiket + olmayan ad -> ATILIR"],
  [undefined,"tamamile basqa movzu",null,"uygun olmayan ad -> ATILIR"],
  [undefined,"printerlər",null,"iki anlayisa uyan ad -> ATILIR (dogru davranis)"],
];
let pass=0;
for(const [ref,name,expect,label] of cases){
  const got=match(ref,name); const id=got?got.id:null;
  const ok=id===expect; if(ok) pass++;
  console.log(`${ok?"KECDI ":"KECMEDI"}  ${label.padEnd(44)} -> ${id ?? "atilir"}${ok?"":"  (gozlenilen: "+(expect??"atilir")+")"}`);
}
console.log(`\n${pass}/${cases.length} hal dogru.`);
