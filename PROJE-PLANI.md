# Helpdesk İmtahan — Videodan Sınav Uygulaması

> Bu dosya projenin tam tarifidir. Bu dosyayı okuyan Claude Code, başka
> hiçbir bilgiye ihtiyaç duymadan projeyi fazlardaki sırayla kurabilir.
> Fazları sırayla uygula; bir fazı bitirmeden sonrakine geçme. Her fazın
> sonunda "Hız kontrolü" (Bölüm 6.8) ve "Güvenlik kontrolü" (Bölüm 6.9)
> adımlarını mutlaka yap; ikisinden biri geçmezse sonraki faza geçme.
>
> **Repo herkese açık (public) olacak.** Hiçbir şifre, anahtar, token veya
> kişisel e-posta adresi hiçbir commit'e girmemeli — git geçmişine giren
> bir sır silinse bile görünür kalır. Kurallar Bölüm 6.9'da.

## 1. Proje nedir

Kullanıcı Azerice bir helpdesk kursu izliyor (yaklaşık 70-80 ders video). Her
dersi izledikten sonra videoyu bu siteye telefondan yükler. Gemini videoyu
izler; konuşmayı metne, önemli görüntüleri (kablo, port, konnektör, renk,
etiket) fotoğrafa ayırır ve **sadece o dersin içeriğinden** soru bankası
üretir. Kullanıcı tek ders sınavı, izlediği bütün derslerden karışık sınav
ve sadece yanlışlarından oluşan sınav çözer. Analiz sayfası her ders ve her
konu için ne kadar bildiğini dürüst biçimde gösterir — kullanıcı iş
mülakatında "neyi ne kadar biliyorum" sorusuna bu sayfaya bakarak cevap
verebilmeli.

Temel ilkeler:
- **Arayüz tamamen Azerice.** Türkçe metin olmayacak. Kod içindeki isimler İngilizce.
- **Tamamen ücretsiz:** Vercel Hobby + Supabase Free + Gemini API ücretsiz katman.
- **Önce telefon.** Kullanıcı siteyi işte telefondan kullanır; her ekran önce mobil için tasarlanır, masaüstünde de düzgün görünür.
- **Akıcılık en önemli şart.** Sayfa geçişleri anında olmalı, hiçbir ekran donmamalı. Video işleme birkaç dakika sürebilir (kabul edildi), ama bu süre boyunca arayüz kullanılabilir kalmalı.
- **Sorular dersin dışına çıkmaz.** Kullanıcı henüz izlemediği dersten soru görmez. Yapay zekanın ders dışından eklediği sorular ayrıca etiketlenir.

## 2. Kullanıcılar ve yapabilecekleri

- **Admin (kullanıcının kendisi):**
  - Ders videosu yükler (ders numarası + video dosyası), işlemenin ilerlemesini izler, başarısız adımı yeniden dener.
  - Bütün sınav türlerini çözer, analiz sayfasını görür.
  - Hatalı soruyu "Bu sual səhvdir" ile devre dışı bırakır.
  - Davet listesine e-posta ekler/çıkarır (davet edilen kişi kayıt olabilir).
- **Davetli öğrenci:**
  - Sadece davet edilmiş e-postayla kayıt olabilir.
  - Admin'in yüklediği derslerin sınavlarını çözer; kendi ilerlemesi ve analizi ayrıdır.
  - Video yükleyemez, davet yönetemez.
- **Ziyaretçi (giriş yapmamış):** sadece giriş ve kayıt sayfasını görür.

## 3. Ekranlar / sayfalar

URL yolları ASCII ve Azerice. Alt kısımda sabit bir mobil menü (bottom nav):
**Əsas · Dərslər · İmtahan · Analiz**. Masaüstünde aynı menü üstte veya solda.

| Sayfa | URL | İçerik |
|---|---|---|
| Giriş | `/giris` | E-posta + şifre. "Qeydiyyat" linki. |
| Kayıt | `/qeydiyyat` | E-posta + şifre + ad. E-posta davet listesinde yoksa: "Bu e-poçt dəvət olunmayıb." |
| Ana sayfa | `/` | Bugünkü özet: toplam bilgi yüzdesi, son sınav sonucu, "Səhvlərim" sayısı, hızlı butonlar (Yeni dərs yüklə, Qarışıq imtahan, Səhvlərim). İşlenmekte olan ders varsa ilerleme kartı. |
| Dersler | `/dersler` | Ders listesi (numara, başlık, durum rozeti, soru sayısı, bilgi yüzdesi çubuğu). Admin için "Yeni dərs" butonu. |
| Ders yükle | `/dersler/yeni` | Ders numarası alanı + "Video seç" (`accept="video/*"`). Yükleme ve işleme ilerleme çubuğu, adım adım durum metni. |
| Ders detayı | `/dersler/[id]` | Özet, konu kavramları listesi, kesilen fotoğraflar galerisi, soru sayısı (dərsdən / AI), "Bu dərsdən imtahan" butonu. Admin: soruları listele, devre dışı olanları gör, işlemeyi yeniden çalıştır. |
| Sınav başlat | `/imtahan` | Mod seçimi: **Tək dərs**, **Qarışıq** (ders aralığı seçilebilir: hepsi veya "1-20" gibi), **Səhvlərim**. Qarışık ve Səhvlərim için soru sayısı seçimi (10 / 20 / 30 / 50, varsayılan 30). "AI suallarını daxil et" anahtarı (varsayılan açık). |
| Sınav | `/imtahan/[id]` | Tek soru ekranı, üstte ilerleme (12/30). Soru, varsa fotoğraf, şıklar veya metin alanı. Kapalı uçlu sorularda cevaptan hemen sonra doğru/yanlış + açıklama + "dərsdə 12:34" kaynağı. "Bu sual səhvdir" küçük butonu. "Növbəti" butonu. |
| Sonuç | `/imtahan/[id]/netice` | Genel yüzde, konu bazında doğru/zayıf dağılımı ("Kabellər: 80% düz, 20% zəif"), yanlış yapılan sorular ve doğruları, açık uçlu cevapların puanı ve geri bildirimi. "Səhvləri təkrarla" butonu. |
| Analiz | `/analiz` | Bölüm 6.5'teki her şey. |
| Ayarlar | `/parametrler` | Profil, çıkış. Admin için: davet listesi yönetimi, Gemini kullanım sayacı (bugün kaç çağrı yapıldı). |

## 4. Teknoloji seçimleri

