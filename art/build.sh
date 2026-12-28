#!/bin/sh
# Rebuilds the models with Blender. Needs Python 3.13 and `pip install bpy==5.3.1`; set PYTHON to that Python.
set -eu
cd "$(dirname "$0")"
"${PYTHON:-python3}" player.py
"${PYTHON:-python3}" stadium.py
"${PYTHON:-python3}" people.py
