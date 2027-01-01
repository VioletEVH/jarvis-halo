"""Import a local JarvisHalo ZipVoice reference and its transcript."""
import os
from pathlib import Path
import re
import wave

import numpy as np
import soundfile as sf


def save(folder, src, name, text):
    name, text = name.strip(), text.strip()
    reserved = os.path.isreserved(name) if hasattr(os.path, 'isreserved') else Path(name).is_reserved()
    if not re.fullmatch(r'[\w-]{1,32}', name) or reserved:
        raise ValueError("音色名称请用 1–32 个汉字、字母、数字、下划线或短横线。")
    if not 1 <= len(text) <= 100 or not any(c.isalnum() for c in text):
        raise ValueError("请填写录音里实际说出的文字，最多 100 字。")
    folder.mkdir(exist_ok=True)
    wav, txt = (folder / (name+ext) for ext in ('.wav','.txt'))
    if wav.exists() or txt.exists():
        raise ValueError("音色名称已使用，请换一个名称。")
    with sf.SoundFile(src) as f:
        if not 2 <= f.frames / f.samplerate <= 8 or f.channels > 2 or f.samplerate > 192000:
            raise ValueError("请选一段 2 至 8 秒的单声道或立体声录音，建议约 3 秒。")
        x = f.read(dtype="float32", always_2d=True).mean(axis=1)
        sr = f.samplerate
    if not np.isfinite(x).all() or np.sqrt(np.mean(x*x)) < .001:
        raise ValueError("参考音量过小或音频无效，请更换录音。")
    if sr != 24000:
        import soxr
        x = soxr.resample(x, sr, 24000)
    pcm = np.clip(x*32767, -32768, 32767).astype("<i2")
    with txt.open('x',encoding='utf8') as fp:
        fp.write(text)
    try:
        with wav.open('xb') as fp:
            with wave.open(fp,'wb') as out:
                out.setparams((1,2,24000,0,'NONE','not compressed'))
                out.writeframes(pcm.tobytes())
    except Exception:
        txt.unlink(missing_ok=True)
        raise
    return name


def main():
    from tkinter import Tk, filedialog, messagebox, simpledialog
    root = Tk()
    root.withdraw()
    root.attributes('-topmost', True)
    src = filedialog.askopenfilename(parent=root, title="选取单人说话片段 · 建议 3 秒，最长 8 秒",
                                     filetypes=[("参考录音", "*.wav *.flac *.mp3")])
    if not src:
        return
    name = simpledialog.askstring("JarvisHalo · 离线克隆", "给这个音色取个名字", parent=root)
    if not name:
        return
    text = simpledialog.askstring("JarvisHalo · 参考原文", "请逐字输入录音里说的话，保留标点。", parent=root)
    if not text:
        return
    try:
        folder = Path(os.environ['JARVIS_ZIPVOICE_DIR']) / 'profiles'
        name = save(folder, src, name, text)
    except ValueError as exc:
        return messagebox.showerror("未导入", str(exc), parent=root)
    except (OSError, RuntimeError):
        return messagebox.showerror("未导入", "无法读取音频或保存音色，请检查文件。", parent=root)
    messagebox.showinfo("已保存到本机", f"打开 JarvisHalo 的「离线克隆」，刷新后就能试听「{name}」。", parent=root)


if __name__ == '__main__':
    main()
