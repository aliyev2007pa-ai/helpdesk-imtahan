#!/usr/bin/env bash
# =====================================================================
#  KURS VIDEOLARINI TOPLU HALDA MP4-E CEVIRIR
#
#  Nece isleyir (bir fayl ucun, sira ile):
#    1. Menbe qovluqdan YERLI diske kopyalanir (Google Drive masaustu
#       proqrami faylı ancaq oxunanda endirir — kopyalamaq onu
#       endirmeye mecbur edir).
#    2. ffmpeg ile MP4-e cevirilir.
#    3. Cixtinin SURESI girdinin suresi ile tutusdurulur. Bir
#       saniyeden cox ferq varsa fayl SEHVLI sayilir, yerli kopya
#       SILINMIR ve jurnala yazilir.
#    4. Yalniz yoxlama kecdikden sonra YERLI kopya silinir.
#
#  MENBE QOVLUQ YALNIZ OXUNUR. Bu skript Drive-dakı orijinal fayla
#  hec vaxt toxunmur — ne silir, ne deyisir. Silinen sey yalniz
#  yerli muveqqeti kopyadir.
#
#  Yarida dayansa yeniden isledin: hazir olan MP4-ler atlanir.
#
#  Isletmek:
#    bash scripts/kurs-cevir.sh "<menbe-qovluq>" "<hedef-qovluq>" [crf] [en]
#
#  Numune:
#    bash scripts/kurs-cevir.sh "/g/My Drive/helpdesk-kurs" "/c/Users/USER/Desktop/DERSLER"
# =====================================================================
set -u

MENBE="${1:-}"
HEDEF="${2:-}"
# --- Niye bu ayarlar (olculdu 11.12.2026, "13. HDDs.avi") -------------
#
# Kurs videolari EKRAN QEYDIDIR: tscc2 kodek, 1600x900, PCM ses —
# yeni Camtasia tipli, icinde YAZI olan slaydlar.
#
# Uc ayar eyni 90 saniyelik dilimde yoxlanildi (33 deqiqelik ders ucun
# texmin):
#   720p + crf 26  -> ~38 MB   yazi kenarlari yumsalir, altcizgiler bulanir
#   tam  + crf 23  -> ~48 MB
#   tam  + crf 20  -> ~54 MB   orijinaldan FERQLENMIR
#
# Ferq cemi 16 MB, ona gore OLCU KICILDILMIR. Sebeb: sekilli suallar
# videodan kesilen kadrlardan qurulur — slaydlarin yazisi oxunmursa
# o suallar isə yaramaz.
CRF="${3:-20}"      # kicik reqem = daha yaxsi goruntu, daha boyuk fayl
MAXEN="${4:-1920}"  # YALNIZ bundan genis video kicildilir; 1600 toxunulmaz

if [ -z "$MENBE" ] || [ -z "$HEDEF" ]; then
  echo "Istifade: bash scripts/kurs-cevir.sh \"<menbe>\" \"<hedef>\" [crf] [en]" >&2
  exit 1
fi
if [ ! -d "$MENBE" ]; then
  echo "Menbe qovluq yoxdur: $MENBE" >&2
  exit 1
fi

mkdir -p "$HEDEF"
ARA="$HEDEF/.ara"
mkdir -p "$ARA"
JURNAL="$HEDEF/cevirme-jurnali.txt"

# --- ffmpeg-i tap ----------------------------------------------------
FF="$(command -v ffmpeg || true)"
if [ -z "$FF" ]; then
  for c in /c/Users/*/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg*/ffmpeg-*/bin/ffmpeg.exe \
           "/c/Program Files/ffmpeg/bin/ffmpeg.exe" /c/ffmpeg/bin/ffmpeg.exe; do
    [ -f "$c" ] && FF="$c" && break
  done
fi
if [ -z "$FF" ]; then
  echo "ffmpeg tapilmadi. Qurmaq ucun: winget install --id Gyan.FFmpeg" >&2
  exit 1
fi
FP="$(dirname "$FF")/ffprobe"
[ -x "$FP" ] || FP="$(command -v ffprobe || echo ffprobe)"

