#!/usr/bin/env bash
# Composio runs every action through one executor, with the action itself in a tool_slug argument. A deny rule
# in settings.json matches a tool's NAME, so it cannot see the slug: to the permission check, reading a mailbox
# and sending from it are the same call. This hook reads the slug and refuses the sending ones.
#
# It is the same fail-safe as the deny list, in the one place the deny list cannot reach. Reads are untouched,
# so Composio still works as the core of how mail reaches the apps.
#
# What it does NOT cover, and nothing in this repository can: Claude Duet reaches the same Composio account
# through claude.ai, where no settings file of ours applies. That half is a standing rule in Duet.
set -u
payload=$(cat)

python3 -I -c '
import json, re, sys

try:
    d = json.loads(sys.stdin.read() or "{}")
except Exception:
    sys.exit(0)                                   # unreadable payload: say nothing, let the usual check decide

name = str(d.get("tool_name") or "")
if not name.startswith("mcp__Composio__"):
    sys.exit(0)

# Kevin presses send. Always. The same goes for anything else that reaches another person: no invitations, no
# notifications, no forwarding. These are the verbs that do that, as Composio spells its action slugs.
VERBS = ("SEND", "REPLY", "FORWARD", "INVITE")
blob = json.dumps(d.get("tool_input") or {})
slugs = re.findall(r"[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+", blob)
hit = sorted({s for s in slugs if any(v in s.split("_") for v in VERBS)})

if not hit:
    sys.exit(0)

print(json.dumps({
    "hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": (
            "Blocked by the never-send fail-safe: " + ", ".join(hit) + ". Kevin presses send himself, always, "
            "and nothing here invites or notifies anyone else. Draft it and hand it to him instead. Do not "
            "route around this with another tool, a script or a subagent."
        ),
    },
    "systemMessage": "Never-send fail-safe stopped a Composio action: " + ", ".join(hit),
}))
' <<< "$payload"
