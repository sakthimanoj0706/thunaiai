import os
import sys
from pathlib import Path
from sarvamai import SarvamAI

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def load_env(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


load_env(Path(__file__).resolve().parent / ".env")
api_key = os.environ.get("SARVAM_API_KEY", "").strip()
if not api_key:
    raise RuntimeError("SARVAM_API_KEY is not set in .env or environment.")

client = SarvamAI(api_subscription_key=api_key)
response = client.chat.completions(
    model="sarvam-105b-conversations",
    messages=[
        {"role": "user", "content": "Vanakkam! Briefly introduce yourself in Tamil and Tanglish."}
    ],
)

print(response.choices[0].message.content)
