"""Refresh JarvisHalo reading material from existing Horizon digests or public RSS."""

from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
import os
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET


FEEDS = (
    ("爱范儿", "https://www.ifanr.com/feed"),
    ("IT之家", "https://www.ithome.com/rss/"),
    ("Solidot", "https://www.solidot.org/index.rss"),
    ("极客公园", "https://www.geekpark.net/rss"),
    ("智东西", "https://zhidx.com/rss"),
    ("雷峰网", "https://www.leiphone.com/feed"),
)
TOPICS = (
    ("智能助手", r"智能体|智能助手|语音助手|个人助理|AI 助手|agent|copilot|openclaw|hermes|codex|claude code|MCP\b"),
    ("大模型", r"大模型|语言模型|多模态|生成式|文生|模型推理|deepseek|claude|anthropic|openai|gpt|gemini|grok|llama|qwen|kimi|豆包|通义千问"),
    ("具身智能", r"人形机器人|具身智能|机器狗|机械臂"),
    ("人工智能", r"人工智能|机器学习|深度学习|神经网络|(?<![a-z])AI(?![a-z])"),
)
MAX_BYTES = 2_000_000
LIMIT = 16
DATE = re.compile(r"\d{4}-\d\d-\d\d")
HEADING = re.compile(r"^#{2,4}[ \t]+(?:\d+[.、][ \t]*)?\[(.+?)\]\((https?://[^\s]+?)\)(?:[ \t].*)?\r?$", re.M)


def _url(value):
    value = unescape(value.strip())
    if not value or re.search(r'[\s\\<>"\x00-\x1f]', value):
        return ""
    try:
        parts = urlsplit(value)
        if parts.scheme not in ("https", "http") or not parts.hostname or parts.username:
            return ""
    except ValueError:
        return ""
    return value.split("?utm_", 1)[0]


def _text(raw):
    return " ".join(unescape(raw).split())


def _article(title, url, source, day, category, body):
    lead = re.split(r"(?<=[。！？])", body[0], maxsplit=1)[0]
    if len(lead) > 82:
        cut = max(lead.rfind(c, 28, 82) for c in "，；：")
        lead = lead[:cut] if cut > 0 else re.sub(r"[a-zA-Z]+$", "", lead[:80])
        lead = lead.rstrip() + "…"
    return dict(id="brief-" + sha256(url.encode()).hexdigest()[:16], title=title,
                summary=lead, body=body, source=source, url=url,
                date=day.isoformat(), category=category)


def _archives():
    custom = os.getenv("HORIZON_PATH", "").strip()
    roots = [Path(custom).expanduser()] if custom else [
        Path("E:/horiizons"), Path("E:/Horizon"), Path("E:/Horizons"),
        Path("E:/knowledge/Horizon"), Path.home() / "Horizon",
        Path.home() / "Documents" / "Horizon", Path.home() / ".horizon",
    ]
    for root in roots:
        if root.name.lower() == "summaries":
            yield root
        else:
            yield root / "data" / "summaries"
            yield root / "summaries"
            yield root / "Horizon" / "data" / "summaries"


def _markdown(line):
    line = re.sub(r"\[([^\]]+)\]\(https?://[^)]+\)", r"\1", line)
    line = re.sub(r"(?<!\\)\*\*|<[^>]+>", "", line)
    return _text(re.sub(r"\\([^\w\s])", r"\1", line))


def _passages(lines, budget):
    """Keep paragraphs in source order, deduplicated and bounded per article."""
    selected, seen = [], set()
    for line in lines:
        if not line or line in seen:
            continue
        if len(line) > budget:
            if selected and budget < 96:
                break
            stop = max(line.rfind(mark, 0, budget-1) for mark in "。！？")
            selected.append(line[:stop+1] if stop >= 50 else line[:budget-1].rstrip() + "…")
            break
        selected.append(line)
        seen.add(line)
        budget -= len(line)
    return selected


def _digest(markdown, day):
    # Current Horizon profile headings contain no links; article headings do.
    sections = list(HEADING.finditer(markdown))
    for i, heading in enumerate(sections):
        title, url = _markdown(heading[1]), _url(heading[2])
        if not title or not url:
            continue
        end = sections[i + 1].start() if i + 1 < len(sections) else len(markdown)
        # Background, methods and discussion may live in <details> sections.
        content = markdown[heading.end():end]
        body, published, source = [], day, "Horizon"
        for line in content.splitlines():
            line = line.strip()
            if not line or line.startswith(("#", "---", "<!--", "![")):
                continue
            if not body and " · " in line:
                bits = _markdown(line).split(" · ")
                if len(bits) >= 2 and len(bits[0]) < 20:
                    if bits[1] != "unknown" and len(bits[1]) < 48:
                        source += " · " + bits[1]
                    when = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", line)
                    if when:
                        try:
                            month, number = int(when[1]), int(when[2])
                            published = date(day.year - (month > day.month), month, number)
                        except ValueError:
                            pass
                    continue
            clean = _markdown(re.sub(r"^(?:>\s*|[-*]\s+)", "", line))
            if clean and not re.match(r"^(?:回到顶部|返回目录|Generated by Horizon)", clean, re.I):
                body.append(clean)
        if body:
            topic = next((name for name, pattern in TOPICS if re.search(pattern, title, re.I)), "每日速递")
            yield _article(title, url, source, published, topic, _passages(body, 9600))


