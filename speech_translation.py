"""Local speech-only translation. No network, transcripts or conversation state."""
import os
import re
from pathlib import Path
import threading

_lock = threading.Lock()
_model = _tokenizer = None
_languages = ('zh','en','ja','ko')


_clock = re.compile(
    r"(?P<day>昨天|今天|明天)?(?P<period>凌晨|早上|上午|中午|下午|晚上|傍晚)?"
    r"(?P<h>[零一二两三四五六七八九十\d]{1,3})(?:[点時时](?P<m>半|[零一二三四五六七八九十\d]{1,3}分)?|[:：](?P<mm>\d\d))"
)


def _integer(value):
    if value.isdecimal():
        return int(value)
    left, sep, right = value.replace('两','二').partition("十")
    digits = "零一二三四五六七八九"
    if sep:
        return (digits.index(left) if left else 1)*10+(digits.index(right) if right else 0)
    return int("".join(str(digits.index(ch)) for ch in left))


def _time(match, target):
    try:
        hour = _integer(match['h'])
        raw = match['mm'] or match['m'] or '0'
        minute = 30 if raw == "半" else _integer(raw.rstrip('分'))
    except ValueError:
        return None
    if hour >= 24 or minute >= 60:
        return None
    period = match['period']
    if period in ('下午','晚上','傍晚') and hour<12:
        hour+=12
    if period=='凌晨' and hour==12:
        hour=0
    if not period and not match['mm'] and not match['day']:
        return None
    ix = ('en','ja','ko').index(target) if target!='clock' else 0
    when = {'今天':['Today','今日','오늘'],'明天':['Tomorrow','明日','내일'],
            '昨天':['Yesterday','昨日','어제']}.get(match['day'],['','',''])[ix]
    if target=='clock':
        return f"{hour:02}:{minute:02}"
    if target=='en':
        return f"{when} at {hour%12 or 12}:{minute:02} {'PM' if hour>=12 else 'AM'}".strip()
    return f"{when} {hour}時{minute if minute else ''}{'分' if minute else ''}" if target=='ja' else (
        f"{when} {hour}시 {minute if minute else ''}{'분' if minute else ''}")


def _pieces(row, target):
    text = row["text"]
    if target=='en' and row['lang']=='zh':
        def protect(m):
            value = _time(m, 'clock')
            return ((m['day'] or '') + value) if value else m[0]
        yield _clock.sub(protect,text), False
        return
    start = 0
    if row["lang"] == 'zh' and target!='zh':
        for match in _clock.finditer(text):
            value = _time(match, target)
            if value:
                yield text[start:match.start()], False
                yield value, True
                start = match.end()
    yield text[start:], False


def translate(data):
    global _model, _tokenizer
    lines, target = data.get("lines"), data.get("target")
    if (not os.environ.get("JARVIS_ZIPVOICE_DIR") or target not in _languages
            or not isinstance(lines, list) or not 1 <= len(lines) <= 6
            or any(not isinstance(row, dict) or row.get("lang") not in _languages
                   or not isinstance(row.get("text"), str)
                   or not 0 < len(row["text"]) <= 220 for row in lines)):
        raise ValueError("无法翻译这段文字。")
    try:
        with _lock:
            if _model is None:
                import ctranslate2
                import sentencepiece
                base = Path(os.environ["JARVIS_ZIPVOICE_DIR"]) / "m2m100"
                # SentencePiece's native Windows path handling can fail on Unicode
                # profile names. Let Python open the small tokenizer file instead.
                _tokenizer = sentencepiece.SentencePieceProcessor(
                    model_proto=(base / "sentencepiece.bpe.model").read_bytes())
                _model = ctranslate2.Translator(str(base), device="cpu", compute_type="int8",
                                                intra_threads=3)
            inputs, plans = [], []
            for row in lines:
                parts = []
                for part, literal in _pieces(row, target):
                    if literal or row['lang']==target or not any(c.isalnum() for c in part):
                        parts.append(part)
                    else:
                        parts.append(len(inputs))
                        inputs.append([f"__{row['lang']}__"] + _tokenizer.encode_as_pieces(part) + ["</s>"])
                plans.append(parts)
            outputs = _model.translate_batch(inputs, target_prefix=[[f"__{target}__"] for _ in inputs],
                                              beam_size=3, repetition_penalty=1.1,
                                              max_decoding_length=270, no_repeat_ngram_size=5) if inputs else []
            words = [_tokenizer.decode(o.hypotheses[0][1:]).strip() for o in outputs]
            result = []
            for row, pieces in zip(lines,plans):
                sentence = " ".join(words[i] if isinstance(i, int) else i for i in pieces).strip()
                if row['lang']=='zh' and target=='en':
                    for m in _clock.finditer(row['text']):
                        protected = _time(m, 'clock')
                        if protected:
                            h, minute = map(int, protected.split(':'))
                            token = re.compile(r"(?<!\d)0?"+str(h)+f":{minute:02}"+r"(?!\d)")
                            if not token.search(sentence):
                                raise ValueError("time not preserved")
                            sentence = token.sub(f"{h%12 or 12}:{minute:02} "+("PM" if h>=12 else "AM"),sentence,1)
                result.append(re.sub(r" +[，、,]", ",", sentence))
            if not all(result):
                raise RuntimeError()
            return {"lines": result}
    except Exception:
        raise ValueError("本机翻译暂时不可用。") from None
