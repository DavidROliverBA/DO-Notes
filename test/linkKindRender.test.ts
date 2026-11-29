// The kind said on a link (F44 step 2) in the reading view: a label before the link, with the
// Dataview brackets and colons gone. The sanitiser needs a DOM, so here it passes the HTML through.

import { expect, mock, test } from "bun:test";

mock.module("dompurify", () => ({ default: { sanitize: (html: string) => html } }));
const { renderMarkdown } = await import("../web/lib/render");

const html = (md: string) => renderMarkdown(md, 1, []).trim();
const KIND = (k: string) => `<span class="link-kind" title="How this note relates to the link">${k}</span> `;
const LINK = (t: string, label = t) => `<a class="internal-link unresolved" data-target="${t}" href="#">${label}</a>`;

test("in a sentence, in either bracket", () => {
  expect(html("The budget (supports:: [[Survey]]) and [depends-on:: [[Quote|the quote]], [[B]]] end.")).toBe(`<p>The budget ${KIND("supports")}${LINK("Survey")} and ${KIND("depends-on")}${LINK("Quote", "the quote")}, ${LINK("B")} end.</p>`);
});

test("on a line of its own, in a paragraph and in a list", () => {
  expect(html("supports:: [[Survey]], [[Quote]]")).toBe(`<p>${KIND("supports")}${LINK("Survey")}, ${LINK("Quote")}</p>`);
  expect(html("intro\nsupports:: [[Survey]]\nmore")).toBe(`<p>intro\n${KIND("supports")}${LINK("Survey")}\nmore</p>`);
  expect(html("- supports:: [[Survey]]")).toBe(`<ul>\n<li>${KIND("supports")}${LINK("Survey")}</li>\n</ul>`);
});

test("other inline fields, and a kind in mid-line without brackets, stay as written", () => {
  expect(html("plain (x:: 5) rating:: 4")).toBe("<p>plain (x:: 5) rating:: 4</p>");
  expect(html("a supports:: [[X]] b")).toBe(`<p>a supports:: ${LINK("X")} b</p>`);
  expect(html("`(supports:: [[X]])`")).toBe("<p><code>(supports:: [[X]])</code></p>");
});
