#!/usr/bin/env bash
# مشغل تحويل دفعات الكتب الضخمة v3.0.0 لأجهزة Mac و Linux
set -e

echo "==============================================================="
echo "   مشغل تحويل دفعات الكتب الضخمة v3.0.0 (CLI Batch Runner)"
echo "   محرك ترقيم ذكي + خطوط ثنائية اللغة + عمل كامل دون إنترنت"
echo "==============================================================="
echo ""

read -p "أدخل مسار مجلد الكتب: " INPUT_DIR
read -p "أدخل مسار مجلد المخرجات: " OUTPUT_DIR
read -p "نظام الترقيم [exact_source / fix_anomalies_only] (افتراضي exact_source): " NUM_PRESET
NUM_PRESET=${NUM_PRESET:-exact_source}

echo ""
echo "[1/2] التحقق من بيئة التشغيل وتثبيت كافة الحزم المطلوبة..."
npm install --no-audit --no-fund

echo ""
echo "[2/2] بدء عملية التحويل عبر محرك التطبيق..."
node batch-runner.js --input="$INPUT_DIR" --output="$OUTPUT_DIR" --bundle-size=15 --numbering-preset="$NUM_PRESET" --server="https://pdf-to-word-markdown-text-converter.ai.studio"

echo ""
echo "اكتملت العملية!"
