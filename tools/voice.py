"""Install and run JarvisHalo offline speech and optional language packs."""
import argparse
import hashlib
from http.client import HTTPException
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen
import venv

PROJECT = Path(__file__).resolve().parents[1]
MODEL = "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia"
MULTI = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
SOURCE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
# Upstream: https://k2-fsa.github.io/sherpa/onnx/tts/zipvoice.html
# Keep the published SHA-256 and byte count together for both online and cached installs.
DOWNLOADS = {
    MULTI + ".tar.bz2": ("tts-models", 128774318, "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427"),
    MODEL + ".tar.bz2": ("tts-models", 109162785, "77219c8b40f4ee8d73a7f902305ff6c1128ef9b54461c41b4ca6ed890b6c2803"),
    "vocos_24khz.onnx": ("vocoder-models", 54157409, "bcb3b970e384161c4d634f0bb9e999ff1c471b34c9bc0b1049a5014065ed3cc0"),
    "lexicon-en-us.txt": ("tts-models", 6305773, "8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a"),
}
MEMBERS = {
    "decoder.int8.onnx": "3cc2e08a96610d7ea1b227398e97cdbbe0414499741d3aec0b8113db2a2ab251",
    "encoder.int8.onnx": "f2de9a761a85e5ddd125dee6e05bad1c7ee92c11b83b4d775dab216a6aa41379",
    "lexicon.txt": "c94b049d970e971acdc2a7e5e7b23ca594222a9d640e417c711f2ad1e7bb7d46",
    "tokens.txt": "ce98c1afc5f7a20c2484dffdd68a1fff0a4a2cc707328833750c4476c37cdbda",
}
MULTI_MEMBERS = {
    "duration_predictor.int8.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
    "text_encoder.int8.onnx": "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff",
    "vector_estimator.int8.onnx": "20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd",
    "vocoder.int8.onnx": "e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152",
    "tts.json": "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09",
    "unicode_indexer.bin": "8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30",
    "voice.bin": "67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8",
    "LICENSE": "0dfe0d0ba84416fe3879d9a34f4909d8d0137c78d1e95834177b0414ac096fa2",
    "README.md": "a96c347945f7c8bc1673bea3525b1ac8d36fdde556e1e0a6a186052429caf863",
}
PACKAGES = ("sherpa-onnx==2.0.4", "numpy>=2,<3", "soundfile==0.14.0", "lameenc==1.9.0", "soxr>=1.0,<2")


