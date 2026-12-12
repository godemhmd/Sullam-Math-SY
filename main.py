import os
import webbrowser
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv, set_key
from fastapi import FastAPI, Form, File, UploadFile, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from engines.sympy_engine import solve_with_sympy
from engines.gemini_engine import solve_with_ai, get_config
from database.storage import (
    init_db,
    get_cached_solution,
    save_to_cache,
    add_to_notebook,
    get_notebook_items,
    delete_notebook_item,
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
ENV_PATH = BASE_DIR / ".env"

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield

app = FastAPI(title="سُلَّم - حلول رياضيات المنهاج السوري", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

@app.get("/")
def serve_home():
    return FileResponse(str(STATIC_DIR / "index.html"))

@app.get("/api/settings")
def read_settings():
    cfg = get_config()
    return {
        "provider": cfg["provider"],
        "has_key": bool(cfg["api_key"] and cfg["api_key"] != "your_gemini_api_key_here"),
        "model_name": cfg["model_name"],
        "ollama_url": cfg["ollama_url"],
        "proxy_url": cfg["proxy_url"],
        "version": "v1.0.0 (الإصدار المستقر الأول)"
    }

class SettingsPayload(BaseModel):
    provider: str
    api_key: str = ""
    model_name: str = ""
    ollama_url: str = "http://127.0.0"
    proxy_url: str = ""

@app.post("/api/settings")
def update_settings(payload: SettingsPayload):
    if not ENV_PATH.exists():
        ENV_PATH.touch()
    set_key(str(ENV_PATH), "AI_PROVIDER", payload.provider)
    if payload.model_name.strip():
        set_key(str(ENV_PATH), "AI_MODEL_NAME", payload.model_name.strip())
    if payload.api_key.strip():
        set_key(str(ENV_PATH), "AI_API_KEY", payload.api_key.strip())
    if payload.ollama_url.strip():
        set_key(str(ENV_PATH), "OLLAMA_URL", payload.ollama_url.strip())
    set_key(str(ENV_PATH), "PROXY_URL", payload.proxy_url.strip())
    load_dotenv(override=True)
    return {"status": "success", "message": "تم حفظ الإعدادات وتطبيقها فوراً."}


@app.post("/api/test-connection")
def test_provider_connection(payload: SettingsPayload):
    from google import genai
    from openai import OpenAI
    from engines.gemini_engine import OPENAI_COMPATIBLE_URLS, get_config

    cfg = get_config()
    provider = payload.provider
    api_key = payload.api_key.strip() or cfg["api_key"]
    model_name = payload.model_name.strip() or cfg["model_name"]

    if provider == "demo":
        return {"status": "success", "message": "✅ النموذج التجريبي المدمج يعمل محلياً بنجاح!"}

    try:
        if provider == "gemini":
            if not api_key or api_key == "your_gemini_api_key_here":
                raise ValueError("يرجى إدخال مفتاح Gemini أولاً.")
            client = genai.Client(api_key=api_key)
            client.models.generate_content(model=model_name or "gemini-3.5-flash-lite", contents="أجب بكلمة: جاهز")
            return {"status": "success", "message": f"✅ تم الاتصال بنجاح مع Google Gemini ({model_name})!"}

        if provider == "ollama":
            base_url = payload.ollama_url.strip() or cfg["ollama_url"]
            key_to_use = "ollama"
        else:
            if not api_key:
                raise ValueError(f"يرجى إدخال مفتاح API الخاص بمزود ({provider}) أولاً.")
            base_url = OPENAI_COMPATIBLE_URLS.get(provider, "https://openai.com")
            key_to_use = api_key

        client = OpenAI(base_url=base_url, api_key=key_to_use)
        client.chat.completions.create(
            model=model_name,
            messages=[{"role": "user", "content": "Say OK"}],
            max_tokens=5
        )
        return {"status": "success", "message": f"✅ تم الاتصال بنجاح مع {provider.upper()} ({model_name})!"}

    except Exception as e:
        err_msg = str(e)
        if "401" in err_msg or "Unauthorized" in err_msg or "API_KEY_INVALID" in err_msg:
            friendly = "المفتاح (Token / API Key) غير صحيح أو منتهي الصلاحية."
        elif "403" in err_msg or "location" in err_msg.lower():
            friendly = "الخدمة محجوبة جغرافياً في منطقتك، يرجى تشغيل VPN والمحاولة مجدداً."
        elif "429" in err_msg or "quota" in err_msg.lower():
            friendly = "تم تجاوز الحد المجاني المسموح حالياً، انتظر دقيقة أو جرب مزوداً آخر."
        elif "Connection" in err_msg or "connect" in err_msg.lower():
            friendly = "تعذر الاتصال بالخادم، تأكد من اتصال الإنترنت (أو تشغيل برنامج Ollama)."
        else:
            friendly = err_msg
        raise HTTPException(status_code=400, detail=f"❌ فشل الاتصال: {friendly}")


@app.get("/api/vpn/status")
def get_vpn_status():
    import socket
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(1.0)
    is_open = sock.connect_ex(("127.0.0.1", 9050)) == 0
    sock.close()
    cfg = get_config()
    active = is_open and ("9050" in cfg.get("proxy_url", ""))
    return {"active": active, "tor_running": is_open}

@app.post("/api/vpn/toggle")
def toggle_built_in_vpn():
    import subprocess, time, socket
    cfg = get_config()
    currently_active = "9050" in cfg.get("proxy_url", "")
    if not ENV_PATH.exists():
        ENV_PATH.touch()

    if currently_active:
        set_key(str(ENV_PATH), "PROXY_URL", "")
        load_dotenv(override=True)
        return {"status": "success", "active": False, "message": "🔴 تم إيقاف نفق VPN المدمج."}
    else:
        # تشغيل خدمة Tor في الخلفية
        subprocess.run(["sudo", "service", "tor", "start"], check=False)
        for _ in range(10):
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(0.5)
            if sock.connect_ex(("127.0.0.1", 9050)) == 0:
                sock.close()
                break
            sock.close()
            time.sleep(0.5)
        proxy_val = "socks5h://127.0.0.1:9050"
        set_key(str(ENV_PATH), "PROXY_URL", proxy_val)
        load_dotenv(override=True)
        return {"status": "success", "active": True, "message": "🟢 تم تشغيل نفق VPN المدمج وربطه بالأداة بنجاح!"}

@app.post("/api/solve")
async def solve_problem(
    problem_text: str = Form(""),
    stage: str = Form("highschool"),
    grade: str = Form("الثالث الثانوي العلمي - البكالوريا"),
    subject: str = Form("التحليل الرياضي"),
    image: Optional[UploadFile] = File(None),
):
    image_bytes = await image.read() if (image and image.filename) else None
    if not problem_text.strip() and not image_bytes:
        raise HTTPException(status_code=400, detail="يرجى كتابة نص المسألة أو إرفاق صورة واضحة لها.")

    if problem_text.strip() and not image_bytes:
        cached = get_cached_solution(problem_text, stage, grade, subject)
        if cached:
            return {"status": "success", "data": cached}

        sympy_result = solve_with_sympy(problem_text, grade_stage=stage)
        if sympy_result:
            sympy_result.setdefault("practice_problem", "")
            save_to_cache(problem_text, stage, grade, subject, sympy_result)
            return {"status": "success", "data": sympy_result}

    try:
        ai_result = solve_with_ai(problem_text=problem_text, image_bytes=image_bytes, stage=stage, grade=grade, subject=subject)
        if problem_text.strip() and not image_bytes and "demo" not in ai_result.get("source", ""):
            save_to_cache(problem_text, stage, grade, subject, ai_result)
        return {"status": "success", "data": ai_result}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"حدث خطأ أثناء تحليل المسألة: {str(e)}")

class SaveNotebookRequest(BaseModel):
    title: str
    stage: str
    grade: str
    subject: str
    solution: dict

@app.post("/api/notebook")
def save_to_notebook_endpoint(payload: SaveNotebookRequest):
    item_id = add_to_notebook(payload.title, payload.stage, payload.grade, payload.subject, payload.solution)
    return {"status": "success", "id": item_id}

@app.get("/api/notebook")
def list_notebook_endpoint():
    return {"status": "success", "items": get_notebook_items()}

@app.delete("/api/notebook/{item_id}")
def delete_notebook_endpoint(item_id: int):
    if not delete_notebook_item(item_id):
        raise HTTPException(status_code=404, detail="المسألة غير موجودة.")
    return {"status": "success"}

if __name__ == "__main__":
    import uvicorn
    threading.Timer(1.2, lambda: webbrowser.open("http://127.0.0.1:8000")).start()
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)