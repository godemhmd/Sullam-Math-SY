import sqlite3
import json
import hashlib
from pathlib import Path
from datetime import datetime

DB_PATH = Path(__file__).resolve().parent.parent / "sullam_math.db"


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """إنشاء جداول التخزين المؤقت ودفتر الطالب عند بدء التشغيل"""
    with get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS solution_cache (
                problem_hash TEXT PRIMARY KEY,
                problem_text TEXT NOT NULL,
                stage TEXT NOT NULL,
                grade TEXT NOT NULL,
                subject TEXT NOT NULL,
                solution_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS saved_solutions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                stage TEXT NOT NULL,
                grade TEXT NOT NULL,
                subject TEXT NOT NULL,
                solution_json TEXT NOT NULL,
                saved_at TEXT NOT NULL
            )
        """)
        conn.commit()


def _make_hash(problem_text: str, stage: str, grade: str, subject: str) -> str:
    raw = f"{problem_text.strip()}|{stage}|{grade}|{subject}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def get_cached_solution(problem_text: str, stage: str, grade: str, subject: str) -> dict | None:
    """البحث عن حل محفوظ مسبقاً لتسريع الأداء وتوفير حصة API"""
    if not problem_text.strip():
        return None
    p_hash = _make_hash(problem_text, stage, grade, subject)
    with get_connection() as conn:
        row = conn.execute(
            "SELECT solution_json FROM solution_cache WHERE problem_hash = ?",
            (p_hash,)
        ).fetchone()
        if row:
            data = json.loads(row["solution_json"])
            data["cached"] = True
            return data
    return None


def save_to_cache(problem_text: str, stage: str, grade: str, subject: str, solution: dict):
    """تخزين الحل الجديد في الذاكرة المؤقتة"""
    if not problem_text.strip():
        return
    p_hash = _make_hash(problem_text, stage, grade, subject)
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with get_connection() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO solution_cache
            (problem_hash, problem_text, stage, grade, subject, solution_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (p_hash, problem_text.strip(), stage, grade, subject, json.dumps(solution, ensure_ascii=False), now)
        )
        conn.commit()


def add_to_notebook(title: str, stage: str, grade: str, subject: str, solution: dict) -> int:
    """حفظ المسألة في دفتر الطالب الشخصي"""
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO saved_solutions (title, stage, grade, subject, solution_json, saved_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (title, stage, grade, subject, json.dumps(solution, ensure_ascii=False), now)
        )
        conn.commit()
        return cursor.lastrowid


def get_notebook_items() -> list[dict]:
    """جلب جميع المسائل المحفوظة في دفتر الطالب"""
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, title, stage, grade, subject, solution_json, saved_at FROM saved_solutions ORDER BY id DESC"
        ).fetchall()
        items = []
        for r in rows:
            items.append({
                "id": r["id"],
                "title": r["title"],
                "stage": r["stage"],
                "grade": r["grade"],
                "subject": r["subject"],
                "solution": json.loads(r["solution_json"]),
                "saved_at": r["saved_at"]
            })
        return items


def delete_notebook_item(item_id: int) -> bool:
    """حذف مسألة من دفتر الطالب"""
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM saved_solutions WHERE id = ?", (item_id,))
        conn.commit()
        return cursor.rowcount > 0
