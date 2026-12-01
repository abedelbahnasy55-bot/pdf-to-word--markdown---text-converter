#!/usr/bin/env python3
"""
Standalone Python CLI Batch Runner v3.1.0 for PDF, Image & Markdown Conversion.
- Digital-first extraction (/api/extract-direct-pdf -> /api/convert-pdf) with HTTP 429 retryAfterSeconds support.
- Calibrated bilingual Word (.docx) export via /api/export-docx with Smart Numbering Engine presets.
- Direct Google Gemini REST API mode using x-goog-api-key header (never query string) and safe thinkingConfig.
- Automatic resumption via batch_resume.json and scheduled ZIP packaging every N books.

Usage:
    python batch_runner.py --input="./books" --output="./converted" --bundle-size=15 --numbering-preset=fix_anomalies_only
"""

import os
import sys
import json
import time
import base64
import argparse
import urllib.request
import urllib.error
import zipfile
from datetime import datetime

RUNNER_VERSION = "3.1.0"

SUPPORTED_EXTS = (".pdf", ".png", ".jpg", ".jpeg", ".webp", ".md", ".txt")

FREE_GEMINI_MODELS = [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.1-flash",
    "gemini-3-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
]

UNIFIED_OCR_PROMPT = (
    "Transcribe this document into 100% VERBATIM high-fidelity Markdown with exact source layout and numbering: "
    "1) ZERO OMISSIONS: transcribe every word, column (RTL right column first), table, footnote, and poetry couplet. "
    "2) EXACT NUMBERING: preserve [السؤال الثالث]:, أ ), ١-, ①②③④ verbatim; NEVER invent س١: or turn numbered items into ##/### headings. "
    "3) POETRY: put each couplet on its own line separated by '   ***   '. "
    "4) QURAN & UNDERLINES: authentic Uthmani Quran inside ﴿...﴾ with bare unbracketed ayah numbers; wrap underlined phrases in <u>...</u>. "
    "5) Put ---PAGE_BREAK--- at the end of every PDF page and before every new exam model. Output Markdown only."
)

_TEAM_SESSION_TOKEN = ""


def parse_arguments():
    parser = argparse.ArgumentParser(
        description="تحويل دفعات الكتب الضخمة محلياً لملفات Word (.docx) و Markdown وحزم ZIP"
    )
    parser.add_argument("--input", "-i", required=True, help="مسار مجلد الكتب (PDF / صور / Markdown)")
    parser.add_argument("--output", "-o", default="./converted_output", help="مسار مجلد حفظ المخرجات وحزم ZIP")
    parser.add_argument("--bundle-size", "-b", type=int, default=15, help="عدد الكتب في كل حزمة مضغوطة ZIP")
    parser.add_argument(
        "--server",
        "-s",
        default=os.getenv("CONVERTER_SERVER_URL", "https://pdf-to-word-markdown-text-converter.ai.studio"),
        help="رابط سيرفر التحويل",
    )
    parser.add_argument("--team-code", default=os.getenv("TEAM_ACCESS_CODE", ""), help="رمز دخول الفريق في حال تفعيل القفل")
    parser.add_argument("--api-key", "-k", default=os.getenv("GEMINI_API_KEY", ""), help="مفتاح Gemini API للاتصال المباشر الاحتياطي")
    parser.add_argument(
        "--font-profile",
        "-f",
        default="bilingual_publication",
        choices=["bilingual_publication", "heritage_azhari", "academic_editorial", "modern_crisp", "cairo_modern"],
        help="نسق الخطوط المعايرة لتصدير Word (.docx)",
    )
    parser.add_argument(
        "--numbering-preset",
        "-n",
        default="exact_source",
        choices=["exact_source", "fix_anomalies_only", "azhar_exam_clean", "circled_mcq_academic", "strip_all"],
        help="قالب محرك الترقيم الذكي عند تصدير Word (.docx)",
    )
    parser.add_argument("--no-docx", action="store_true", help="حفظ Markdown فقط دون تصدير .docx من الخادم")
    return parser.parse_args()


