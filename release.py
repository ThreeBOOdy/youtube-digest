import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

FILES = [
    'manifest.json', 'background.js', 'content.js', 'settings.js',
    'options.js', 'options.html', 'options.css', 'sidepanel.js',
    'sidepanel.html', 'sidepanel.css', 'icons/icon16.png', 'icons/icon48.png',
    'icons/icon128.png', 'prompts/analysis.md', 'prompts/explain.md',
    'prompts/note-cleanup.md', 'prompts/translation.md', 'LICENSE',
    'README.md', 'README.zh-CN.md', 'PRIVACY.md', 'SECURITY.md',
    'study/index.html', 'study/style.css', 'study/app.mjs', 'study/session.mjs',
    'study/privacy.mjs', 'study/tutor.mjs', 'study/units.mjs',
]

manifest = json.loads(Path('manifest.json').read_text(encoding='utf-8'))
if manifest['name'] != 'YouTube Digest' or manifest['manifest_version'] != 3:
    sys.exit('扩展标识不匹配')
if sorted(manifest['host_permissions']) != sorted([
    'https://www.youtube.com/*', 'https://api.supadata.ai/*', 'https://modelflare.dev/*',
]) or manifest.get('optional_host_permissions'):
    sys.exit('主机权限不匹配')

# 命中时只输出文件名，不打印匹配内容。
pattern = re.compile(r'''\bsk-[A-Za-z0-9_-]{16,}|\bBearer [\w.-]{16,}|(?:aiApiKey|supadataApiKey)["']?\s*[:=]\s*["'][^"']+['"]''', re.I)
for name in FILES + ['provider.test.js', 'package.json']:
    path = Path(name)
    if not path.resolve().is_relative_to(Path.cwd()) or not path.is_file():
        sys.exit(f'文件缺失或越界 {name}')
    if not name.endswith('.png') and pattern.search(path.read_text(encoding='utf-8')):
        sys.exit(f'疑似凭据 {name}')
    if name.endswith(('.js', '.mjs')):
        subprocess.run(['node', '--check', name], check=True, capture_output=True)
print('Manifest, host permissions, JS syntax, allowlist and credential checks passed')

if sys.argv[1] == 'package':
    output = Path('youtube-digest-modelflare.zip')
    if output.is_symlink():
        sys.exit('打包目标不能是符号链接')
    with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
        for name in FILES:
            archive.write(name)
    with ZipFile(output) as archive:
        if archive.namelist() != FILES or any(archive.read(n) != Path(n).read_bytes() for n in FILES):
            sys.exit('ZIP 校验失败')
    print(f'{output} verified ({len(FILES)} files)')
