#!/bin/bash
cd "$(dirname "$0")"
[ ! -d "venv" ] && ./install.sh
source venv/bin/activate
pip install -q -r requirements.txt
python main.py