def build_base_headers():
    return {
        "Content-Type": "application/json",
        "X-Client-Id": os.getenv("CLI_CLIENT_ID", "python-batch-cli"),
        "X-Client-Device": f"Python Batch Runner v{RUNNER_VERSION}",
    }


def get_team_auth_headers(server_url, team_code):
    global _TEAM_SESSION_TOKEN
    headers = build_base_headers()
    if not team_code:
        return headers
    if _TEAM_SESSION_TOKEN:
        headers["X-Team-Session"] = _TEAM_SESSION_TOKEN
        return headers
    try:
        req = urllib.request.Request(
            f"{server_url.rstrip('/')}/api/auth/verify",
            data=json.dumps({"code": team_code, "rememberDevice": True}).encode("utf-8"),
            headers=headers,
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if data.get("success") and data.get("sessionToken"):
                _TEAM_SESSION_TOKEN = data["sessionToken"]
                headers["X-Team-Session"] = _TEAM_SESSION_TOKEN
    except Exception:
        pass
    return headers


def build_safe_thinking_config(model_id):
    mid = (model_id or "").lower()
    if not (mid.startswith("gemini-3") or mid.startswith("gemini-4")):
        return {}
    if "hydrogen" in mid or mid.startswith("gemini-4") or mid.startswith("gemini-3.8") or mid.startswith("gemini-3.7"):
        return {"thinkingConfig": {"thinkingLevel": "LOW"}}
    return {"thinkingConfig": {"thinkingLevel": "MINIMAL"}}


def scan_books(folder):
    books = []
    for root, dirs, files in os.walk(folder):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d != "converted_output"]
        for f in files:
            ext = os.path.splitext(f)[1].lower()
            if ext in SUPPORTED_EXTS:
                full_path = os.path.join(root, f)
                try:
                    size_mb = os.path.getsize(full_path) / (1024 * 1024)
                    books.append({"name": f, "ext": ext, "path": full_path, "size_mb": round(size_mb, 2)})
                except Exception:
                    pass
    return books


def detect_mime(ext):
    return {
        ".pdf": "application/pdf",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
    }.get(ext, "application/pdf")