def _local():
    files = []
    for folder in _archives():
        try:
            for path in folder.glob("horizon-*.md"):
                stamp = DATE.search(path.name)
                if stamp and stamp[0] < (date.today() - timedelta(days=2)).isoformat():
                    continue
                stat = path.stat()
                modified = datetime.fromtimestamp(stat.st_mtime)
                if stat.st_size <= MAX_BYTES and datetime.now() - modified <= timedelta(hours=48):
                    files.append((stamp[0] if stamp else modified.date().isoformat(),
                                  "zh" in path.stem.lower(), modified, path))
        except OSError:
            continue
    for stamp, _, _, path in sorted(files, reverse=True):
        try:
            raw = path.read_text(encoding="utf-8-sig")
            header = DATE.search(raw[:120])
            day = date.fromisoformat(header[0] if header else stamp)
            if 0 <= (date.today() - day).days <= 2:
                articles = list(_digest(raw, day))
                if articles:
                    return sorted(articles, key=lambda a: a["date"], reverse=True)
        except (OSError, ValueError):
            continue
    return []


class _Paragraphs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = False

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "iframe", "svg"):
            self.skip = True
        if tag in ("p", "li", "br", "div", "h2", "h3", "blockquote"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "iframe", "svg"):
            self.skip = False
        if tag in ("p", "li", "div", "h2", "h3", "blockquote"):
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def _excerpt(raw, topic):
    parser = _Paragraphs()
    parser.feed(raw)
    parser.close()
    candidates = []
    for line in "".join(parser.parts).splitlines():
        line = _text(line)
        line = re.sub(r"^IT之家\s*\d+\s*月\s*\d+\s*日消息[，：]\s*", "", line)
        if len(line) < 10 or re.search(r"欢迎关注|微信公众号|原文链接|^图源|^▲|点击查看|扫码|广告声明|https?://|版权声明|未经授权|原创文章|转载请|封面图|作者[：:]|编辑[：:]", line):
            continue
        candidates.append(line)
    # Preserve the introduction of short reports. Skip an unrelated lead-in
    # only on long-form feeds where the topic is introduced further down.
    start = 0
    if len(candidates) > 8:
        start = next((i for i, line in enumerate(candidates[:12]) if re.search(topic, line, re.I)), 0)
    return _passages(candidates[start:], 2200)


def _rss(source, feed):
    req = Request(feed, headers={"User-Agent": "JarvisHalo/1.0 RSS Reader"})
    with urlopen(req, timeout=3) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES or b"<!DOCTYPE" in raw.upper():
        return []
    result = []
    for item in ET.fromstring(raw).findall("channel/item"):
        title, url = _text(item.findtext("title", "")), _url(item.findtext("link", ""))
        if not url or not title or re.search(r"限时|优惠券|到手价|开售|早报|早知道|荐读|双十一|AI 时代", title):
            continue
        rank = next((i for i, (_, p) in enumerate(TOPICS) if re.search(p, title, re.I)), None)
        if rank is None:
            continue
        try:
            published = parsedate_to_datetime(item.findtext("pubDate", "")).astimezone()
        except (TypeError, ValueError, OverflowError):
            continue
        if not 0 <= (date.today() - published.date()).days <= 7:
            continue
        content = item.findtext("{*}encoded") or item.findtext("description", "")
        body = _excerpt(content, TOPICS[rank][1])
        if sum(map(len, body)) >= 65:
            article = _article(title, url, source, published.date(), TOPICS[rank][0], body)
            result.append((published.date(), -rank, published.timestamp(), article))
    return result


def fetch():
    """Return dated articles or [] so the caller can retain its last good digest."""
    articles = _local()
    from_horizon = bool(articles)
    if not from_horizon:
        pool = ThreadPoolExecutor(max_workers=len(FEEDS))
        tasks = [pool.submit(_rss, *feed) for feed in FEEDS]
        done, _ = wait(tasks, timeout=4)
        pool.shutdown(wait=False, cancel_futures=True)
        ranked = [entry for task in tasks if task in done and not task.exception()
                  for entry in task.result()]
        articles = [entry[-1] for entry in sorted(ranked, key=lambda row: row[:3], reverse=True)]
    # A high-volume feed can publish the entire page's worth in one day.
    # Reserve room for other recent sources, then fill spare places in rank order.
    unique, counts, chosen = {}, {}, set()
    recent = (date.today() - timedelta(days=2)).isoformat()
    for article in articles:
        uid, source = article["id"], article["source"]
        if uid in unique:
            continue
        unique[uid] = article
        if not from_horizon and article["date"] >= recent and counts.get(source, 0) < 4 and len(chosen) < LIMIT:
            counts[source] = counts.get(source, 0) + 1
            chosen.add(uid)
    for uid in unique:
        if len(chosen) >= LIMIT:
            break
        chosen.add(uid)
    return [entry for uid, entry in unique.items() if uid in chosen]
