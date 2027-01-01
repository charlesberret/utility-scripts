"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const r = require("../ios/lib/readability.js");

const PAGE = `<!doctype html><html><head>
<title>Deep Work | Study Hacks</title>
<meta property="og:site_name" content="Study Hacks">
<meta name="author" content="Cal Newport">
<meta name="description" content="On focus.">
<meta property="article:published_time" content="2016-01-05">
<link rel="canonical" href="https://calnewport.com/deep-work/">
</head><body>
<nav><a href="/">Home</a><a href="/about">About</a></nav>
<article>
<h1>Deep Work</h1>
<p>Professional activity performed in a state of <strong>distraction-free</strong> concentration.</p>
<p>See the <a href="/book">book</a> for more. &amp; also &#8212; this.</p>
<h2>Rules</h2>
<ul><li>Work deeply</li><li>Embrace boredom</li></ul>
<pre><code>x = 1
y = 2</code></pre>
<blockquote>Clarity about what matters.</blockquote>
</article>
<footer><p>Copyright junk that should not appear</p></footer>
<script>var tracking = 1;</script>
</body></html>`;

test("decodeEntities handles named, decimal and hex references", () => {
  assert.equal(r.decodeEntities("a &amp; b &#8212; c &#x2014; d"), "a & b \u2014 c \u2014 d");
});

test("decodeEntities gives the named and numeric form of a character the same result", () => {
  assert.equal(r.decodeEntities("&mdash;"), r.decodeEntities("&#8212;"));
  assert.equal(r.decodeEntities("&ldquo;"), r.decodeEntities("&#8220;"));
});

test("decodeEntities folds invisible whitespace entities to a plain space", () => {
  assert.equal(r.decodeEntities("a&nbsp;b"), "a b");
  assert.equal(r.decodeEntities("soft&shy;hyphen"), "softhyphen");
});

test("decodeEntities ignores an out-of-range code point rather than throwing", () => {
  assert.doesNotThrow(() => r.decodeEntities("&#1114112;"));
  assert.equal(r.decodeEntities("&#1114112;"), "");
});

test("decodeEntities leaves unknown references alone", () => {
  assert.equal(r.decodeEntities("&notareal;"), "&notareal;");
});

test("removeDropped deletes scripts and styles with their contents", () => {
  const out = r.removeDropped("<p>keep</p><script>var x=1;</script><style>p{}</style>");
  assert.ok(out.includes("keep"));
  assert.ok(!out.includes("var x"));
  assert.ok(!out.includes("p{}"));
});

test("removeDropped deletes HTML comments", () => {
  assert.ok(!r.removeDropped("<p>a</p><!-- hidden -->").includes("hidden"));
});

test("extractTitle prefers og:title, then h1, then a trimmed <title>", () => {
  assert.equal(r.extractTitle('<meta property="og:title" content="From OG"><h1>From H1</h1>'), "From OG");
  assert.equal(r.extractTitle("<h1>From H1</h1><title>From Title</title>"), "From H1");
  assert.equal(r.extractTitle("<title>Real Title | Site Name</title>"), "Real Title");
});

test("extractTitle returns an empty string when there is no title", () => {
  assert.equal(r.extractTitle("<p>nothing</p>"), "");
});

test("metadata extractors read the standard tags", () => {
  assert.equal(r.extractByline(PAGE), "Cal Newport");
  assert.equal(r.extractSiteName(PAGE), "Study Hacks");
  assert.equal(r.extractDescription(PAGE), "On focus.");
  assert.equal(r.extractPublished(PAGE), "2016-01-05");
  assert.equal(r.extractCanonical(PAGE), "https://calnewport.com/deep-work/");
});

test("absolutize resolves root-relative, relative and absolute hrefs", () => {
  const base = "https://x.test/a/b/page.html";
  assert.equal(r.absolutize("/root", base), "https://x.test/root");
  assert.equal(r.absolutize("sib.html", base), "https://x.test/a/b/sib.html");
  assert.equal(r.absolutize("https://other.test/z", base), "https://other.test/z");
  assert.equal(r.absolutize("#frag", base), "#frag");
});

