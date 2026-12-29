#!/usr/bin/env python3
import importlib.util
import sys

sys.exit(0 if importlib.util.find_spec("faster_whisper") else 1)
