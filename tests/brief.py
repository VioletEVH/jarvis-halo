"""Synthetic Horizon and RSS fixtures. Run with python -B tests/brief.py."""
from datetime import date, datetime, timedelta, timezone
from email.utils import format_datetime
from io import BytesIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import live


def feed(source, count, day):
    rows = []
    for index in range(count):
        stamp = format_datetime(day - timedelta(seconds=index))
        text = "".join(f"<p>段落 {i}：这里是人工智能专题的测试材料，第 {i} 段记录实验结果。</p>"
                       for i in range(10))
        rows.append(f"""<item>
            <title>AI 研究 {source} {index}</title>
            <link>https://example.org/{source}/{index}</link><pubDate>{stamp}</pubDate>
            <description><![CDATA[{text}<script>这是一条不能显示的标记，不属于正文。</script>
               <p>扫码查看这份测试材料的全文。</p>]]></description>
            </item>""")
    return BytesIO(("<rss><channel>" + "".join(rows) + "</channel></rss>").encode())


class BriefTests(unittest.TestCase):
    def test_horizon_details_and_article_boundaries(self):
        md = """## 1. [智能体专题](https://example.org/1)
评分 · 资料室 · 12 月 31 日
这是一则报道的介绍。
<details>
<summary>研究背景</summary>
背景第二段
背景第三段
背景第四段
背景第五段
背景第六段
背景第六段
</details>
## 2. [大模型](https://example.org/2)
不同报道的内容。
"""
        entries = list(live._digest(md, date(2027, 1, 1)))
        with patch.object(live, "_local", return_value=entries), patch.object(live, "urlopen") as network:
            first, second = live.fetch()
            network.assert_not_called()
        self.assertEqual(first["date"], "2026-12-31")
        self.assertIn("资料室", first["source"])
        self.assertIn("研究背景", first["body"])
        self.assertEqual(first["body"][-1], "背景第六段")
        self.assertEqual(first["body"].count("背景第六段"), 1)
        self.assertEqual(second["body"], ["不同报道的内容。"])

    def test_rss_coverage_and_text(self):
        now = datetime.now(timezone.utc)
        feeds = [(label, "https://example.org/" + label) for label in ("main", "other", "old", "bad")]

        def response(req, timeout):
            source = req.full_url.split("/")[-1]
            if source == "bad":
                raise OSError("fixture")
            if source == "old":
                return feed(source, 1, now-timedelta(days=10))
            return feed(source, 21 if source == "main" else 2, now)

        with patch.object(live, "_local", return_value=[]), patch.object(live, "FEEDS", feeds), \
                patch.object(live, "urlopen", side_effect=response):
            entries = live.fetch()
        self.assertEqual(len({item["id"] for item in entries}), 16)
        self.assertEqual({item["source"] for item in entries}, {"main", "other"})
        for item in entries:
            self.assertEqual(len(item["body"]), 10)
            self.assertIn("段落 9", item["body"][-1])
            self.assertNotIn("扫码", "".join(item["body"]))


if __name__ == "__main__":
    unittest.main()
