import os
import json
import re
import base64
from io import BytesIO
from PIL import Image
from dotenv import load_dotenv
from google import genai
from google.genai import types
from openai import OpenAI

def get_config():
    load_dotenv(override=True)
    return {
        "provider": os.getenv("AI_PROVIDER", "demo"),
        "api_key": os.getenv("AI_API_KEY", os.getenv("GEMINI_API_KEY", "")),
        "model_name": os.getenv("AI_MODEL_NAME", os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")),
        "ollama_url": os.getenv("OLLAMA_URL", "http://127.0.0"),
    }

def build_system_instruction(stage: str, grade: str, subject: str) -> str:
    return f"""أنت أستاذ رياضيات سوري خبير. اشرح حل المسألة لصف ({grade}) مبحث ({subject}) بالتفصيل خطوة بخطوة وفق سلم التصحيح الوزاري السوري.
أعد الإجابة بصيغة JSON صالحة حصراً بالبنية التالية:
{{
  "problem_latex": "نص المسألة",
  "steps": [
    {{
      "title": "عنوان الخطوة",
      "reason": "التعليل والقاعدة من الكتاب السوري",
      "math": "اكتب الكسور دائماً بصيغة (البسط)/(المقام) مثل (x)/(3) بدون استخدام كلمة frac إطلاقاً",
      "tip": "تنبيه مهم للطالب"
    }}
  ],
  "final_answer": "النتيجة النهائية",
  "practice_problem": "مسألة تدريبية مشابهة"
}}"""

def _parse_ai_output(raw_text: str, problem_text: str) -> dict:
    text = str(raw_text).strip().replace('\x0c', '\\f')
    titles = re.findall(r'"title"\s*:\s*"(.*?)"', text, flags=re.S)
    reasons = re.findall(r'"reason"\s*:\s*"(.*?)"', text, flags=re.S)
    maths = re.findall(r'"math"\s*:\s*"(.*?)"', text, flags=re.S)
    tips = re.findall(r'"tip"\s*:\s*"(.*?)"', text, flags=re.S)
    final_m = re.search(r'"final_answer"\s*:\s*"(.*?)"', text, flags=re.S)
    prac_m = re.search(r'"practice_problem"\s*:\s*"(.*?)"', text, flags=re.S)

    if titles:
        steps = [
            {
                "title": titles[i],
                "reason": reasons[i] if i < len(reasons) else "",
                "math": maths[i] if i < len(maths) else "",
                "tip": tips[i] if i < len(tips) else ""
            }
            for i in range(len(titles))
        ]
        return {
            "problem_latex": problem_text or "المسألة المطروحة",
            "steps": steps,
            "final_answer": final_m.group(1) if final_m else "تم الحل أعلاه",
            "practice_problem": prac_m.group(1) if prac_m else ""
        }

    return {
        "problem_latex": problem_text or "المسألة المطروحة",
        "steps": [{"title": "خطوات الحل", "reason": text, "math": "", "tip": ""}],
        "final_answer": "راجع الخطوات أعلاه",
        "practice_problem": ""
    }

OPENAI_COMPATIBLE_URLS = {
    "github": "https://azure.com",
    "groq": "https://groq.com",
    "openrouter": "https://openrouter.ai",
    "openai": "https://openai.com",
    "deepseek": "https://deepseek.com",
}

def solve_with_ai(problem_text: str = "", image_bytes: bytes | None = None, stage: str = "highschool", grade: str = "الثالث الثانوي العلمي - البكالوريا", subject: str = "التحليل الرياضي") -> dict:
    cfg = get_config()
    provider = cfg["provider"]
    api_key = cfg["api_key"]
    model_name = cfg["model_name"]

    if provider == "demo":
        return {
            "source": "demo",
            "problem_latex": problem_text or "مسألة مصورة",
            "steps": [{"title": "الوضع التجريبي", "reason": "اختر مزوداً من الإعدادات للمسائل الكلامية والصور.", "math": "", "tip": ""}],
            "final_answer": "يرجى تفعيل Gemini أو GitHub من الإعدادات",
            "practice_problem": ""
        }

    system_prompt = build_system_instruction(stage, grade, subject)

    if provider == "gemini":
        if not api_key:
            raise ValueError("يرجى إدخال مفتاح Gemini في الإعدادات.")
        client = genai.Client(api_key=api_key)
        contents = list()
        if image_bytes:
            contents.append(Image.open(BytesIO(image_bytes)))
        contents.append(f"حل المسألة التالية وفق المنهاج السوري:\n{problem_text}")
        response = client.models.generate_content(
            model=model_name or "gemini-3.5-flash-lite",
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=system_prompt, temperature=0.2, response_mime_type="application/json"),
        )
        res = _parse_ai_output(response.text, problem_text)
        res["source"] = f"Gemini ({model_name})"
        return res

    base_url = cfg["ollama_url"] if provider == "ollama" else OPENAI_COMPATIBLE_URLS.get(provider, "https://azure.com")
    key_to_use = "ollama" if provider == "ollama" else api_key
    if not key_to_use:
        raise ValueError("يرجى إدخال مفتاح الربط في الإعدادات.")

    client = OpenAI(base_url=base_url, api_key=key_to_use)
    messages = [{"role": "system", "content": system_prompt}]
    if image_bytes:
        b64 = base64.b64encode(image_bytes).decode("utf-8")
        messages.append({
            "role": "user",
            "content": [
                {"type": "text", "text": f"اقرأ المسألة في الصورة وحلها وفق المنهاج السوري. {problem_text}"},
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}
            ]
        })
    else:
        messages.append({"role": "user", "content": f"حل المسألة التالية وفق المنهاج السوري:\n{problem_text}"})

    resp = client.chat.completions.create(model=model_name or "gpt-4o-mini", messages=messages, temperature=0.2)
    raw_out = resp if isinstance(resp, str) else resp.choices[0].message.content
    res = _parse_ai_output(raw_out, problem_text)
    res["source"] = f"{provider.upper()} ({model_name})"
    return res