test("toMarkdown converts headings, emphasis, lists and quotes", () => {
  const md = r.toMarkdown("<h2>T</h2><p>a <strong>b</strong> <em>c</em></p><ul><li>one</li></ul><blockquote>q</blockquote>");
  assert.match(md, /^## T$/m);
  assert.match(md, /\*\*b\*\*/);
  assert.match(md, /\*c\*/);
  assert.match(md, /^- one$/m);
  assert.match(md, /^> q$/m);
});

test("toMarkdown preserves whitespace inside a pre block", () => {
  const md = r.toMarkdown("<pre><code>a\n  b\n</code></pre>");
  assert.match(md, /```\na\n {2}b\n```/);
});

test("toMarkdown absolutizes links and can suppress them", () => {
  const html = '<p>see <a href="/x">here</a></p>';
  assert.match(r.toMarkdown(html, { baseUrl: "https://x.test/" }), /\[here\]\(https:\/\/x\.test\/x\)/);
  assert.equal(r.toMarkdown(html, { links: false }), "see here");
});

test("toMarkdown drops anchors with no text and javascript hrefs", () => {
  assert.equal(r.toMarkdown('<p><a href="/x"></a>text</p>').trim(), "text");
  assert.equal(r.toMarkdown('<p><a href="javascript:void(0)">click</a></p>').trim(), "click");
});

test("toMarkdown omits images by default and includes them on request", () => {
  const html = '<p><img src="/i.png" alt="pic"></p>';
  assert.ok(!r.toMarkdown(html).includes("!["));
  assert.match(r.toMarkdown(html, { images: true, baseUrl: "https://x.test/" }), /!\[pic\]\(https:\/\/x\.test\/i\.png\)/);
});

test("toMarkdown never leaves a raw tag behind", () => {
  assert.ok(!/<[a-z]/i.test(r.toMarkdown(PAGE)));
});

test("toMarkdown collapses runs of blank lines", () => {
  assert.ok(!/\n{3,}/.test(r.toMarkdown("<p>a</p><div></div><div></div><p>b</p>")));
});

test("extractArticle prefers the <article> element over page furniture", () => {
  const out = r.extractArticle(PAGE);
  assert.ok(out.includes("Professional activity"));
  assert.ok(!out.includes("Copyright junk"));
});

test("extractArticle falls back to scoring divs when there is no semantic wrapper", () => {
  const body = "<p>" + "Real sentence of prose. ".repeat(40) + "</p><p>Second paragraph here.</p>";
  const html = `<body><div class="nav-menu"><p>nav junk</p></div><div class="post-content">${body}</div></body>`;
  const out = r.extractArticle(html);
  assert.ok(out.includes("Real sentence of prose"));
  assert.ok(!out.includes("nav junk"));
});

test("parse returns metadata, markdown and a reading estimate", () => {
  const out = r.parse(PAGE, { url: "https://calnewport.com/deep-work/" });
  assert.equal(out.title, "Deep Work");
  assert.equal(out.byline, "Cal Newport");
  assert.equal(out.canonical, "https://calnewport.com/deep-work/");
  assert.ok(out.wordCount > 10);
  assert.ok(out.minutes >= 1);
  assert.ok(!out.markdown.includes("Copyright junk"));
  assert.ok(!out.markdown.includes("tracking"));
  assert.match(out.markdown, /\[book\]\(https:\/\/calnewport\.com\/book\)/);
});

test("parse survives empty and malformed input", () => {
  assert.equal(r.parse("").markdown, "");
  assert.equal(r.parse(null).wordCount, 0);
  assert.doesNotThrow(() => r.parse("<div><p>unclosed"));
});

test("escapeMd neutralises Markdown control characters in prose", () => {
  assert.equal(r.escapeMd("a *b* _c_"), "a \\*b\\* \\_c\\_");
  assert.equal(r.escapeMd("# not a heading"), "\\# not a heading");
});

test("extractArticle handles a close tag written with a trailing space", () => {
  const body = "<p>" + "Real prose sentence here. ".repeat(30) + "</p><p>Another paragraph.</p>";
  const html = `<body><div class="post-content">${body}</div ></body>`;
  const out = r.extractArticle(html);
  assert.ok(out.includes("Real prose sentence here"));
  assert.ok(!/<\/div/.test(out), "the closing tag must not leak into the slice");
});

test("extractArticle keeps nested same-name elements intact", () => {
  const inner = "<div class=\"quote\"><p>Nested paragraph.</p></div>";
  const body = "<p>" + "Outer prose sentence. ".repeat(30) + "</p>" + inner;
  const html = `<body><div class="post-content">${body}</div><div class="nav">junk</div></body>`;
  const out = r.extractArticle(html);
  assert.ok(out.includes("Nested paragraph."), "nesting must not end the slice early");
  assert.ok(!out.includes("junk"));
});

test("extractArticle returns null-safe output for an unclosed container", () => {
  assert.doesNotThrow(() => r.extractArticle('<body><div class="post-content"><p>unclosed</p></body>'));
});
