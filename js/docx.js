/*
 * docx.js — 纯前端生成 Word 文档（.docx）
 * 不依赖任何第三方库：手写 ZIP（存储模式）+ OOXML
 *
 * window.buildDocx(blocks, filename)
 *   blocks: [{ type: "h1"|"h2"|"h3"|"p"|"li", text: "..." }]
 */
(function () {
  "use strict";

  /* ---------- CRC32 ---------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8(str) {
    return new TextEncoder().encode(str);
  }

  /* ---------- ZIP（不压缩） ---------- */
  function zip(files) {
    var now = new Date();
    var dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    var dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    var locals = [];
    var centrals = [];
    var offset = 0;

    files.forEach(function (f) {
      var name = utf8(f.name);
      var data = f.data;
      var crc = crc32(data);
      var size = data.length;

      var lh = new Uint8Array(30 + name.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);   // UTF-8 文件名
      dv.setUint16(8, 0, true);        // 存储，不压缩
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, size, true);
      dv.setUint32(22, size, true);
      dv.setUint16(26, name.length, true);
      dv.setUint16(28, 0, true);
      lh.set(name, 30);

      locals.push(lh, data);

      var cd = new Uint8Array(46 + name.length);
      var dv2 = new DataView(cd.buffer);
      dv2.setUint32(0, 0x02014b50, true);
      dv2.setUint16(4, 20, true);
      dv2.setUint16(6, 20, true);
      dv2.setUint16(8, 0x0800, true);
      dv2.setUint16(10, 0, true);
      dv2.setUint16(12, dosTime, true);
      dv2.setUint16(14, dosDate, true);
      dv2.setUint32(16, crc, true);
      dv2.setUint32(20, size, true);
      dv2.setUint32(24, size, true);
      dv2.setUint16(28, name.length, true);
      dv2.setUint16(30, 0, true);
      dv2.setUint16(32, 0, true);
      dv2.setUint16(34, 0, true);
      dv2.setUint16(36, 0, true);
      dv2.setUint32(38, 0, true);
      dv2.setUint32(42, offset, true);
      cd.set(name, 46);
      centrals.push(cd);

      offset += lh.length + size;
    });

    var cdSize = centrals.reduce(function (a, b) { return a + b.length; }, 0);

    var eocd = new Uint8Array(22);
    var dv3 = new DataView(eocd.buffer);
    dv3.setUint32(0, 0x06054b50, true);
    dv3.setUint16(4, 0, true);
    dv3.setUint16(6, 0, true);
    dv3.setUint16(8, files.length, true);
    dv3.setUint16(10, files.length, true);
    dv3.setUint32(12, cdSize, true);
    dv3.setUint32(16, offset, true);
    dv3.setUint16(20, 0, true);

    var out = new Uint8Array(offset + cdSize + eocd.length);
    var p = 0;
    locals.forEach(function (c) { out.set(c, p); p += c.length; });
    centrals.forEach(function (c) { out.set(c, p); p += c.length; });
    out.set(eocd, p);
    return out;
  }

  /* ---------- OOXML ---------- */
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function run(text, opts) {
    opts = opts || {};
    var size = opts.size || 22;        // 半磅：22 = 11pt
    return '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="微软雅黑"/>'
      + (opts.bold ? "<w:b/>" : "")
      + '<w:color w:val="' + (opts.color || "1F2937") + '"/>'
      + '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/></w:rPr>'
      + '<w:t xml:space="preserve">' + esc(text) + "</w:t></w:r>";
  }

  function para(text, opts) {
    opts = opts || {};
    var pPr = "<w:pPr>"
      + '<w:spacing w:before="' + (opts.before || 0) + '" w:after="' + (opts.after == null ? 90 : opts.after) + '" w:line="330" w:lineRule="auto"/>'
      + (opts.indent ? '<w:ind w:left="360" w:hanging="180"/>' : "")
      + (opts.center ? '<w:jc w:val="center"/>' : "")
      + "</w:pPr>";
    return "<w:p>" + pPr + run(text, opts) + "</w:p>";
  }

  function blocksToXml(blocks) {
    return blocks.map(function (b) {
      switch (b.type) {
        case "h1": return para(b.text, { size: 40, bold: true, center: true, color: "1D4ED8", before: 0, after: 220 });
        case "h2": return para(b.text, { size: 28, bold: true, color: "1D4ED8", before: 260, after: 120 });
        case "h3": return para(b.text, { size: 24, bold: true, color: "1F2937", before: 180, after: 100 });
        case "li": return para("• " + b.text, { size: 21, indent: true, after: 60 });
        default:   return para(b.text, { size: 21, after: 90 });
      }
    }).join("");
  }

  function buildDocumentXml(blocks) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + "<w:body>"
      + blocksToXml(blocks)
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200" w:header="720" w:footer="720" w:gutter="0"/>'
      + "</w:sectPr></w:body></w:document>";
  }

  var CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + "</Types>";

  var RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + "</Relationships>";

  /* Markdown 文本 → 块 */
  function markdownToBlocks(markdown) {
    return String(markdown || "").split("\n").map(function (line) {
      var t = line.trim();
      if (!t) return null;
      if (/^### /.test(t)) return { type: "h3", text: t.slice(4) };
      if (/^## /.test(t)) return { type: "h2", text: t.slice(3) };
      if (/^# /.test(t)) return { type: "h1", text: t.slice(2) };
      if (/^[-·] /.test(t)) return { type: "li", text: t.slice(2) };
      return { type: "p", text: t };
    }).filter(Boolean);
  }

  function timestamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }

  function download(bytes, filename) {
    var blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* 对外接口：把报告 Markdown 存成 .docx */
  window.buildDocx = function (markdown, filenamePrefix) {
    var blocks = markdownToBlocks(markdown);
    if (!blocks.length) blocks = [{ type: "p", text: "报告内容为空" }];

    var bytes = zip([
      { name: "[Content_Types].xml", data: utf8(CONTENT_TYPES) },
      { name: "_rels/.rels", data: utf8(RELS) },
      { name: "word/document.xml", data: utf8(buildDocumentXml(blocks)) }
    ]);

    var name = (filenamePrefix || "职业测评报告") + "-" + timestamp() + ".docx";
    download(bytes, name);
    return name;
  };
})();
