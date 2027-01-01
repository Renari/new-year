"""Bundle the static tracker for GitHub Pages or offline viewing."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUTPUT = ROOT / "docs" / "index.html"


def build():
    html = (SRC / "layout.html").read_text(encoding="utf-8")
    for marker, filename in [("__DATA__", "data.js"), ("__APP__", "app.js")]:
        if html.count(marker) != 1:
            raise ValueError(f"Expected one {marker} placeholder in layout.html")
        html = html.replace(marker, (SRC / filename).read_text(encoding="utf-8"))
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_bytes(html.encode("utf-8"))


if __name__ == "__main__":
    build()