def matches(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == digest


def fetch_file(name, target, cache, url, size, digest):
    source = cache / name if cache else url
    print(f"读取 {source}（{size / 1000000:.1f} MB）", flush=True)
    with (source.open("rb") if cache else urlopen(url, timeout=60)) as src, target.open("wb") as out:
        remaining = size + 1
        while remaining and (chunk := src.read(min(1024 * 1024, remaining))):
            out.write(chunk)
            remaining -= len(chunk)
    if target.stat().st_size != size or not matches(target, digest):
        raise RuntimeError(f"{name} 大小或 SHA-256 不符，请重新下载。")


def fetch(name, target, cache):
    category, size, digest = DOWNLOADS[name]
    fetch_file(name, target, cache, SOURCE + category + "/" + name, size, digest)


def prepare_models(root, cache, *, multi=False):
    model, members = (MULTI, MULTI_MEMBERS) if multi else (MODEL, MEMBERS)
    folder = root / model
    folder.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as temp:
        stage = Path(temp)
        if not all(matches(folder / name, digest) for name, digest in members.items()):
            archive = stage / "model.tar.bz2"
            fetch(model + ".tar.bz2", archive, cache)
            print("解压并校验模型…", flush=True)
            # Copy only known regular files, never example voices or archive paths.
            pending = {model + "/" + name: name for name in members}
            with tarfile.open(archive, "r|bz2") as bundle:
                for member in bundle:
                    name = pending.pop(member.name, None)
                    if not name:
                        continue
                    if not member.isfile():
                        raise RuntimeError(f"模型文件无效：{name}")
                    with bundle.extractfile(member) as src, (stage / name).open("wb") as out:
                        shutil.copyfileobj(src, out)
                    if not matches(stage / name, members[name]):
                        raise RuntimeError(f"模型解压校验失败：{name}")
            if pending:
                raise RuntimeError("模型缺少文件：" + "、".join(pending.values()))
            for name in members:
                (stage / name).replace(folder / name)
        if not multi:
            for name in ("vocos_24khz.onnx", "lexicon-en-us.txt"):
                if not matches(root / name, DOWNLOADS[name][2]):
                    fetch(name, stage / name, cache)
                    (stage / name).replace(root / name)


def install_packages(python, packages, wheelhouse):
    extra = ["--no-index", "--find-links", str(wheelhouse.resolve())] if wheelhouse else []
    subprocess.run([python, "-E", "-B", "-m", "pip", "install", "--disable-pip-version-check",
                    "--only-binary=:all:", *extra, *packages], check=True)


def execute(action, root, args):
    python = root / ".venv" / "Scripts" / "python.exe"
    env = dict(os.environ, JARVIS_ZIPVOICE_DIR=str(root))

    def run(*command):
        subprocess.run([python, "-E", "-B", *command], cwd=PROJECT, env=env, check=True)

    if action == "install":
        print(f"准备独立语音环境：{root}", flush=True)
        try:
            import tkinter
        except ImportError:
            raise RuntimeError("请用 Python 安装程序补装 Tcl/Tk 后再试。") from None
        if not python.is_file():
            venv.EnvBuilder(with_pip=True).create(root / ".venv")
        install_packages(python, PACKAGES, args.wheelhouse)
        prepare_models(root, args.cache)
        print("验证语音引擎…", flush=True)
        run("-c", "import offline_voice, import_voice, soxr, lameenc, tkinter; offline_voice._load()")
        print("安装成功。接下来选 2 导入录音和原文，或运行 python tools/voice.py import。")
        return

    files = [root / MODEL / name for name in MEMBERS] + [root / "vocos_24khz.onnx", root / "lexicon-en-us.txt"]
    if not python.is_file() or not all(file.is_file() for file in files):
        raise RuntimeError("语音环境不完整，请先选 1 或运行 python tools/voice.py install。")
    if action == "multi":
        prepare_models(root, args.cache, multi=True)
        print("验证 Supertonic 3…", flush=True)
        run("-c", "import offline_voice; offline_voice._load_multi()")
        print("已装好日语和韩语预设音色。请在语音设置中选择对应的播报语言。")
    elif action == "translate":
        import voice_translation
        voice_translation.install(root, args.cache, args.wheelhouse)
    elif action == "import":
        print("准备一段 2–8 秒的单人录音（WAV、FLAC 或 MP3）及逐字原文。", flush=True)
        run("import_voice.py")
    else:
        if not any(wav.with_suffix(".txt").is_file() for wav in (root / "profiles").glob("*.wav")):
            raise RuntimeError("请先选 2 或运行 python tools/voice.py import 导入录音和原文。")
        print("正在启动 JarvisHalo 离线语音版。使用时请保留此终端窗口。", flush=True)
        run("server.py")


def menu():
    print("\nJarvisHalo · 离线语音")
    print("  1   安装或修复中英语音模型（首次联网下载约 170 MB 模型和额外依赖）")
    print("  2   导入一段录音和对应原文")
    print("  3   启动 JarvisHalo 离线语音版")
    print("  4   选装日韩预设音色（Supertonic 3，约 129 MB）")
    print("  5   选装离线翻译（约 496 MB 和额外依赖）")
    print("  0   退出")
    while True:
        choice = input("请输入数字，按回车确认：").strip()
        if choice in ("0", "1", "2", "3", "4", "5"):
            return (None, "install", "import", "start", "multi", "translate")[int(choice)]


def main():
    parser = argparse.ArgumentParser(description="JarvisHalo · 离线语音")
    parser.add_argument("action", choices=["install", "import", "start", "multi", "translate"], nargs="?")
    parser.add_argument("--directory", type=Path, help="指定独立语音目录；默认 %%LOCALAPPDATA%%\\JarvisHalo\\Voice")
    parser.add_argument("--cache", type=Path, help="安装时从指定目录读取对应的模型文件")
    parser.add_argument("--wheelhouse", type=Path, help="安装时从指定目录读取 Python 包，不联网访问 PyPI")
    args = parser.parse_args()
    if os.name != "nt" or sys.version_info < (3, 11) or sys.maxsize < 2**32:
        parser.error("请在 Windows 上使用 Python 3.11 或更高版本的 64 位安装包。")
    root = (args.directory or Path(os.environ["LOCALAPPDATA"]) / "JarvisHalo" / "Voice").resolve()
    while action := args.action or menu():
        try:
            execute(action, root, args)
        except (OSError, HTTPException, tarfile.TarError, RuntimeError, subprocess.CalledProcessError) as exc:
            print(f"JarvisHalo 离线语音：{exc}", file=sys.stderr)
            if action in ("install", "multi", "translate"):
                print("请检查网络、可用磁盘空间和上方错误后重试。已导入的音色会保留。", file=sys.stderr)
            if args.action:
                sys.exit(1)
        if args.action:
            return


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("已停止。")
