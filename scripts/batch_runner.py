#!/usr/bin/env python3
"""
Standalone Python CLI Batch Runner v3.5.0 for PDF, Image & Markdown Conversion.
- Digital-first extraction (/api/extract-direct-pdf -> /api/convert-pdf) with HTTP 429 retryAfterSeconds support.
- Vector SVG & cropped diagram extraction (--diagrams=auto|svg|crop|off) embedded inside Word (.docx).
- Calibrated bilingual Word (.docx) export via /api/export-docx with Smart Numbering Engine presets.
- Direct Google Gemini REST API mode using x-goog-api-key header (never query string) and safe thinkingConfig.
- Automatic resumption via batch_resume.json and scheduled ZIP packaging every N books.

Usage:
    python batch_runner.py --input="./books" --output="./converted" --bundle-size=15 --diagrams=auto --numbering-preset=fix_anomalies_only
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

RUNNER_VERSION = "3.5.0"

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
_SERVER_AUTH_REDIRECTED = False


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, f"Auth redirect ({code}) -> {newurl}", headers, fp)


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def _load_local_env_defaults():
    merged = {}
    script_dir = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(script_dir, ".env"),
        os.path.join(os.getcwd(), ".env"),
        os.path.join(os.path.expanduser("~"), ".config", "books-word-converter", ".env"),
    ]
    for path_item in candidates:
        if os.path.isfile(path_item):
            try:
                with open(path_item, "r", encoding="utf-8") as f:
                    for raw in f:
                        line = raw.strip()
                        if not line or line.startswith("#") or "=" not in line:
                            continue
                        k, v = line.split("=", 1)
                        k = k.strip().removeprefix("export ").strip()
                        v = v.strip().strip('"').strip("'")
                        if k and v and k not in merged:
                            merged[k] = v
            except Exception:
                pass
    return merged


def parse_arguments():
    dotenv = _load_local_env_defaults()
    default_server = (
        os.getenv("CONVERTER_SERVER_URL")
        or dotenv.get("CONVERTER_SERVER_URL")
        or "https://pdf-to-word-markdown-text-converter.ai.studio"
    )
    if (
        "ais-dev-" in default_server or "ais-pre-" in default_server
    ) and ".run.app" in default_server:
        default_server = "https://pdf-to-word-markdown-text-converter.ai.studio"
    default_api_key = (
        os.getenv("GEMINI_API_KEY")
        or os.getenv("GOOGLE_API_KEY")
        or dotenv.get("GEMINI_API_KEY")
        or dotenv.get("GOOGLE_API_KEY")
        or ""
    )
    default_team_code = os.getenv("TEAM_ACCESS_CODE") or dotenv.get("TEAM_ACCESS_CODE") or ""

    parser = argparse.ArgumentParser(
        description="تحويل دفعات الكتب الضخمة محلياً لملفات Word (.docx) و Markdown وحزم ZIP"
    )
    parser.add_argument("--input", "-i", required=True, help="مسار مجلد الكتب (PDF / صور / Markdown)")
    parser.add_argument("--output", "-o", default="./converted_output", help="مسار مجلد حفظ المخرجات وحزم ZIP")
    parser.add_argument("--bundle-size", "-b", type=int, default=15, help="عدد الكتب في كل حزمة مضغوطة ZIP")
    parser.add_argument("--server", "-s", default=default_server, help="رابط سيرفر التحويل")
    parser.add_argument("--team-code", default=default_team_code, help="رمز دخول الفريق في حال تفعيل القفل")
    parser.add_argument("--api-key", "-k", default=default_api_key, help="مفتاح Gemini API للاتصال المباشر الاحتياطي")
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
    parser.add_argument(
        "--diagrams",
        default="auto",
        choices=["auto", "svg", "crop", "off"],
        help="وضع استخراج الرسومات والأشكال الهندسية (auto / svg / crop / off)",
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


def convert_file(book, server_url, api_key, team_code="", diagram_mode="auto"):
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

    global _SERVER_AUTH_REDIRECTED
    max_attempts = 4
    for attempt in range(1, max_attempts + 1):
        # 2. Try server URL (clean raw base64 matching MCP & Node CLI)
        if server_url and not _SERVER_AUTH_REDIRECTED:
            payload = json.dumps(
                {
                    "pdfBase64": b64_str,
                    "filename": book["name"],
                    "options": {"direction": "rtl", "preserveHandwriting": True, "diagramMode": diagram_mode},
                }
            ).encode("utf-8")
            headers = get_team_auth_headers(server_url, team_code)
            req = urllib.request.Request(
                f"{server_url.rstrip('/')}/api/convert-pdf",
                data=payload,
                headers=headers,
            )
            try:
                with _NO_REDIRECT_OPENER.open(req, timeout=180) as response:
                    ctype = (response.headers.get("Content-Type") or "").lower()
                    if "text/html" in ctype:
                        _SERVER_AUTH_REDIRECTED = True
                        raise urllib.error.HTTPError(req.full_url, 302, "HTML login wall instead of JSON", response.headers, None)
                    res_data = json.loads(response.read().decode("utf-8"))
                    if res_data.get("success") and res_data.get("data", {}).get("markdown"):
                        return res_data["data"]["markdown"], "remote_server"
            except urllib.error.HTTPError as he:
                if 300 <= he.code < 400:
                    _SERVER_AUTH_REDIRECTED = True
                    if not api_key:
                        raise RuntimeError(
                            f"السيرفر ({server_url}) أعاد HTTP {he.code} (صفحة دخول HTML بدلاً من JSON) ومفتاح GEMINI_API_KEY غير مضبوط. "
                            f"مرّر --api-key أو ضع GEMINI_API_KEY في ملف .env بجوار السكربت."
                        )
                    print(f"      [HTTP {he.code}] إعادة توجيه مصادقة من السيرفر؛ الانتقال المباشر إلى Gemini API...")
                elif he.code == 429:
                    wait_sec = 15
                    try:
                        err_body = json.loads(he.read().decode("utf-8"))
                        wait_sec = max(10, int(err_body.get("retryAfterSeconds", 15)))
                    except Exception:
                        pass
                    print(f"      [429] انتظار ({wait_sec} ث)...")
                    time.sleep(wait_sec)
                    continue
                elif 400 <= he.code < 500 and he.code not in (408, 425, 429):
                    if not api_key:
                        raise RuntimeError(f"Permanent server HTTP {he.code} error")
                    print(f"      [HTTP {he.code}] خطأ دائم من الخادم؛ الانتقال للاحتياطي المباشر...")
                elif attempt == max_attempts and not api_key:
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
        elif _SERVER_AUTH_REDIRECTED:
            raise RuntimeError(
                f"السيرفر ({server_url}) محمي بصفحة دخول HTML ومفتاح GEMINI_API_KEY غير مضبوط."
            )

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
    print(f"وضع الرسومات:   {args.diagrams}")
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

    def save_resume_atomic():
        tmp_path = f"{resume_file}.{os.getpid()}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as rf:
            json.dump({"completed": list(completed), "failed": failed, "bundleIndex": bundle_index, "version": RUNNER_VERSION}, rf, indent=2)
        os.replace(tmp_path, resume_file)

    for idx, book in enumerate(remaining, 1):
        rel_dir = os.path.relpath(os.path.dirname(os.path.abspath(book["path"])), os.path.abspath(args.input))
        if rel_dir in (".", "") or rel_dir.startswith(".."):
            rel_dir = ""
        target_dir = os.path.join(args.output, rel_dir) if rel_dir else args.output
        os.makedirs(target_dir, exist_ok=True)
        display_rel = os.path.join(rel_dir, book["name"]) if rel_dir else book["name"]
        print(f"[{len(completed) + 1}/{len(books)}] جاري تحويل: {display_rel} ({book['size_mb']} MB)...")
        try:
            markdown, method = convert_file(book, args.server, args.api_key, args.team_code, args.diagrams)
            base_name = os.path.splitext(book["name"])[0]

            md_path = os.path.join(target_dir, f"{base_name}.md")
            with open(md_path, "w", encoding="utf-8") as mf:
                mf.write(markdown)

            md_arc = os.path.join("نصوص_markdown", rel_dir, f"{base_name}.md").replace("\\", "/") if rel_dir else f"نصوص_markdown/{base_name}.md"
            saved_files = [(md_path, md_arc)]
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
                    docx_path = os.path.join(target_dir, f"{base_name}.docx")
                    with open(docx_path, "wb") as df:
                        df.write(docx_bytes)
                    docx_arc = os.path.join(rel_dir, f"{base_name}.docx").replace("\\", "/") if rel_dir else f"{base_name}.docx"
                    saved_files.append((docx_path, docx_arc))
                    print(f"   تم حفظ: {docx_arc} و {md_arc} ({method})\n")
                except Exception as docx_err:
                    print(f"   تم حفظ {md_arc} ({method}) - تعذر تصدير .docx: {docx_err}\n")
            else:
                print(f"   تم استخراج وحفظ: {md_arc} ({method})\n")

            completed.add(book["path"])
            current_batch.extend(saved_files)
            save_resume_atomic()

            if method not in ("local_markdown", "remote_digital_pdf"):
                time.sleep(3.6)

            if len(current_batch) >= args.bundle_size or idx == len(remaining):
                zip_name = f"حزمة_الكتب_المضغوطة_{bundle_index}.zip"
                zip_path = os.path.join(args.output, zip_name)
                print(f"جاري إنشاء الحزمة المضغوطة: {zip_name}...")

                with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
                    for f_path, arc_name in current_batch:
                        if os.path.exists(f_path):
                            zf.write(f_path, arcname=arc_name)

                print(f"تم إنشاء الحزمة بنجاح: {zip_name}\n")
                current_batch = []
                bundle_index += 1
                save_resume_atomic()

        except Exception as e:
            print(f"تعثر تحويل {display_rel}: {str(e)}\n")
            failed.append({"file": book["path"], "relativePath": display_rel, "error": str(e), "timestamp": datetime.now().isoformat()})
            save_resume_atomic()

    print(f"\nاكتملت كافة العمليات وحفظت النتائج في: {args.output}")


if __name__ == "__main__":
    main()
