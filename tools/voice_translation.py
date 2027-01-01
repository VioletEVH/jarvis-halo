"""Optional M2M100 translation for JarvisHalo speech, invoked by tools/voice.py."""
import os
from pathlib import Path
import subprocess
import tempfile

from voice import PROJECT, fetch_file, install_packages, matches

# Pin the CTranslate2 INT8 conversion, not the original PyTorch checkpoint.
SOURCE = ("https://huggingface.co/jncraton/m2m100_418M-ct2-int8/resolve/"
          "7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0/")
FILES = {
    "config.json": (189, "4244772990e30069563e3ddfb4ad6dc95bdfd2ac3de667ea8858c9b0a8433fa8"),
    "shared_vocabulary.json": (2796509, "7eb5d0ff184c6095c7c10f9911c0aea492250abd12854f9c3d787c64b1c6397e"),
    "sentencepiece.bpe.model": (2423393, "d8f7c76ed2a5e0822be39f0a4f95a55eb19c78f4593ce609e2edbc2aea4d380a"),
    "model.bin": (490667713, "d6703dd9f920ff896e45c3d97b490761bed5944937b90bbe6a7245f5652542d4"),
}
PACKAGES = ("ctranslate2==4.9.5", "sentencepiece==0.2.3")


def install(root, cache, wheelhouse):
    python = root / ".venv" / "Scripts" / "python.exe"
    install_packages(python, PACKAGES, wheelhouse)
    folder = root / "m2m100"
    folder.mkdir(exist_ok=True)
    if cache and (cache / "m2m100").is_dir():
        cache = cache / "m2m100"

    with tempfile.TemporaryDirectory(dir=root) as temp:
        for name, (size, digest) in FILES.items():
            if matches(folder / name, digest):
                continue
            staged = Path(temp) / name
            fetch_file(name, staged, cache, SOURCE + name, size, digest)
            staged.replace(folder / name)

    print("正在验证本地翻译（中文 → 英文）…", flush=True)
    check = (
        "from speech_translation import translate\n"
        "result = translate({'lines':[{'lang':'zh','text':'今天天气很好。'}],'target':'en'})\n"
        "if not any(c.isascii() and c.isalpha() for c in result['lines'][0]):\n"
        "    raise RuntimeError('翻译结果异常。')"
    )
    subprocess.run([python, "-E", "-B", "-c", check], cwd=PROJECT,
                   env=dict(os.environ, JARVIS_ZIPVOICE_DIR=str(root)), check=True)
    print("本地翻译已就绪。用选项 3 启动 JarvisHalo，在「语音设置」中选择播报语言。"
          "日语、韩语的离线朗读还需选项 4 的预设音色。")
