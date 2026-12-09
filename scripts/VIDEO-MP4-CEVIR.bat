@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul

rem ====================================================================
rem  Ders videolarini MP4'e cevirir (AVI, MKV, WMV, MOV, FLV ...).
rem
rem  NASIL KULLANILIR
rem    Video dosyalarini bu dosyanin UZERINE SURUKLEYIP BIRAKIN.
rem    Ayni klasorde "<ad>-mp4.mp4" olarak yeni dosya olusur.
rem    Orijinal dosyaya DOKUNULMAZ.
rem
rem  NIYE GEREKLI
rem    1. Ders 1 AVI olarak yuklenmisti ve tahlil adiminda dustu
rem       (olculdu 09.12.2026).
rem    2. Kare kesme tarayicida yapiliyor; tarayicilar AVI/WMV
rem       cogunu acamaz, MP4'u her zaman acar.
rem
rem  Ayrica dosyayi KUCULTUR (720p, CRF 28). Mobil veriyle yukleme
rem  cok daha hizli olur. Ders videosu icin goruntu kalitesi yeterli.
rem ====================================================================

where ffmpeg >nul 2>&1
if errorlevel 1 (
  echo.
  echo  ffmpeg bulunamadi. Kurmak icin bu komutu calistirin:
  echo.
  echo      winget install --id Gyan.FFmpeg
  echo.
  echo  Kurduktan sonra bu pencereyi kapatip yeniden deneyin.
  echo.
  pause
  exit /b 1
)

if "%~1"=="" (
  echo.
  echo  Video dosyasi verilmedi.
  echo  Video dosyalarini bu dosyanin uzerine surukleyip birakin.
  echo.
  pause
  exit /b 1
)

set /a SAYI=0
set /a HATA=0

:dongu
if "%~1"=="" goto bitti
set /a SAYI+=1

set "GIRIS=%~1"
set "CIKIS=%~dpn1-mp4.mp4"

echo.
echo ====================================================================
echo  [!SAYI!] %~nx1
echo ====================================================================

if exist "!CIKIS!" (
  echo  Zaten var, atlaniyor: %~n1-mp4.mp4
  shift
  goto dongu
)

rem -crf 28       : kalite/boyut dengesi, ders videosu icin yeterli
rem -preset veryfast : hizli cevirir
rem scale         : en fazla 1280 px genislik, yukseklik otomatik (-2 = cift sayi)
rem +faststart    : tarayici dosyanin basindan hemen oynatabilir
rem -y            : ustune yazmayi sor
ffmpeg -hide_banner -loglevel warning -stats -i "!GIRIS!" ^
  -c:v libx264 -crf 28 -preset veryfast ^
  -vf "scale='min(1280,iw)':-2" ^
  -c:a aac -b:a 96k ^
  -movflags +faststart ^
  "!CIKIS!"

if errorlevel 1 (
  echo.
  echo  HATA: bu dosya cevrilemedi.
  set /a HATA+=1
) else (
  echo.
  echo  Bitti: %~n1-mp4.mp4
)

shift
goto dongu

:bitti
echo.
echo ====================================================================
echo  Toplam !SAYI! dosya islendi, !HATA! hata.
echo  Artik "-mp4.mp4" ile biten dosyalari siteye yukleyebilirsiniz.
echo ====================================================================
echo.
pause
