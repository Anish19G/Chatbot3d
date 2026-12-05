"""
Loads the Aura website assistant (docs/aura-assistant/knowledge.md) into a
running Aura API: renames the workspace, updates the default agent and
replaces the knowledge documents.

Usage (API running on localhost:4000):
    python docs/aura-assistant/load.py
Options via environment: AURA_API, AURA_EMAIL, AURA_PASSWORD, AURA_ORG_NAME_SQL=0
"""
import json
import os
import re
import subprocess
import urllib.request
from pathlib import Path

API = os.environ.get("AURA_API", "http://localhost:4000")
EMAIL = os.environ.get("AURA_EMAIL", "demo@aura.dev")
PASSWORD = os.environ.get("AURA_PASSWORD", "demo-password")
SRC = Path(__file__).with_name("knowledge.md").read_text(encoding="utf-8")


def call(method, path, body=None, token=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("content-type", "application/json")
    if token:
        req.add_header("authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=180) as r:
        raw = r.read()
        return json.loads(raw) if raw else None


def field(label):
    m = re.search(rf"\*\*{label}:\*\*\s*(.+?)(?=\n\n\*\*|\n\n---)", SRC, re.S)
    return m.group(1).strip()


token = call("POST", "/api/auth/login", {"email": EMAIL, "password": PASSWORD})["accessToken"]

agents = call("GET", "/api/agents", token=token)
agent = next((a for a in agents if a.get("isDefault")), agents[0])
call("PATCH", f"/api/agents/{agent['id']}", {
    "name": field("Agent name"),
    "greeting": field("Greeting"),
    "instructions": field("Instructions"),
    "handoverRules": "Hand over to a person for: " + field("Hand over to a person for"),
    "businessHours": {"mon": ["09:00", "17:00"], "tue": ["09:00", "17:00"], "wed": ["09:00", "17:00"],
                      "thu": ["09:00", "17:00"], "fri": ["09:00", "17:00"], "sat": None, "sun": None},
}, token)
print("Agent updated:", field("Agent name"))

# The workspace name has no API endpoint yet: set it in the database directly.
if os.environ.get("AURA_ORG_NAME_SQL", "1") == "1":
    name = field("Business name").replace("'", "''")
    subprocess.run(["docker", "exec", "aura-platform-db-1", "psql", "-U", "omni", "-d", "omni", "-qc",
                    f"update organizations set name = '{name}' where id = (select org_id from agents where id = '{agent['id']}')"],
                   check=True)
    print("Workspace renamed:", field("Business name"))

for doc in call("GET", "/api/knowledge", token=token):
    call("DELETE", f"/api/knowledge/{doc['id']}", token=token)

docs = re.findall(r"^## Document: (.+?)\n\n(.+?)(?=\n## |\Z)", SRC, re.S | re.M)
for title, content in docs:
    d = call("POST", "/api/knowledge", {"title": title.strip(), "content": content.strip()}, token)
    print(f"Knowledge: {d['title']} ({d['status']}, {d['chunkCount']} passages)")