sure() { "$FP" -v error -show_entries format=duration -of csv=p=0 "$1" 2>/dev/null; }
mb()   { echo $(( $(stat -c%s "$1" 2>/dev/null || echo 0) / 1048576 )); }

yaz() { echo "$(date '+%H:%M:%S') $*" | tee -a "$JURNAL"; }

# --- Fayllari SIRAYA duzuruk ----------------------------------------
#
# Adi "1", "2", "10" ile baslayan fayllar duzgun siralanmalidir:
# adi-adi siralamada 10 faylı 2-den EVVEL gelir. Ona gore adin
# icindeki ilk reqem cixarilir ve ONA gore siralanir.
mapfile -t FAYLLAR < <(
  find "$MENBE" -maxdepth 2 -type f \
    \( -iname "*.avi" -o -iname "*.mkv" -o -iname "*.wmv" -o -iname "*.mov" \
       -o -iname "*.flv" -o -iname "*.mpg" -o -iname "*.mpeg" -o -iname "*.m4v" \
       -o -iname "*.mp4" -o -iname "*.ts" -o -iname "*.webm" \) 2>/dev/null |
  while IFS= read -r f; do
    ad="$(basename "$f")"
    n="$(echo "$ad" | grep -oE '[0-9]+' | head -1)"
    printf "%012d\t%s\n" "${n:-999999}" "$f"
  done | sort | cut -f2-
)

