#!/bin/bash
cd "$(dirname "$0")"
echo "⏳ جاري تثبيت مكتبات منصة سُلَّم..."
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install --default-timeout=300 --retries=20 -r requirements.txt
cp -n .env.example .env 2>/dev/null || true
echo "✅ اكتمل التثبيت بنجاح!"
