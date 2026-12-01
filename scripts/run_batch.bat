@echo off
chcp 65001 > nul
echo ===============================================================
echo    مشغل تحويل دفعات الكتب الضخمة v3.0.0 (CLI Batch Runner)
echo    محرك ترقيم ذكي + خطوط ثنائية اللغة + عمل كامل دون إنترنت
echo ===============================================================
echo.

set /p INPUT_DIR="أدخل مسار مجلد الكتب (مثال D:\books): "
set /p OUTPUT_DIR="أدخل مسار مجلد المخرجات (مثال D:\converted): "
set /p NUM_PRESET="نظام الترقيم [exact_source / fix_anomalies_only] (افتراضي exact_source): "
if "%NUM_PRESET%"=="" set NUM_PRESET=exact_source

echo.
echo [1/2] التحقق من بيئة التشغيل وتثبيت كافة الحزم المطلوبة...
call npm install --no-audit --no-fund

echo.
echo [2/2] بدء عملية التحويل عبر محرك التطبيق...
node batch-runner.js --input="%INPUT_DIR%" --output="%OUTPUT_DIR%" --bundle-size=15 --numbering-preset="%NUM_PRESET%" --server="https://pdf-to-word-markdown-text-converter.ai.studio"

echo.
pause
