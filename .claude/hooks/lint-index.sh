#!/usr/bin/env bash
# Syntax-check the JavaScript inside claude-navigator/index.html after an edit.
#
# index.html holds the whole Mac app UI as one inline script. A stray bracket
# there breaks the app silently, so every edit gets checked. Node cannot parse
# HTML, so the <script> blocks are pulled out to a real file first (process
# substitution does not work with node --check).
#
# Reads the PostToolUse hook payload on stdin. Stays quiet unless the file it
# was given is index.html and the check fails.
set -uo pipefail

f=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty' 2>/dev/null) || exit 0
case "$f" in
  */claude-navigator/index.html) ;;
  *) exit 0 ;;
esac
[ -f "$f" ] || exit 0

out="${CLAUDE_PROJECT_DIR:-.}/.claude/hooks/.lint-index.js"
python3 - "$f" "$out" <<'PY' || exit 0
import re, sys
src = open(sys.argv[1], encoding='utf-8').read()
blocks = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', src, re.S)
open(sys.argv[2], 'w', encoding='utf-8').write('\n;\n'.join(blocks))
PY

if err=$(node --check "$out" 2>&1); then
  rm -f "$out"
  exit 0
fi
rm -f "$out"

# Tell Claude, not the user: a bad edit has to be fixed before anything else.
jq -nc --arg e "$err" '{
  decision: "block",
  reason: ("claude-navigator/index.html no longer parses as JavaScript. Fix this before doing anything else. Line numbers are for the extracted script blocks, not the HTML file.\n\n" + $e)
}'
exit 0