def convert_chunk_direct_gemini(b64_str, api_key, mime_type="application/pdf"):
    """Direct Google Gemini REST API call using x-goog-api-key header & safe thinkingConfig."""
    clean_b64 = b64_str.split(",", 1)[-1] if "," in b64_str else b64_str
    last_err = None
    for model_id in FREE_GEMINI_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
        gen_cfg = {"maxOutputTokens": 32768}
        gen_cfg.update(build_safe_thinking_config(model_id))
        payload = json.dumps(
            {
                "contents": [
                    {
                        "role": "user",
                        "parts": [
                            {"text": UNIFIED_OCR_PROMPT},
                            {"inlineData": {"mimeType": mime_type, "data": clean_b64}},
                        ],
                    }
                ],
                "generationConfig": gen_cfg,
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=150) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                candidates = res_data.get("candidates", [])
                if candidates and "content" in candidates[0]:
                    parts = candidates[0]["content"].get("parts", [])
                    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
                    if text:
                        return text
        except Exception as e:
            last_err = e
            continue
    raise RuntimeError(f"Empty or failed response from Gemini free-tier models: {last_err}")


def try_remote_direct_pdf(b64_str, filename, server_url, team_code):
    try:
        headers = get_team_auth_headers(server_url, team_code)
        payload = json.dumps({"pdfBase64": b64_str, "filename": filename}).encode("utf-8")
        req = urllib.request.Request(
            f"{server_url.rstrip('/')}/api/extract-direct-pdf",
            data=payload,
            headers=headers,
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if (
                data.get("success")
                and data.get("hasDigitalText")
                and isinstance(data.get("markdown"), str)
                and len(data["markdown"].strip()) > 40
                and data.get("cleanRatio", 1.0) >= 0.65
            ):
                return data["markdown"]
    except Exception:
        pass
    return None


def export_docx_via_server(markdown, title, server_url, team_code, font_profile, numbering_preset):
    headers = get_team_auth_headers(server_url, team_code)
    body = {
        "title": title,
        "markdown": markdown,
        "isRtl": True,
        "fontProfile": font_profile,
        "numberingMode": "preserve_source",
    }
    if numbering_preset != "exact_source":
        body["numberingPreset"] = numbering_preset
    req = urllib.request.Request(
        f"{server_url.rstrip('/')}/api/export-docx",
        data=json.dumps(body).encode("utf-8"),
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def convert_file(book, server_url, api_key, team_code=""):
    ext = book["ext"]
    if ext in (".md", ".txt"):
        with open(book["path"], "r", encoding="utf-8") as f:
            return f.read(), "local_markdown"

    with open(book["path"], "rb") as f:
        data = f.read()
    if not data:
        raise ValueError("الملف فارغ (0 بايت)")

    b64_str = base64.b64encode(data).decode("utf-8")
    mime_type = detect_mime(ext)

    # 1. Digital-first zero-quota path for PDFs via server
    if ext == ".pdf" and server_url and len(data) <= 24 * 1024 * 1024:
        direct_md = try_remote_direct_pdf(b64_str, book["name"], server_url, team_code)
        if direct_md:
            return direct_md, "remote_digital_pdf"

    max_attempts = 4
    for attempt in range(1, max_attempts + 1):
        # 2. Try server URL
        if server_url:
            payload = json.dumps(
                {
                    "pdfBase64": f"data:{mime_type};base64,{b64_str}",
                    "filename": book["name"],
                    "options": {"direction": "rtl", "preserveHandwriting": True},
                }
            ).encode("utf-8")
            headers = get_team_auth_headers(server_url, team_code)
            req = urllib.request.Request(
                f"{server_url.rstrip('/')}/api/convert-pdf",
                data=payload,
                headers=headers,
            )
            try:
                with urllib.request.urlopen(req, timeout=180) as response:
                    res_data = json.loads(response.read().decode("utf-8"))
                    if res_data.get("success") and res_data.get("data", {}).get("markdown"):
                        return res_data["data"]["markdown"], "remote_server"
            except urllib.error.HTTPError as he:
                if he.code == 429:
                    wait_sec = 15
                    try:
                        err_body = json.loads(he.read().decode("utf-8"))
                        wait_sec = max(10, int(err_body.get("retryAfterSeconds", 15)))
                    except Exception:
                        pass
                    print(f"      [429] انتظار ({wait_sec} ث)...")
                    time.sleep(wait_sec)
                    continue
                if attempt == max_attempts and not api_key:
                    raise RuntimeError(f"Server conversion failed (HTTP {he.code})")
            except Exception as e:
                if attempt == max_attempts and not api_key:
                    raise RuntimeError(f"Server conversion failed: {str(e)}")

        # 3. Direct Gemini fallback if API key is provided
        if api_key:
            try:
                md = convert_chunk_direct_gemini(b64_str, api_key, mime_type)
                return md, "direct_gemini"
            except Exception as e:
                if attempt == max_attempts:
                    raise RuntimeError(f"Direct Gemini API failed: {str(e)}")

        wait_sec = min(25, attempt * 4)
        print(f"      تعثر مؤقت. انتظار ({wait_sec} ث) لإعادة المحاولة [{attempt}/{max_attempts}]...")
        time.sleep(wait_sec)

    raise RuntimeError("تعذر معالجة الملف بعد عدة محاولات.")


def main():
    args = parse_arguments()
    print("=" * 68)
    print(f"   مُشغّل بايثون لتحويل الكتب الضخمة محلياً (Python CLI Runner v{RUNNER_VERSION})")
    print("   استخراج رقمي أولاً + تصدير Word (.docx) + محرك الترقيم الذكي")
    print("=" * 68)
    print(f"مجلد الإدخال:   {args.input}")
    print(f"مجلد المخرجات:  {args.output}")
    print(f"نسق الخطوط:     {args.font_profile}")
    print(f"نظام الترقيم:   {args.numbering_preset}")
    print(f"حجم حزم ZIP:    كل {args.bundle_size} كتاباً")
    print(f"المحرك الخادم:  {args.server}\n")

    if not os.path.exists(args.input):
        print(f"خطأ: المجلد غير موجود: {args.input}")
        sys.exit(1)

    os.makedirs(args.output, exist_ok=True)
    books = scan_books(args.input)
    if not books:
        print("لم يتم العثور على أي ملفات مدعومة.")
        sys.exit(0)

    print(f"تم اكتشاف {len(books)} ملفاً.")

    resume_file = os.path.join(args.output, "batch_resume.json")
    completed = set()
    failed = []
    bundle_index = 1

    if os.path.exists(resume_file):
        try:
            with open(resume_file, "r", encoding="utf-8") as rf:
                state = json.load(rf)
                completed = set(state.get("completed", []))
                failed = state.get("failed", [])
                bundle_index = state.get("bundleIndex", 1)
        except Exception:
            pass

    remaining = [b for b in books if b["path"] not in completed]
    print(f"المتبقي للتحويل: {len(remaining)} ملفاً (تم تخطي {len(completed)} محولاً مسبقاً).\n")

    current_batch = []

    for idx, book in enumerate(remaining, 1):
        print(f"[{len(completed) + 1}/{len(books)}] جاري تحويل: {book['name']} ({book['size_mb']} MB)...")
        try:
            markdown, method = convert_file(book, args.server, args.api_key, args.team_code)
            base_name = os.path.splitext(book["name"])[0]

            md_path = os.path.join(args.output, f"{base_name}.md")
            with open(md_path, "w", encoding="utf-8") as mf:
                mf.write(markdown)

            saved_files = [md_path]
            if not args.no_docx and args.server:
                try:
                    docx_bytes = export_docx_via_server(
                        markdown,
                        base_name,
                        args.server,
                        args.team_code,
                        args.font_profile,
                        args.numbering_preset,
                    )
                    docx_path = os.path.join(args.output, f"{base_name}.docx")
                    with open(docx_path, "wb") as df:
                        df.write(docx_bytes)
                    saved_files.append(docx_path)
                    print(f"   تم حفظ: {base_name}.docx و {base_name}.md ({method})\n")
                except Exception as docx_err:
                    print(f"   تم حفظ {base_name}.md ({method}) - تعذر تصدير .docx: {docx_err}\n")
            else:
                print(f"   تم استخراج وحفظ: {base_name}.md ({method})\n")

            completed.add(book["path"])
            current_batch.extend(saved_files)

            with open(resume_file, "w", encoding="utf-8") as rf:
                json.dump({"completed": list(completed), "failed": failed, "bundleIndex": bundle_index}, rf, indent=2)

            if method not in ("local_markdown", "remote_digital_pdf"):
                time.sleep(3.6)

            if len(current_batch) >= args.bundle_size or idx == len(remaining):
                zip_name = f"حزمة_الكتب_المضغوطة_{bundle_index}.zip"
                zip_path = os.path.join(args.output, zip_name)
                print(f"جاري إنشاء الحزمة المضغوطة: {zip_name}...")

                with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
                    for f_path in current_batch:
                        if os.path.exists(f_path):
                            zf.write(f_path, arcname=os.path.basename(f_path))

                print(f"تم إنشاء الحزمة بنجاح: {zip_name}\n")
                current_batch = []
                bundle_index += 1

                with open(resume_file, "w", encoding="utf-8") as rf:
                    json.dump({"completed": list(completed), "failed": failed, "bundleIndex": bundle_index}, rf, indent=2)

        except Exception as e:
            print(f"تعثر تحويل {book['name']}: {str(e)}\n")
            failed.append({"file": book["path"], "error": str(e), "timestamp": datetime.now().isoformat()})
            with open(resume_file, "w", encoding="utf-8") as rf:
                json.dump({"completed": list(completed), "failed": failed, "bundleIndex": bundle_index}, rf, indent=2)

    print(f"\nاكتملت كافة العمليات وحفظت النتائج في: {args.output}")


if __name__ == "__main__":
    main()