| Katman | Seçim | Neden |
|---|---|---|
| Frontend + backend | Next.js (App Router, TypeScript) | Vercel'de doğal çalışır, istemci tarafı sayfa geçişi + prefetch ile anlık geçiş. |
| Stil | Tailwind CSS | Hızlı, hafif, ek çalışma zamanı yükü yok. |
| Veritabanı | Supabase Postgres (Free) | Kullanıcının seçimi. 500 MB veritabanı bu proje için fazlasıyla yeter. |
| Kimlik doğrulama (auth) | Supabase Auth, e-posta + şifre | Kayıt sadece davet listesindeki e-postalara açık (Bölüm 6.1). |
| Dosya depolama | Supabase Storage, private bucket `frames` | Sadece videodan kesilen küçük fotoğraflar. Free planda tek dosya sınırı 50 MB, toplam 1 GB; fotoğraflar bunun çok altında kalır. |
| Video depolama | **Yok** — video telefondan doğrudan Gemini Files API'ye gider | Supabase Free 50 MB/dosya sınırı ders videoları için yetersiz. Gemini dosyaları ~48 saat sonra kendisi siler; işlendikten sonra videoya ihtiyaç yok. |
| Yapay zeka | Gemini API ücretsiz katman, `@google/genai` SDK | Video girişi destekliyor, Files API ücretsiz katmanda dosya başına 2 GB'a kadar kabul ediyor. |
| Model | `GEMINI_MODEL` ortam değişkeni | Model adı koda gömülmez. Kurulumda Google AI Studio'da ücretsiz katmanda kullanılabilen güncel **Flash** modeli seçilir. |
| Doğrulama | `zod` | Gemini'den gelen JSON her zaman şemayla doğrulanır. |
| Hosting | Vercel Hobby, region `fra1` | Kullanıcının seçimi. Supabase projesi de Frankfurt'ta (`eu-central-1`) açılır; ikisi aynı bölgede olunca gecikme düşer. Bakü'ye en yakın seçenek. |
| Grafikler | Saf CSS/SVG (kütüphane yok) | Analiz sayfasındaki çubuklar ve trend çizgisi için ağır grafik kütüphanesi yüklenmez; akıcılık şartı. |

