"""Optional local synthesis. Only the dedicated launcher sets JARVIS_ZIPVOICE_DIR."""
import os
from pathlib import Path
import re
import threading
import unicodedata

_lock = threading.Lock()
_engine = None
_engine_kind = None
_endpoint = "zipvoice-local-v1"


def home():
    return Path(os.environ["JARVIS_ZIPVOICE_DIR"])


def _multi_files():
    base = home() / "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
    files = {key: base / (key + ".int8.onnx") for key in
             ("duration_predictor", "text_encoder", "vector_estimator", "vocoder")}
    files.update(tts_json=base / "tts.json", unicode_indexer=base / "unicode_indexer.bin",
                 voice_style=base / "voice.bin")
    return files


def catalog():
    names = sorted(p.stem for p in (home() / "profiles").glob("*.wav")
                   if re.fullmatch(r"[\w-]{1,32}", p.stem) and p.with_suffix(".txt").is_file())
    return dict(available=bool(names), origin="本机", model="ZipVoice", voices=names,
                local=True, offline=True, endpoint=_endpoint,
                supportsMulti=all(path.is_file() for path in _multi_files().values()))


def _load():
    import sherpa_onnx as s
    base = home() / "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia"
    lexicons = [base / "lexicon.txt", home() / "lexicon-en-us.txt", Path(__file__).with_name("lexicon-tech-en.txt")]
    voice = s.OfflineTtsZipvoiceModelConfig(
        tokens=str(base / "tokens.txt"), encoder=str(base / "encoder.int8.onnx"),
        decoder=str(base / "decoder.int8.onnx"), vocoder=str(home() / "vocos_24khz.onnx"),
        lexicon=",".join(map(str, lexicons)))
    model = s.OfflineTtsModelConfig(zipvoice=voice, num_threads=4, provider="cpu")
    config = s.OfflineTtsConfig(model=model)
    if not config.validate():
        raise RuntimeError("Incomplete model")
    return s.OfflineTts(config)


def _number(match):
    n = match[0]
    digits = "零一二三四五六七八九"
    if len(n) != 2 or n[0] == '0':
        return ''.join(digits[int(c)] for c in n)
    return (digits[int(n[0])] if n[0] != '1' else '') + '十' + (
        digits[int(n[1])] if n[1] != '0' else '')


def spoken(text):
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"(\d{1,2}):(\d{2})(?!\d)", lambda m: m[1]+'点'+(
        m[2]+'分' if m[2]!='00' else '整'), text)
    text = re.sub(r"([0-9]+(?:\.[0-9]+)?)%", r"百分之\1", text)
    text = re.sub(r"(?<=[0-9])\.(?=[0-9])", "点", text)
    text = re.sub(r"[0-9]+", _number, text)
    return text.replace("Jarvis", "贾维斯").replace("Selena", "赛琳娜")


def _load_multi():
    import sherpa_onnx as s
    assets = {key: str(path) for key, path in _multi_files().items()}
    voice = s.OfflineTtsSupertonicModelConfig(**assets)
    model = s.OfflineTtsModelConfig(supertonic=voice, num_threads=3, provider="cpu")
    config = s.OfflineTtsConfig(model=model)
    if not config.validate():
        raise RuntimeError("Incomplete multilingual model")
    return s.OfflineTts(config)


def language(text, preferred):
    if re.search(r"[\uac00-\ud7af]", text):
        return "ko"
    if re.search(r"[\u3040-\u30ff]", text):
        return "ja"
    if re.search(r"[\u3400-\u9fff]", text):
        return "ja" if preferred == "ja" and not re.search("[这说您会时间简]", text) else "zh"
    return "en" if re.search("[a-zA-Z]", text) else preferred


