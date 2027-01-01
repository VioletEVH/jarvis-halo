"""Synthetic local-only samples. Run python -B tests/documents_test.py."""
import base64
import io
from pathlib import Path
import sys
import unittest
import zipfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import documents


def text(ext, payload):
    data = {"name": "测试." + ext, "data": base64.b64encode(payload).decode("ascii")}
    return documents.extract(data)["text"]


def archive(parts):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name, value in parts.items():
            z.writestr(name, value)
    return stream.getvalue()


def word(contents):
    doc = ('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
           '<w:body><w:p><w:r><w:t>' + contents + '</w:t></w:r></w:p></w:body></w:document>')
    return archive({"word/document.xml": doc})


def pdf(content):
    stream = b"BT /F1 12 Tf 30 50 Td (" + content + b") Tj ET" if content else b""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 150] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    blob = b"%PDF-1.4\n"
    offsets = []
    for index, part in enumerate(objects, 1):
        offsets.append(len(blob))
        blob += b"%d 0 obj\n%s\nendobj\n" % (index, part)
    start = len(blob)
    blob += b"xref\n0 6\n0000000000 65535 f \n"
    blob += b"".join(b"%010d 00000 n \n" % pos for pos in offsets)
    return blob + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start


class Documents(unittest.TestCase):
    def test_word_runs_tables_and_breaks(self):
        sample = word("第一行</w:t><w:br/><w:t>第二行</w:t><w:tab/><w:t>右侧</w:t></w:r></w:p>"
                      "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格</w:t></w:r></w:p></w:tc>"
                      "</w:tr></w:tbl><w:p><w:r><w:t>尾声")
        self.assertEqual(text("DOCX", sample), "第一行\n第二行\t右侧\n表格\n尾声")

    def test_text_length_boundaries(self):
        self.assertEqual(len(text("docx", word("甲" * 30000))), 30000)
        with self.assertRaisesRegex(ValueError, "30000"):
            text("docx", word("甲" * 30001))

    def test_visible_worksheet_and_mixed_cell_types(self):
        sample = archive({
            "xl/workbook.xml": '<workbook xmlns:r="rels"><sheets><sheet name="当季" r:id="r1"/>'
                               '<sheet name="隐藏表" r:id="r2" state="hidden"/></sheets></workbook>',
            "xl/_rels/workbook.xml.rels": '<Relationships>'
                '<Relationship Id="r1" Type="type/worksheet" Target="/xl/worksheets/sheet1.xml"/>'
                '<Relationship Id="r2" Type="type/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
            "xl/sharedStrings.xml": '<sst><si><r><t>营业</t></r><r><t>额</t></r></si></sst>',
            "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c>'
                '<c r="C1" t="inlineStr"><is><t>一月</t></is></c></row><row hidden="1">'
                '<c r="A2"><v>隐藏行</v></c></row><row><c r="A3" t="b"><v>1</v></c>'
                '<c r="C3"><f>7+8</f><v>15</v></c></row></sheetData></worksheet>',
            "xl/worksheets/sheet2.xml": "<worksheet><sheetData><row><c><v>隐藏值</v></c></row></sheetData></worksheet>",
        })
        self.assertEqual(text("xlsx", sample), "【当季】\nA: 营业额\tC: 一月\nA: TRUE\tC: 15")

    def test_pdf_or_install_hint(self):
        if not documents._valid_wheel():
            with self.assertRaisesRegex(ValueError, "启用 PDF.cmd"):
                text("pdf", pdf(b"Test"))
            return
        self.assertEqual(text("pdf", pdf(b"JarvisHalo test")), "JarvisHalo test")
        with self.assertRaisesRegex(ValueError, "截图"):
            text("pdf", pdf(b""))

    def test_reject_bad_paths_formats_and_oversize_data(self):
        for name in ("C:\\example.docx", "../test.pdf", "test.doc", "test.xlsx/other.pdf", "readme"):
            with self.assertRaises(ValueError):
                documents.extract({"name": name, "data": "YWJj"})
        with self.assertRaisesRegex(ValueError, "8 MiB"):
            text("pdf", b" " * (documents.MAX_FILE + 1))
        with self.assertRaisesRegex(ValueError, "不完整"):
            documents.extract({"name": "test.pdf", "data": "%%%not-base64%%%"})
        for ext in ("docx", "xlsx", "pdf"):
            with self.assertRaisesRegex(ValueError, "格式"):
                text(ext, b"invalid")

    def test_malformed_office_contents(self):
        for sample in (archive({"word/document.xml": "<!DOCTYPE test><test/>"}),
                       archive({"../out": "no", "word/document.xml": "<not-a-doc/>"}),
                       archive({"word/document.xml": "<unfinished"})):
            with self.assertRaisesRegex(ValueError, "格式"):
                text("docx", sample)
        with self.assertRaisesRegex(ValueError, "复杂"):
            text("docx", archive({"word/document.xml": " " * (12 * 1024 * 1024 + 1)}))


if __name__ == "__main__":
    unittest.main(verbosity=2)