CEMI=${#FAYLLAR[@]}
if [ "$CEMI" -eq 0 ]; then
  echo "Menbe qovluqda video fayl tapilmadi: $MENBE" >&2
  exit 1
fi

yaz "===================================================================="
yaz "BASLADI: $CEMI fayl | menbe: $MENBE"
yaz "hedef: $HEDEF | crf=$CRF en<=$MAXEN"
yaz "===================================================================="

# --- DRIVE GOZETCISI ---------------------------------------------------
#
# OLDU (11.12.2026): Google Drive proqrami isin ortasinda baglandi,
# G: suruculu tamamile yox oldu. 5 saatliq is ucun bu olumcul idi —
# qalan butun fayllar "kopyalanmadi" sehvi ile ucub gedecekdi.
#
# Ona gore HER fayldan evvel menbe qovlugun yerinde olub-olmadigi
# yoxlanilir. Yoxdursa: gozleyirik, bir defe Drive-i yeniden aciriq,
# ve 30 deqiqe erzinde qayitmasa temiz dayaniriq (is davam etdirilen
# oldugu ucun hec ne itmir — yeniden baslatmaq kifayetdir).
DRIVE_EXE="/c/Program Files/Google/Drive File Stream/134.0.1.0/GoogleDriveFS.exe"
drive_gozle() {
  [ -d "$MENBE" ] && return 0
  yaz "    !!! MENBE ITDI — Drive baglandi? Gozlenilir..."
  ACILDI=0
  for i in $(seq 1 90); do          # 90 x 20 saniye = 30 deqiqe
    sleep 20
    if [ "$i" -eq 3 ] && [ "$ACILDI" -eq 0 ] && [ -f "$DRIVE_EXE" ]; then
      yaz "    Drive yeniden acilir..."
      "$DRIVE_EXE" >/dev/null 2>&1 &
      ACILDI=1
    fi
    ls /g/ >/dev/null 2>&1          # yolu "oyadir"
    if [ -d "$MENBE" ]; then
      yaz "    Drive qayitdi ($((i*20)) saniye), davam edilir"
      return 0
    fi
  done
  yaz "    XETA: Drive 30 deqiqedir qayitmir. DAYANDI."
  yaz "    Yeniden baslatmaq kifayetdir — bitmis fayllar atlanacaq."
  return 1
}

SAY=0; OLDU=0; ATLANDI=0; SEHV=0
BASLANGIC=$(date +%s)

for GIRIS in "${FAYLLAR[@]}"; do
  SAY=$((SAY+1))
  AD="$(basename "$GIRIS")"
  KOK="${AD%.*}"
  CIXIS="$HEDEF/$KOK.mp4"

  if [ -f "$CIXIS" ]; then
    yaz "[$SAY/$CEMI] ATLANDI (hazirdir): $KOK.mp4"
    ATLANDI=$((ATLANDI+1))
    continue
  fi

  drive_gozle || break

  yaz "[$SAY/$CEMI] $AD"

  # 1) Yerli kopya (Drive faylı burada endirir).
  YERLI="$ARA/$AD"
  if ! cp "$GIRIS" "$YERLI" 2>>"$JURNAL"; then
    yaz "    XETA: kopyalanmadi (Drive endirmedi?)"
    rm -f "$YERLI"
    SEHV=$((SEHV+1))
    continue
  fi
  yaz "    endirildi: $(mb "$YERLI") MB"

  GSURE="$(sure "$YERLI")"
  if [ -z "$GSURE" ]; then
    yaz "    XETA: videonun suresi oxunmadi, fayl zedelidir"
    rm -f "$YERLI"
    SEHV=$((SEHV+1))
    continue
  fi

  # 2) ARTIQ HAZIR OLANI YENIDEN SIXMIRIQ.
  #
  # 145 faylin 19-u onsuz da h264 MP4-dur (meselen "17. RAID.mp4":
  # 768x480, 10 MB). Onlari yeniden kodlasaq HEM vaxt itirerik, HEM de
  # goruntu pislesir — h264-u yeniden h264 etmek hemise itkilidir.
  # Ona gore sadece kopyalanir.
  KODEK="$("$FP" -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 "$YERLI" 2>/dev/null)"
  EN="$("$FP" -v error -select_streams v:0 -show_entries stream=width -of csv=p=0 "$YERLI" 2>/dev/null)"
  if [ "${AD##*.}" = "mp4" ] || [ "${AD##*.}" = "MP4" ]; then
    if [ "$KODEK" = "h264" ] && [ -n "$EN" ] && [ "$EN" -le "$MAXEN" ]; then
      mv "$YERLI" "$CIXIS"
      yaz "    hazir MP4 (h264 ${EN}px) — yeniden kodlanmadi, kopyalandi: $(mb "$CIXIS") MB"
      OLDU=$((OLDU+1))
      continue
    fi
  fi

  # 3) Cevirme. `scale` kicik videolari BOYUTMUR (min istifade olunur).
  T0=$(date +%s)
  if ! "$FF" -hide_banner -loglevel error -y -i "$YERLI" \
        -c:v libx264 -crf "$CRF" -preset veryfast \
        -vf "scale='min($MAXEN,iw)':-2" \
        -c:a aac -b:a 96k \
        -movflags +faststart \
        "$CIXIS" 2>>"$JURNAL"; then
    yaz "    XETA: cevirme dusdu (jurnala bax)"
    rm -f "$CIXIS"
    SEHV=$((SEHV+1))
    continue
  fi
  T1=$(date +%s)

  # 4) SURE YOXLAMASI — kesilme olub-olmadigini bu gosterir.
  CSURE="$(sure "$CIXIS")"
  FERQ="$(awk -v a="$GSURE" -v b="${CSURE:-0}" 'BEGIN{d=a-b; if(d<0)d=-d; printf "%.2f", d}')"
  if awk -v d="$FERQ" 'BEGIN{exit !(d>1)}'; then
    yaz "    XETA: sure uygun gelmir (girdi ${GSURE}s, cixti ${CSURE}s, ferq ${FERQ}s)"
    yaz "    yerli kopya SAXLANILDI: $YERLI"
    SEHV=$((SEHV+1))
    continue
  fi

  yaz "    hazir: $(mb "$CIXIS") MB | $((T1-T0)) sn | sure ferqi ${FERQ}s"

  # 5) Yalniz yoxlama kecdikden sonra YERLI kopya silinir.
  #    Drive-dakı orijinala TOXUNULMUR.
  rm -f "$YERLI"
  OLDU=$((OLDU+1))
done

KECEN=$(( $(date +%s) - BASLANGIC ))
yaz "===================================================================="
yaz "BITDI: $OLDU cevrildi, $ATLANDI atlandi, $SEHV sehv | $((KECEN/60)) deqiqe"
yaz "MP4-ler: $HEDEF"
[ "$SEHV" -gt 0 ] && yaz "SEHVLI fayllarin yerli kopyasi burada qaldi: $ARA"
yaz "===================================================================="