def prepare(text, lang):
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"https?://\S+|[*#_~|]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"[^\w\s，。！？：、,.!?;:'%+\-]", "", text).strip()
    if lang == "zh":
        text = spoken(text)
        text = re.sub(r"\b(AI|CPU|GPU|API|UI|GPT|AGI|USB|PDF)\b", lambda m: ' '.join(m[0]), text)
    elif lang == "en":
        nums="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
        def clock(m):
            h, minute = int(m[1]), int(m[2])
            return ((nums[h] if h<len(nums) else m[1]) + (" thirty" if minute==30 else " "+m[2] if minute else "")
                    + (" p m" if m[3]=="PM" else " a m"))
        text = re.sub(r"(\d{1,2}):(\d{2}) (AM|PM)", clock, text)
        text = re.sub(r"\d", lambda m: " " + "zero one two three four five six seven eight nine".split()[int(m[0])] + " ", text)
    if not re.search(r"[^\W_]", text):
        raise ValueError("没有可朗读的文字。")
    return text if text[-1] in ".!?。！？" else text + ("。" if lang in ("zh", "ja") else ".")


class _IncompleteAudio(ValueError):
    pass


def _synthesize(engine, text, config, lang):
    import numpy as np
    minimum = max(.25, len(re.findall(r"[\u3400-\u9fff\uac00-\ud7af]", text)) / 7.8)
    if lang == "en":
        # A list of names separated by Chinese punctuation can be a single whitespace token.
        minimum = max(minimum, len(text.split()) / 5.2, len(re.findall("[a-zA-Z]", text)) / 14)
    for attempt in range(2):
        if attempt:
            config.num_steps += 2
            # ZipVoice can allocate fewer frames than its reference at high speeds.
            # Retrying at 1.2 * .87 still exceeds normal speed for short phrases.
            ceiling = .9 if lang in ("zh", "en") else 1.4
            config.speed = max(.67, min(ceiling, config.speed * .87))
        output = engine.generate(text, config)
        x = np.asarray(output.samples, dtype=np.float32)
        if (output.sample_rate > 0 and x.size >= minimum * output.sample_rate
                and np.isfinite(x).all() and np.sqrt(np.mean(x*x)) > .004):
            return x, output.sample_rate
    raise _IncompleteAudio("这段文字未能生成有效语音，请降低语速或换个音色重试。")


def render(name, text, rate, lang="zh"):
    global _engine, _engine_kind
    profile = catalog()
    if len(text) > 100 or name not in profile['voices'] or lang not in ("zh","en","ja","ko"):
        raise ValueError("请刷新本地音色，或缩短这段文字。")
    lang = language(text, lang)
    if lang in ("ja", "ko") and not profile["supportsMulti"]:
        raise ValueError("未安装日语或韩语模型。请选用本机音色，或改用中文、英文。")
    text = prepare(text, lang)
    if not _lock.acquire(timeout=25):
        raise ValueError("上一段语音仍在合成，请稍后再试。")
    try:
        import lameenc
        import numpy as np
        import sherpa_onnx as s
        import soundfile as sf
        kind = "multi" if lang in ("ja", "ko") else "zip"
        if _engine is None or _engine_kind != kind:
            _engine = None
            _engine = _load_multi() if kind == "multi" else _load()
            _engine_kind = kind
        g = s.GenerationConfig()
        if kind == "multi":
            g.sid = 0 if name in ("晓晓", "Selena") else 5
            g.extra = {"lang":lang}
            g.num_steps, g.speed = 8, max(.75, min(rate, 1.4))
        else:
            path = home() / "profiles" / (name + ".wav")
            ref, sr = sf.read(path, dtype="float32", frames=24000*8+1)
            script = path.with_suffix(".txt").read_text(encoding="utf-8-sig").strip()
            if sr != 24000 or ref.ndim != 1 or not 2*sr <= len(ref) <= 8*sr or not 1 <= len(script) <= 100:
                raise RuntimeError("Invalid profile")
            g.reference_audio, g.reference_sample_rate, g.reference_text = ref, sr, script
            g.extra = {"min_words_in_sentence":"18", "max_words_in_sentence":"26"}
            cross = lang == "zh" and not re.search(r"[\u3400-\u9fff]", script)
            g.num_steps, g.silence_scale = 4, 1.0
            g.speed = max(.67, min(rate * (.92 if cross else 1), .98 if cross else 1.2))

        x, sample_rate = _synthesize(_engine, text, g, lang)
        x *= min(.94 / np.max(abs(x)), .087 / np.sqrt(np.mean(x*x)), 2.0)
        encoder = lameenc.Encoder()
        encoder.set_channels(1)
        encoder.set_in_sample_rate(sample_rate)
        encoder.set_bit_rate(96)
        return bytes(encoder.encode((x * 32767).astype("<i2").tobytes()) + encoder.flush())
    except _IncompleteAudio:
        raise
    except Exception:
        raise ValueError("离线合成失败，请检查参考音频和原文，或用短句重试。") from None
    finally:
        _lock.release()