**Bilinen platform sınırları (tasarım bunlara göre yapıldı):**
- Vercel Hobby: bir sunucu fonksiyonu en fazla **300 sn** çalışır; istek gövdesi en fazla **4.5 MB**. Bu yüzden video Vercel üzerinden tek parça geçmez ve işleme birden çok kısa adıma bölünür.
- Supabase Free: proje **1 hafta hiç kullanılmazsa duraklatılır** (dashboard'dan tekrar açılır). Kullanıcı her gün kullanacağı için sorun değil; README'ye not düş.
- Gemini ücretsiz katman: dakikalık ve günlük istek sınırları var ve Google bunları değiştirebiliyor. Çağrı sayısı en aza indirilir (Bölüm 6.3). Ücretsiz katmanda gönderilen içerik Google tarafından ürün geliştirme için kullanılabilir — kullanıcı bunu biliyor.

## 5. Veri modeli

Tüm tablolar `public` şemasında, hepsinde RLS (Row Level Security) açık.
Değişiklikler `supabase/migrations/` altında SQL migration dosyaları olarak tutulur.

**profiles**
- `id uuid pk` → `auth.users.id`
- `display_name text`
- `role text check (role in ('admin','student')) default 'student'`
- `created_at timestamptz default now()`

**invites**
- `id uuid pk`, `email text unique not null` (küçük harfe çevrilmiş), `invited_by uuid → profiles`, `used_at timestamptz null`, `created_at`

**lessons**
- `id uuid pk`
- `lesson_number int unique not null` (kursun kaçıncı dersi)
- `title text` (Gemini önerir, admin düzenleyebilir)
- `duration_seconds int`
- `status text` — `uploading | analyzing | capturing_frames | generating_questions | ready | failed`
- `failed_step text null`, `error_message text null`
- `gemini_file_name text`, `gemini_file_uri text`, `gemini_file_expires_at timestamptz`
- `summary text` (Azerice kısa özet)
- `transcript text` (Azerice konuşma dökümü, zaman damgalı)
- `created_by uuid → profiles`, `created_at`, `updated_at`

**topics** — konu etiketleri, analizdeki "konu bazında" görünüm için
- `id uuid pk`, `name text unique` (Azerice, ör. "Kabellər", "Portlar", "Konnektorlar", "Şəbəkə", "Avadanlıq", "Əməliyyat sistemi"), `created_at`
- Gemini önce mevcut listeden seçer; uygun yoksa yeni konu önerir ve eklenir.

**concepts** — bir dersteki tek tek öğrenilecek şeyler (ör. "USB 3.0 portu")
- `id uuid pk`, `lesson_id → lessons on delete cascade`, `topic_id → topics`
- `name text`, `description text`, `timestamp_seconds int`

**frames** — videodan kesilen fotoğraflar
- `id uuid pk`, `lesson_id → lessons on delete cascade`, `concept_id → concepts null`
- `timestamp_seconds numeric`, `caption text`, `storage_path text null` (yüklenene kadar null)

**questions**
- `id uuid pk`, `lesson_id → lessons on delete cascade`, `concept_id → concepts null`, `topic_id → topics`
- `type text` — `mcq | image_mcq | true_false | open`
- `source text` — `lesson | ai_extra`
- `difficulty smallint` 1-3
- `prompt text`
- `options jsonb` (mcq/image_mcq: 4 şık dizisi; true_false: null)
- `correct_answer jsonb` (şık indeksi / true-false / open için örnek ideal cevap)
- `key_points jsonb` (open: puanlamada aranacak ana noktalar)
- `explanation text` (doğru cevabın neden doğru olduğu; ai_extra için kullanıcı dersi görmediğinden daha ayrıntılı)
- `evidence_seconds int null` (videoda nerede geçtiği; ai_extra için null)
- `frame_id → frames null` (image_mcq için zorunlu)
- `is_active boolean default true`, `flagged_by uuid null`, `flagged_at timestamptz null`
- `created_at`

**exams**
- `id uuid pk`, `user_id → profiles`
- `mode text` — `lesson | mixed | mistakes`
- `lesson_ids uuid[]`, `include_ai_extra boolean`, `question_ids uuid[]` (sınav başında sabitlenir, sırasıyla)
- `started_at`, `finished_at null`, `score_percent numeric null`

**exam_answers**
- `id uuid pk`, `exam_id → exams on delete cascade`, `question_id → questions`
- `user_answer jsonb`, `is_correct boolean null`, `score smallint null` (0-100)
- `grading_status text` — `graded | pending | skipped_flagged`
- `ai_feedback text null`, `answered_at`
- unique (`exam_id`, `question_id`)

**question_progress** — tekrar sistemi ve analiz için
- pk (`user_id`, `question_id`)
- `box smallint default 1` (1-5, Leitner kutusu), `attempts int`, `correct_count int`
- `recent_results smallint[]` (son 3 cevabın puanı, 0-100)
- `last_answered_at`, `last_wrong_at null`

**gemini_usage** — ücretsiz sınırı izlemek için
- `id`, `day date`, `kind text` (`analyze | questions | grade`), `lesson_id null`, `ok boolean`, `created_at`

**RLS kuralları:**
- `lessons, topics, concepts, frames, questions`: giriş yapmış herkes okur; sadece `role='admin'` yazar. `questions.is_active` güncellemesi ("Bu sual səhvdir") herkes yapabilir mi? → **Hayır**: öğrencinin işaretlemesi sadece o kişinin sınavından düşer; soruyu herkes için kapatmak admin işidir (Bölüm 6.6).
- `exams, exam_answers, question_progress`: herkes sadece kendi satırlarını okur/yazar.
- `invites`: sadece admin okur/yazar; kayıt kontrolü sunucuda service role ile yapılır.
- Storage `frames` bucket private; görüntüler kısa ömürlü imzalı URL (signed URL) ile verilir, sınav başında toplu üretilir.

## 6. İş kuralları

### 6.1 Davetli kayıt
- Supabase dashboard'da genel kayıt (public sign-up) kapalı.
- `/qeydiyyat` formu sunucu route'una (`/api/auth/register`) gider. Sunucu service role key ile `invites` tablosunda e-postayı arar; yoksa reddeder, varsa `auth.admin.createUser` ile kullanıcıyı oluşturur (e-posta onayı gerekmez), `profiles` satırını açar, `invites.used_at` doldurur.
- İlk admin: kullanıcının e-postası `ADMIN_EMAIL` ortam değişkeninde. Bu e-posta davet listesinde olmasa da kayıt olabilir ve `role='admin'` alır.
- Oturum uzun süreli kalır (telefonda bir kez giriş yeterli).

### 6.2 Video işleme hattı (pipeline)

Her adım ayrı bir sunucu çağrısıdır, her biri 300 sn'nin altında kalır, her
biri **tekrar çalıştırılabilir** (idempotent): yarıda kalırsa `lessons.status`
ve `failed_step` nerede kaldığını söyler, "Yenidən cəhd et" butonu o adımdan
devam eder. Hattı tarayıcıdaki bir **işlem yöneticisi** yürütür (kök layout'ta
duran bir React context); bu yüzden kullanıcı site içinde başka sayfaya
geçip sınav çözerken işlem devam eder. Ekranın her yerinde küçük bir ilerleme
göstergesi görünür.

1. **Ders kaydı:** `POST /api/lessons` → `status='uploading'`. Aynı `lesson_number` varsa uyar ("Bu dərs artıq var — yenidən emal edilsin?").
2. **Videoyu Gemini'ye yükle (Files API, resumable upload):**
   - Sunucu `POST /api/lessons/[id]/upload-session` ile Gemini'de resumable oturum açar (API anahtarı sunucuda kalır) ve tarayıcıya yükleme URL'sini döner. Tarayıcı dosyayı parça parça (ör. 8 MB) bu URL'ye gönderir, ilerleme çubuğu gerçek yüzdeyi gösterir.
   - **Faz 2'de ilk iş bunu dene.** Tarayıcıdan doğrudan yükleme CORS nedeniyle çalışmazsa yedek yol: tarayıcı ≤4 MB parçaları `/api/lessons/[id]/upload-chunk`'a gönderir, sunucu her parçayı Gemini oturumuna iletir (her çağrı kısa sürer, 4.5 MB sınırına takılmaz; parça boyutu 256 KB'ın katı olmalı). API anahtarı hiçbir koşulda tarayıcıya gönderilmez.
   - Yükleme bitince dosyanın `ACTIVE` durumuna geçmesi beklenir (sunucuda kısa aralıklı sorgu, ya da istemci her 5 sn'de bir sorar). `gemini_file_uri` ve son kullanma zamanı kaydedilir.
3. **Analiz (Gemini çağrısı #1):** `POST /api/lessons/[id]/analyze`. Videoyla birlikte istem gönderilir, cevap JSON şemasıyla (structured output) alınır:
   - `title`, `summary`, `transcript` (Azerice, `[mm:ss]` damgalı), `duration_seconds`
   - `concepts[]`: `name, topic, description, timestamp_seconds`
   - `frames[]`: videoda gösterilen her önemli görsel için `timestamp_seconds, caption, concept_name` — kablolar, portlar, konnektörler, renk kodları, model/versiyon etiketleri, ekran görüntüleri. Ders başına makul sayı: yoğunluğa göre 10-40.
   - Kayıt: concepts, topics (eşleştir / ekle), frames (`storage_path` boş).
4. **Fotoğraf kesme (tarayıcıda):** Video dosyası hâlâ tarayıcıda (File nesnesi) olduğundan, gizli bir `<video>` elemanı her `timestamp_seconds`'a gider, kare `<canvas>`'a çizilir, en uzun kenar 1280 px, WebP (yoksa JPEG) kalite ~0.75 ile sıkıştırılır ve Supabase Storage'a `frames/{lesson_id}/{frame_id}.webp` olarak yüklenir. Ağır iş ana arayüzü dondurmasın: kareler sırayla, aralarında `await` / `requestIdleCallback` ile işlenir.
   - Sayfa yenilenmiş veya kapatılmışsa File nesnesi kaybolur: ders `capturing_frames` durumunda kalır ve ders sayfasında "Davam etmək üçün eyni videonu yenidən seçin" butonu çıkar (yükleme tekrar yapılmaz, sadece kareler kesilir).
5. **Soru üretimi (Gemini çağrısı #2):** `POST /api/lessons/[id]/questions`. Video dosyası + kayıtlı kavramlar + kare listesi (`frame_id, timestamp, caption`) gönderilir. Uzun derste 300 sn'yi aşmamak için kavramlar gruplara bölünür (ör. 6 kavram/çağrı) ve her grup ayrı çağrı olur; işlem yöneticisi bunları sırayla çağırır. Çıktı zod ile doğrulanır; geçersiz soru atılır, geçerliler kaydedilir.
6. **Bitti:** `status='ready'`. Kullanıcıya bildirim: "Dərs 12 hazırdır — 34 sual". Gemini dosyası silinir (`files.delete`), zaten 48 saatte kendiliğinden silinirdi.

Gemini dosyası süresi dolduktan sonra 3 veya 5. adım yeniden denenirse arayüz videonun tekrar seçilmesini ister.

### 6.3 Soru üretim kuralları (Gemini istemine yazılacak)

Sistem istemi Azerice soru üretimini zorunlu kılar ve şunları söyler:
- **Kaynak kuralı:** `source='lesson'` olan her soru **sadece videoda söylenen veya gösterilen** bilgiyle cevaplanabilmeli. Videoda geçmeyen bilgi (ör. hoca bir standardın çıkış yılını söylemediyse yıl) bu sorulara giremez. Her lesson sorusunda `evidence_seconds` dolu olmalı.
- **Sayıyı yapay zeka belirler, içerik yoğunluğuna göre:** her kavram için **2-5 soru**, farklı türlerde (ör. bir port için: fotoğraftan tanıma, şıklı sürüm/hız sorusu, doğru-yanlış, bir de "açıkla" sorusu). 6 dakikalık hafif bir derste 10-15, yoğun bir derste 40+ soru olabilir. Sabit sayı yok.
- **Zorluk karışımı:** her derste kolay (tanım, isim) ve zor (renk kodu, versiyon farkı, hız, pin sayısı, hangi port neyle uyumlu gibi akılda kalması zor detaylar) sorular birlikte. Zor detay sorularına öncelik ver; ezber amaçlı.
- **image_mcq:** sadece verilen `frame_id`'lerden birine bağlanır; "Şəkildəki kabel hansıdır?" gibi. Fotoğrafta cevabı açıkça yazan bir etiket görünüyorsa soru farklı sorulur.
- **mcq:** tam 4 şık, tek doğru, çeldiriciler aynı konudan ve inandırıcı (rastgele saçma şık yok). Doğru şıkkın yeri rastgele.
- **open:** "Ətraflı izah edin" türü; `key_points` 2-5 ana nokta içerir.
- **ai_extra soruları:** toplam soruların yaklaşık **%10-20**'si. Dersin kavramlarıyla doğrudan ilgili, aynı seviyede (ileri seviye konuya atlamaz), ama derste söylenmemiş tamamlayıcı bilgi. `explanation` alanı kullanıcı bu bilgiyi hiç görmemiş varsayılarak yazılır.
- Her soruya bir `topic` ve `difficulty` atanır.

### 6.4 Sınav kuralları
- **Kapsam:** sınavlar sadece `status='ready'` derslerden ve `is_active=true` sorulardan oluşur — kullanıcı yüklemediği (izlemediği) dersten soru görmez.
- **Tək dərs:** o dersin bütün aktif soruları (en fazla 50), türler karışık sırada.
- **Qarışıq:** seçilen ders aralığından, seçilen sayı kadar soru. Seçim ağırlıklı rastgele: `box 1` → ağırlık 5, `box 2` → 4, ... `box 5` → 1, hiç sorulmamış → 3. Aynı konudan art arda 3'ten fazla soru gelmez; dersler arasında dağılım dengelenir.
- **Səhvlərim:** son cevabı yanlış olan veya `box ≤ 2` olan sorular, en yeni yanlış en önde.
- `include_ai_extra` kapalıysa `ai_extra` sorular hariç tutulur.
- Soru listesi sınav başında `exams.question_ids`'e sabitlenir (yarıda çıkıp dönünce aynı sınav devam eder).
- **Geri bildirim:** mcq / image_mcq / true_false cevaplanınca hemen doğru/yanlış, doğru cevap, açıklama ve "dərsdə 12:34" gösterilir. `ai_extra` sorularda küçük bir **"AI"** rozeti hem soruda hem açıklamada görünür.
- **Açık uçlu sorular:** cevap kaydedilir (`grading_status='pending'`), sınav sonunda **tek bir Gemini çağrısıyla toplu** puanlanır (çağrı tasarrufu). Her cevap 0-100 puan + 1-3 cümle Azerice geri bildirim alır; puan `key_points`'e göre verilir, eş anlamlı ifadeler kabul edilir. Gemini o an sınırdaysa sonuç sayfası "Qiymətləndirmə gözləyir" der ve sonra tekrar dener; sınavın geri kalanının sonucu bekletilmez.
- **Puan:** kapalı uçlu doğru = 100, yanlış = 0; açık uçlu = Gemini puanı. Sınav yüzdesi = puanların ortalaması. ≥70 puan "doğru" sayılır.
- **Tekrar kutusu (Leitner):** doğru (≥70) → `box + 1` (en fazla 5); yanlış → `box = 1`. `recent_results` son 3 puanı tutar.
- Bütün kurallar sunucuda / veritabanında uygulanır (doğru cevaplar soru ekranına gönderilmez; cevap kontrolü `POST /api/exams/[id]/answer` ile sunucuda yapılır ve sonuç döner). Akıcılık için bu çağrı küçük ve hızlı tutulur; arayüz cevabı anında "seçildi" gösterir, sonucu ~yüz milisaniyeler içinde boyar.

### 6.5 Analiz hesapları (`/analiz`)
- **Soru bilgi puanı:** `recent_results` ortalaması. Hiç sorulmamış soru hesaba katılmaz, ama ayrıca "Kapsam" olarak sayılır.
- **Ders / konu bilgi yüzdesi:** o ders/konudaki sorulmuş aktif soruların bilgi puanı ortalaması.
- **Kapsam yüzdesi:** o ders/konudaki aktif soruların kaçı en az bir kez cevaplanmış. Dürüstlük için iki sayı hep birlikte gösterilir: "85% bilir · sualların 60%-i yoxlanılıb".
- Sayfada:
  1. Genel bilgi yüzdesi + genel kapsam (büyük kart).
  2. **Konular:** her konu için yatay doluluk çubuğu, renkli.
  3. **Dersler:** ders numarasına göre sıralı liste, her biri renkli çubuk; dokununca o dersin zayıf kavramları açılır.
  4. **En zayıf 5 kavram** ("Bunları təkrarla") + her biri için "İmtahan" kısayolu.
  5. **Sınav geçmişi:** tarih, mod, yüzde; son 30 günün trend çizgisi (SVG).
- **Renk ölçeği:** <50 kırmızı (rust), 50-69 turuncu, 70-84 hardal sarısı, ≥85 yeşil (zeytin). Renk asla tek başına anlam taşımaz: yüzde sayısı her zaman yanında yazılı.
- Hesaplar bir Postgres view veya RPC fonksiyonuyla (`get_analytics(user_id)`) tek çağrıda gelir; sayfa birden fazla sıralı istek yapmaz.

### 6.6 "Bu sual səhvdir"
- Her soruda küçük buton. Basınca onay sorulmaz, ama 5 saniyelik "Geri al" bildirimi çıkar.
- O sınavdaki cevap `skipped_flagged` olur, puana girmez, `question_progress` güncellenmez.
- Admin basarsa soru `is_active=false` olur (herkes için kapanır). Öğrenci basarsa sadece kendi sınavından düşer ve admin'in ders sayfasında "işaretlenmiş" rozeti çıkar.
- Admin ders sayfasından kapalı soruyu tekrar açabilir.

### 6.7 Gemini kullanımı ve hatalar
- Her Gemini çağrısı `gemini_usage`'a yazılır; ayarlar sayfası bugünkü sayıyı gösterir.
- 429 (sınır) hatasında: üstel bekleme ile en fazla 3 deneme; yine olmazsa adım `failed` olur ve kullanıcıya Azerice, sakin bir mesaj: "Gemini limiti dolub. Bir neçə dəqiqədən sonra yenidən cəhd edin."
- Gemini'den gelen her JSON zod ile doğrulanır; bozuk çıktı bir kez "sadece geçerli JSON döndür" ile tekrar istenir.
- API anahtarları (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) sadece sunucu kodunda; `NEXT_PUBLIC_` önekiyle asla açılmaz.

### 6.8 Akıcılık kuralları (her fazda uygulanır)
- Sayfa geçişleri `next/link` ile istemci tarafında; menüdeki sayfalar prefetch edilir.
- Her route'ta `loading.tsx` iskelet ekranı; veri gelene kadar boş beyaz ekran yok.
- Sınav, başında bütün soruları ve imzalı fotoğraf URL'lerini **tek istekte** alır; sonraki 3 sorunun fotoğrafı önceden yüklenir. Soru geçişi ağ beklemez.
- Cevaplar arayüzde iyimser (optimistic) gösterilir; kaydetme arka planda.
- Büyük kütüphane yok (grafik, animasyon, UI kit). İkonlar SVG.
- Fotoğraflar `next/image` yerine doğrudan `<img loading="lazy" decoding="async">` + sabit en-boy oranı (layout kayması yok).
- Video işleme ana iş parçacığını kilitlemez; kare kesme sırasında da menü ve sınav ekranı tepkili kalır.
- Veritabanında sık sorgulanan kolonlarda index: `questions(lesson_id)`, `questions(topic_id)`, `exam_answers(exam_id)`, `question_progress(user_id, box)`.

**Hız kontrolü (her fazın sonunda):**
1. Production build'i Vercel'e deploy et.
2. Lighthouse **mobil** testi çalıştır: Performance ≥ 90 hedef.
3. Telefon görünümünde (Chrome DevTools, "Fast 4G" kısıtlaması) menüdeki sayfalar arasında gez: dokunuştan sonra ekran anında tepki vermeli (iskelet hemen görünmeli), içerik ~1 sn içinde dolmalı.
4. Sınavda soru geçişi beklemesiz olmalı.
5. Hedef tutmuyorsa sebebini bul ve düzelt (fazla istek, büyük bundle, eksik prefetch, büyük resim), sonra sonraki faza geç.

### 6.9 Güvenlik (public GitHub repo)

**Sır yönetimi kuralları (projenin ilk commit'inden itibaren):**
- `.gitignore` **ilk commit'ten önce** oluşturulur ve en az şunları içerir: `.env`, `.env.*` (ama `!.env.example`), `.vercel/`, `node_modules/`, `.next/`, `*.pem`, `*.key`, `supabase/.temp/`, `supabase/.branches/`, işletim sistemi dosyaları.
- Bütün sırlar sadece `.env.local` (bilgisayarda) ve Vercel ortam değişkenlerinde durur. `.env.example` sadece değişken **adlarını** içerir, değerleri boş.
- Kodda, migration'larda, seed dosyalarında, README'de, yorum satırlarında ve test dosyalarında **gerçek e-posta adresi, şifre, API anahtarı, Supabase URL'si veya proje kimliği yazılmaz.** Admin e-postası sadece `ADMIN_EMAIL` ortam değişkeninden okunur. Örnek gerekiyorsa `ornek@example.com` kullanılır.
- `SUPABASE_SERVICE_ROLE_KEY` ve `GEMINI_API_KEY` sadece sunucu kodunda (`server-only` paketiyle işaretlenmiş dosyalarda) kullanılır; `NEXT_PUBLIC_` önekiyle asla açılmaz. Tarayıcıya giden JS paketinde bu değerler bulunmamalı.
- Git commit yazar bilgisinde kişisel e-posta görünmemesi için GitHub'ın `ID+kullanıcıadı@users.noreply.github.com` adresi kullanılır (`git config user.email`) ve GitHub'da "Keep my email addresses private" + "Block command line pushes that expose my email" açılır. Faz 0'da kullanıcıya tarif edilir.
- GitHub repo ayarlarında **Secret scanning** ve **Push protection** açılır (public repolarda ücretsiz).
- Bir sır yanlışlıkla commit'lenirse: geçmişten silmek yetmez, **o anahtar hemen iptal edilip yenisi üretilir** (Supabase / Google AI Studio), sonra geçmiş temizlenir.

**Uygulama güvenliği kuralları:**
- Bütün tablolarda RLS açık (Bölüm 5); RLS'siz tablo olamaz.
- Her API route'u önce oturumu doğrular, admin gerektiren route'lar rolü sunucuda kontrol eder. Arayüzde butonu gizlemek yetkilendirme sayılmaz.
- Bütün istek gövdeleri zod ile doğrulanır; kullanıcıdan gelen ID'lerin o kullanıcıya ait olduğu kontrol edilir.
- Doğru cevaplar sınav sırasında tarayıcıya gönderilmez (Bölüm 6.4).
- Storage `frames` bucket'ı private; sadece imzalı, kısa ömürlü URL.
- `/api/auth/register` ve giriş denemelerine basit hız sınırı (ör. IP başına dakikada 5 deneme, Supabase tablosunda veya bellek içinde sayılarak).
- Gemini'ye giden route'lara kullanıcı başına günlük çağrı sınırı (kötüye kullanım ve ücretsiz kotanın tükenmesine karşı).
- Güvenlik başlıkları (`next.config` headers): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, makul bir `Content-Security-Policy`.
- Hata mesajları kullanıcıya iç detay (stack trace, SQL, anahtar) göstermez.

**Güvenlik kontrolü (her fazın sonunda, commit/push'tan önce):**
1. `git status` ve `git diff --cached` ile commit'e girecek dosyaları gözden geçir; `.env*` (`.env.example` hariç) listede olmamalı.
2. Sır taraması: `npx gitleaks detect --source . --log-opts="--all"` (bütün geçmiş dahil) temiz çıkmalı. Ek olarak kodda e-posta deseni (`@` içeren gerçek adresler), `service_role`, `eyJ` (JWT başlangıcı), `AIza` (Google anahtar başlangıcı) ara.
3. `npm run build` sonrası `.next/static` içinde `SERVICE_ROLE`, `GEMINI_API_KEY` değerleri ve `AIza` geçmediğini kontrol et.
4. `npm audit --omit=dev` — yüksek/kritik açık varsa düzelt.
5. Bu fazda eklenen her tablo için RLS testi: ikinci bir test kullanıcısıyla başka kullanıcının `exams`/`question_progress` satırlarını okumayı ve öğrenci hesabıyla admin işlemlerini (ders yükleme, soru kapatma, davet ekleme) denemeyi dene — hepsi reddedilmeli. Supabase dashboard'daki Security Advisor uyarısı kalmamalı.
6. Bu fazda eklenen her API route'u için: girişsiz istek → 401, yetkisiz rol → 403, bozuk gövde → 400 dönüyor mu?
7. Sorun bulunursa düzelt, kontrolü tekrar çalıştır, sonra push et ve sonraki faza geç. Sonucu kullanıcıya kısa bir listeyle bildir ("Güvenlik kontrolü: 6/6 geçti").

## 7. Tasarım

- **Hava:** retro, sakin, göz yormayan; eski bir defter / kütüphane kartı hissi. Sade, kalabalık değil. **Koyu tema yok.**
- **Renkler (hex):**
  - Arka plan krem: `#F6F0E1`
  - Kart / yüzey: `#FFFBF2`
  - Kenarlık: `#E2D6BD`
  - Ana metin koyu kahve: `#3A2E26`
  - İkincil metin: `#7A6A5A`
  - Ana vurgu (butonlar) petrol yeşili: `#2F6E6A`
  - İkinci vurgu hardal: `#D4A23C`
  - Kırmızı (zayıf / yanlış): `#B4533A`
  - Turuncu: `#D9822B`
  - Yeşil (iyi / doğru): `#5E8B4A`
  - "AI" rozeti: hardal arka plan, koyu kahve yazı
- **Font:** Azerice "ə" (U+0259) dahil bütün harfleri destekleyen bir font zorunlu. Önerilen: başlıklar **Noto Serif** (retro hava), gövde **Noto Sans**; `next/font` ile `latin-ext` ve gerekli diğer alt kümeler yüklenir. Kurulumda "Ə ə Ğ ğ I ı İ i Ö ö Ş ş Ç ç Ü ü" metniyle test et.
- **Mobil:** önce mobil. Alt sabit menü, büyük dokunma alanları (en az 44 px), şıklar tam genişlik kartlar. Masaüstünde içerik ortada en fazla ~720 px genişlik.
- Köşeler hafif yuvarlak (8 px), gölgeler çok hafif, kenarlıklar ince.
- Doğru/yanlış geri bildiriminde renk + ikon + metin birlikte.

## 8. Klasör yapısı

```
helpdesk-imtahan/
├── PROJE-PLANI.md
├── README.md                    # kurulum, ortam değişkenleri, notlar
├── .env.example
├── supabase/
│   └── migrations/              # SQL migration dosyaları
├── src/
│   ├── app/
│   │   ├── layout.tsx           # font, menü, PipelineProvider
│   │   ├── page.tsx             # Əsas
│   │   ├── giris/page.tsx
│   │   ├── qeydiyyat/page.tsx
│   │   ├── dersler/
│   │   │   ├── page.tsx
│   │   │   ├── yeni/page.tsx
│   │   │   └── [id]/page.tsx
│   │   ├── imtahan/
│   │   │   ├── page.tsx
│   │   │   └── [id]/
│   │   │       ├── page.tsx
│   │   │       └── netice/page.tsx
│   │   ├── analiz/page.tsx
│   │   ├── parametrler/page.tsx
│   │   └── api/
│   │       ├── auth/register/route.ts
│   │       ├── lessons/route.ts
│   │       ├── lessons/[id]/upload-session/route.ts
│   │       ├── lessons/[id]/upload-chunk/route.ts   # yedek yol
│   │       ├── lessons/[id]/file-status/route.ts
│   │       ├── lessons/[id]/analyze/route.ts
│   │       ├── lessons/[id]/frames/route.ts
│   │       ├── lessons/[id]/questions/route.ts
│   │       ├── exams/route.ts
│   │       ├── exams/[id]/answer/route.ts
│   │       ├── exams/[id]/finish/route.ts
│   │       └── questions/[id]/flag/route.ts
│   ├── components/              # UI parçaları (BottomNav, ProgressBar, QuestionCard...)
│   ├── lib/
│   │   ├── supabase/            # server & browser client
│   │   ├── gemini/              # client, prompts, schemas (zod)
│   │   ├── pipeline/            # istemci tarafı işlem yöneticisi, frame capture
│   │   ├── exam/                # soru seçimi, puanlama, Leitner
│   │   └── i18n/az.ts           # bütün arayüz metinleri tek dosyada
│   └── types/
└── public/
    ├── manifest.webmanifest
    └── icons/
```

Bütün arayüz metinleri `src/lib/i18n/az.ts` içinde toplanır (koda dağınık Azerice metin yazılmaz); Azerice dilbilgisi ve yazım doğru olmalı.

## 9. Fazlar

### Faz 0 — Kullanıcının hazırlıkları (Claude Code başlamadan önce kontrol eder)
Claude Code bunları kendisi yapamaz; eksikse kullanıcıdan ister ve adım adım tarif eder:
1. **Supabase:** supabase.com'da ücretsiz proje, bölge **Frankfurt (eu-central-1)**. Gerekenler: Project URL, anon key, service role key. Authentication ayarlarında "Allow new users to sign up" **kapalı**, "Confirm email" kapalı.
2. **Gemini:** aistudio.google.com → "Get API key" → ücretsiz anahtar. Aynı sayfada ücretsiz katmanda video destekleyen güncel Flash modelinin adını not et.
3. **GitHub** hesabı ve **Vercel** hesabı (GitHub ile giriş). GitHub'da Settings > Emails: "Keep my email addresses private" ve "Block command line pushes that expose my email" açık; bilgisayarda `git config --global user.email` GitHub'ın verdiği `noreply` adresine ayarlı (Bölüm 6.9).
4. `.env.local` değişkenleri: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ADMIN_EMAIL`.
5. Bilgisayarda Node.js (LTS) ve Git kurulu olmalı.

### Faz 1 — İskelet, tasarım ve giriş
**Hedef:** Vercel'de yayında, telefondan açılan, giriş yapılabilen ve boş ama tasarımı oturmuş sayfaları olan site.
**Yapılacaklar:**
1. Next.js + TypeScript + Tailwind projesi; Bölüm 7 renkleri ve fontları Tailwind temasına.
2. `az.ts` metin dosyası; alt menü (BottomNav) ve bütün sayfaların boş iskeletleri + `loading.tsx`.
3. Supabase migration: `profiles`, `invites` + RLS.
4. `/giris`, `/qeydiyyat` (Bölüm 6.1 davet kuralı, `ADMIN_EMAIL` admin olur), oturum koruması (middleware): girişsiz kullanıcı `/giris`'e yönlenir.
5. **İlk commit'ten önce** `.gitignore`, `.env.example` ve güvenlik başlıkları (Bölüm 6.9). Sonra **public** GitHub repo oluştur, Secret scanning + Push protection'ı aç, push et. Vercel'i bu repoya bağla, deploy et (region `fra1`), ortam değişkenlerini Vercel paneline gir (repoya değil).
6. Hız kontrolü (Bölüm 6.8).
7. Güvenlik kontrolü (Bölüm 6.9).
**Bitti sayılır:** Telefondan site açılıyor, admin e-postasıyla kayıt + giriş çalışıyor, davetsiz e-posta reddediliyor, menü sayfaları arasında anlık geçiş var, Lighthouse mobil ≥ 90, GitHub'daki public repoda hiçbir sır veya kişisel e-posta yok (gitleaks temiz).

### Faz 2 — Video yükleme ve analiz
**Hedef:** Telefondan bir ders videosu yüklenince ders sayfasında özet, döküm ve kavram listesi görünüyor.
**Yapılacaklar:**
1. Migration: `lessons`, `topics`, `concepts`, `frames`, `gemini_usage` + RLS + indexler.
2. **İlk iş:** Gemini resumable upload'ı tarayıcıdan doğrudan dene (Bölüm 6.2 adım 2); çalışmazsa sunucu üzerinden parça aktarma yedeğini kur. Hangisinin seçildiğini README'ye yaz.
3. `/dersler/yeni`: ders numarası + video seçimi, gerçek yüzdeli yükleme çubuğu.
4. PipelineProvider (kök layout): adımları yürüten, durumu tüm sayfalarda küçük göstergeyle gösteren istemci yöneticisi.
5. `analyze` route'u: Gemini çağrısı #1, JSON şeması, zod doğrulama, kayıt.
6. `/dersler` listesi ve `/dersler/[id]` detay (özet, kavramlar, durum, "Yenidən cəhd et").
7. Hata ve 429 yönetimi (Bölüm 6.7), Gemini route'larına günlük çağrı sınırı.
8. Hız kontrolü.
9. Güvenlik kontrolü (özellikle: Gemini anahtarı tarayıcı paketinde yok, upload route'ları sadece admin'e açık). Commit + push.
**Bitti sayılır:** Gerçek bir ders videosu telefondan yüklenip analiz ediliyor; işlem sürerken başka sayfaya geçilebiliyor ve arayüz donmuyor; ders sayfasında Azerice özet ve kavramlar görünüyor.

### Faz 3 — Fotoğraf kesme ve soru bankası
**Hedef:** Ders sayfasında videodan kesilmiş fotoğraflar ve o derse ait soru listesi görünüyor.
**Yapılacaklar:**
1. Storage bucket `frames` (private) + politikalar.
2. Tarayıcıda kare kesme ve yükleme (Bölüm 6.2 adım 4), "aynı videoyu tekrar seç" kurtarma yolu.
3. Migration: `questions` + RLS.
4. `questions` route'u: Bölüm 6.3 kurallarıyla istem, kavram gruplarına bölünmüş çağrılar, zod doğrulama.
5. Ders detayında fotoğraf galerisi ve admin için soru listesi (tür, kaynak rozeti, zorluk, aktif/pasif).
6. Kalite kontrolü: en az 2 gerçek ders üzerinde soruları gözden geçir; dersin dışına çıkan `lesson` sorusu, bozuk şık, cevabını gösteren fotoğraf varsa istemi düzelt.
7. Hız kontrolü.
8. Güvenlik kontrolü (özellikle: `frames` bucket'ı girişsiz erişilemiyor, öğrenci soru tablosuna yazamıyor). Commit + push.
**Bitti sayılır:** Bir ders yüklenince 10 dakikadan kısa sürede `ready` oluyor; fotoğraflar doğru anları gösteriyor; sorular Azerice, derse sadık, çeşitli türde ve kavram başına 2-5 adet.

### Faz 4 — Tek ders sınavı ve sonuç sayfası
**Hedef:** Bir dersin sınavı baştan sona çözülüyor ve sonuç sayfası çıkıyor.
**Yapılacaklar:**
1. Migration: `exams`, `exam_answers`, `question_progress` + RLS.
2. `/imtahan` (şimdilik sadece "Tək dərs" aktif) ve sınav oluşturma route'u.
3. Sınav ekranı: mcq, image_mcq, true_false; anında geri bildirim, açıklama, "dərsdə mm:ss", "AI" rozeti, "Bu sual səhvdir" (Bölüm 6.6), yarıda çıkıp devam edebilme.
4. Sunucuda cevap kontrolü ve Leitner güncellemesi.
5. `/imtahan/[id]/netice`: genel yüzde, konu bazında doğru/zayıf, yanlışlar listesi.
6. Hız kontrolü (özellikle soru geçişi ve fotoğraf önyüklemesi).
7. Güvenlik kontrolü (özellikle: doğru cevaplar sınav sırasında ağ trafiğinde görünmüyor, başka kullanıcının sınavına cevap gönderilemiyor). Commit + push.
**Bitti sayılır:** Telefonda 30 soruluk bir sınav takılmadan çözülüyor, sonuç sayfası "Kabellər: 80% düz, 20% zəif" türünde dağılımı gösteriyor.

### Faz 5 — Açık uçlu sorular, karışık sınav, Səhvlərim
**Hedef:** Üç sınav modu da çalışıyor ve açık uçlu cevaplar yapay zekayla puanlanıyor.
**Yapılacaklar:**
1. Açık uçlu soru ekranı (geniş metin alanı) ve sınav sonunda toplu Gemini puanlaması, "gözləyir" durumu ve sonradan tekrar deneme.
2. "Qarışıq" modu: ders aralığı seçimi, soru sayısı, ağırlıklı seçim (Bölüm 6.4).
3. "Səhvlərim" modu.
4. "AI suallarını daxil et" anahtarı.
5. Ana sayfaya hızlı butonlar ve Səhvlərim sayacı.
6. Hız kontrolü.
7. Güvenlik kontrolü (özellikle: açık uçlu cevap metni Gemini istemine güvenli şekilde gömülüyor — kullanıcı metni talimat olarak değil veri olarak işaretleniyor; puan sadece sunucuda yazılıyor). Commit + push.
**Bitti sayılır:** 3+ ders yüklüyken karışık sınav bütün derslerden soru getiriyor; yanlış yapılan sorular sonraki sınavlarda belirgin şekilde daha sık çıkıyor; açık uçlu cevaplar puan ve geri bildirim alıyor.

### Faz 6 — Analiz sayfası
**Hedef:** Kullanıcı hangi ders ve konuyu ne kadar bildiğini tek ekranda dürüstçe görüyor.
**Yapılacaklar:**
1. `get_analytics` RPC / view (Bölüm 6.5), tek çağrıda bütün veri.
2. `/analiz` bölümleri: genel kart, konu çubukları, ders çubukları (dokununca zayıf kavramlar), en zayıf 5 kavram, sınav geçmişi + SVG trend çizgisi.
3. Renk ölçeği ve yüzde metinleri.
4. Ana sayfaya genel bilgi yüzdesi kartı.
5. Hız kontrolü.
6. Güvenlik kontrolü (özellikle: `get_analytics` sadece çağıran kullanıcının verisini döndürüyor). Commit + push.
**Bitti sayılır:** Birkaç sınavdan sonra analiz sayfası her konu için hem bilgi yüzdesini hem kapsam yüzdesini gösteriyor; sayfa telefonda 1 sn içinde doluyor.

### Faz 7 — Davet yönetimi, telefon uygulaması hissi ve son cila
**Hedef:** Başkası davet edilebiliyor, site telefonda ana ekrana uygulama gibi eklenebiliyor, kenar durumlar düzgün.
**Yapılacaklar:**
1. `/parametrler`: davet listesi ekle/sil (admin), Gemini kullanım sayacı, çıkış.
2. PWA: `manifest.webmanifest`, ikonlar, tema rengi krem; "Ana ekrana əlavə et" ile tam ekran açılma.
3. Boş durumlar (hiç ders yokken, hiç sınav yokken) için yönlendirici Azerice metinler.
4. Admin için ders başlığını düzenleme ve dersi yeniden işleme.
5. README: kurulum, ortam değişkenleri, Supabase'in 1 hafta kullanılmazsa duraklaması, Gemini ücretsiz katman notu.
6. Son hız denetimi: bütün sayfalar Lighthouse mobil ≥ 90, gerçek telefonda deneme.
**Bitti sayılır:** İkinci bir e-posta davet edilip kayıt olabiliyor ve kendi ilerlemesini görüyor; site telefonda ana ekrandan açılıyor; bütün sayfalar akıcı.

## 10. Şimdilik yapılmayacak

- Canlı sohbet eden yapay zeka öğretmen (kullanıcı şu an istemedi).
- Videoların kalıcı saklanması / sitede video oynatma.
- YouTube veya link ile ders ekleme (sadece dosya yükleme).
- Koyu tema.
- Türkçe veya başka dil desteği (arayüz sadece Azerice).
- Ödeme, abonelik, herkese açık kayıt.
- Push bildirimleri, e-posta bildirimleri.
- Sınavda süre sınırı / zamanlayıcı.
- Mağazaya yüklenen native mobil uygulama (PWA yeterli).

## 11. Varsayımlar

Kullanıcının söylemediği ve benim karar verdiğim noktalar. Değiştirmek istersen bu maddeleri ilgili bölümlerde güncelle.

1. **Dersler ve sorular ortak, ilerleme kişisel.** Davetli kişiler admin'in yüklediği derslerin sınavlarını çözer, kendi videolarını yüklemez. Gerekçe: aynı kursu paylaşmak ve Gemini ücretsiz sınırını korumak.
2. **Öğrencinin "Bu sual səhvdir" işareti** soruyu herkes için kapatmaz; sadece admin kapatabilir.
3. **Video sitede saklanmıyor;** telefondan doğrudan Gemini'ye gidiyor (Supabase Free 50 MB/dosya sınırı nedeniyle). Bu yüzden fotoğraf kesme işlemi tarayıcıda yapılıyor ve işleme sırasında site açık kalmalı. Kapanırsa aynı video tekrar seçilerek devam edilir.
4. **Kapalı uçlu sorularda anında geri bildirim** (ezber için daha etkili); açık uçlu sorular sınav sonunda toplu puanlanır.
5. **Ders sınavı** dersin bütün aktif sorularını içerir (en fazla 50); **karışık sınav** varsayılanı 30 soru, kullanıcı 10/20/30/50 seçebilir.
6. **≥70 puan "doğru"** sayılır (açık uçlu sorular için eşik).
7. **ai_extra oranı %10-20.** Varsayılan olarak sınavlara dahil, anahtarla kapatılabilir.
8. **Bölge Frankfurt** (Vercel `fra1`, Supabase `eu-central-1`), Bakü'ye en yakın seçenek.
9. **Renkler ve fontlar** Bölüm 7'deki retro palet; kullanıcı renklere çok takılmadığını, krem arka plan ve göz yormayan renkler istediğini söyledi.
10. **Analizde "kapsam" yüzdesi** eklendi: sadece doğru oranı değil, soruların ne kadarının yoklandığı da gösterilir. Mülakatta söylenen yüzdenin gerçekçi olması için.
