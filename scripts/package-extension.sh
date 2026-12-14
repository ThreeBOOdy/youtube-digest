#!/usr/bin/env bash

set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/.." && pwd)"
cd "$repo_root"

command -v python >/dev/null 2>&1 || {
  printf 'Packaging failed: Python is required\n' >&2
  exit 1
}

# Keep the shell preflight and fail before packaging if any check fails.
checked_files="$(bash scripts/check-release.sh --print-files)"
[[ -n "$checked_files" ]] || exit 1
output=youtube-digest-modelflare.zip
[[ ! -L "$output" && ! -d "$output" ]] || exit 1

# Stage the Python build so a failed verification cannot replace a good ZIP.
stage="$(mktemp -d ./.youtube-digest-package.XXXXXX)"
trap 'rm -rf -- "$stage"' EXIT
while IFS= read -r file; do
  mkdir -p "$stage/$(dirname "$file")"
  cp -p "$file" "$stage/$file"
done <<< "$checked_files"
cp -p release.py provider.test.js package.json "$stage/"
(
  cd "$stage"
  python release.py package
)
python - "$stage/$output" "$checked_files" <<'PY'
import hashlib
import sys
from pathlib import Path
from zipfile import ZipFile

archive = Path(sys.argv[1])
expected = sys.argv[2].splitlines()
with ZipFile(archive) as z:
    if sorted(z.namelist()) != sorted(expected):
        sys.exit('ZIP entries differ from checked public allowlist')
    for name in expected:
        if z.read(name) != Path(name).read_bytes():
            sys.exit(f'ZIP content mismatch: {name}')
print('SHA-256:', hashlib.sha256(archive.read_bytes()).hexdigest())
PY
mv -f "$stage/$output" "$output"
