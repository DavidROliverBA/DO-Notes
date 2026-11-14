// Matching an imported note's links to uploaded pictures by file name (src/importLinks.ts), and
// resolving a file link as the app does (resolveFile in src/markdown.ts). Needs nothing.

import { describe, expect, test } from "bun:test";
import { fileNameOf, indexFiles, relinkByName } from "../src/importLinks";
import { resolveFile } from "../src/markdown";

describe("resolveFile", () => {
  const files = ["Imported/diagrams/a.png", "attachments/a.png", "b.png"];
  test("relative to the note, the exact path, then the shortest path ending with it", () => {
    expect(resolveFile(files, "Imported/Article.md", "diagrams/a.png")).toBe("Imported/diagrams/a.png");
    expect(resolveFile(files, "Article.md", "./b.png")).toBe("b.png");
    expect(resolveFile(files, "Article.md", "a.png")).toBe("attachments/a.png");
    expect(resolveFile(files, "Article.md", "c.png")).toBeUndefined();
  });
});

describe("fileNameOf", () => {
  test("the decoded, lower-case last part, without #heading or ?query", () => {
    expect(fileNameOf("diagrams/01%20Topology.PNG#x")).toBe("01 topology.png");
    expect(fileNameOf("./a.png?v=2")).toBe("a.png");
    expect(fileNameOf("a\\b\\c.gif")).toBe("c.gif");
  });
});

describe("relinkByName", () => {
  const note = "Articles/Network.md";

  test("a link whose file isn't there points at the one uploaded file with that name", () => {
    const md = "# Network\n\n![Topology](diagrams/01-topology.png)\n\n![[diagrams/02 flow.png|300]]\n";
    const r = relinkByName(md, note, indexFiles(["01-topology.png", "02 flow.png"], ["01-topology.png", "02 flow.png"]));
    expect(r.matched).toBe(2);
    expect(r.ambiguous).toEqual([]);
    expect(r.content).toBe("# Network\n\n![Topology](01-topology.png)\n\n![[02 flow.png|300]]\n");
  });

  test("encoded and ./ links match too, and the new address is encoded so it stays one link", () => {
    const md = "![](./img/My%20Diagram%20%28v2%29.png) and ![](<nope>)";
    const stored = "Imported/attachments/My Diagram (v2).png";
    const r = relinkByName(md, note, indexFiles([stored], [stored]));
    expect(r.matched).toBe(1);
    expect(r.content).toBe("![](Imported/attachments/My%20Diagram%20%28v2%29.png) and ![](<nope>)");
  });

  test("links that already resolve are left exactly as they are", () => {
    const md = "![[01-topology.png]] ![](diagrams/01-topology.png) ![](../Articles/diagrams/01-topology.png)";
    const files = ["Articles/diagrams/01-topology.png", "elsewhere/01-topology.png"];
    const r = relinkByName(md, note, indexFiles(files, ["elsewhere/01-topology.png"]));
    expect(r.matched).toBe(0);
    expect(r.content).toBe(md);
  });

  test("several uploaded files with the name: left alone and reported", () => {
    const md = "![](diagrams/a.png)\n![[gone/a.png]]";
    const r = relinkByName(md, note, indexFiles(["x/a.png", "y/a.png"], ["x/a.png", "y/a.png"]));
    expect(r.matched).toBe(0);
    expect(r.ambiguous).toEqual(["gone/a.png", "diagrams/a.png"]);
    expect(r.content).toBe(md);
  });

  test("leaves notes, web addresses, missing files and code alone", () => {
    const md = "[[Other note]] ![](https://example.com/a.png) ![](b.png)\n\n```\n![](diagrams/a.png)\n```\n`![[x/a.png]]`";
    const r = relinkByName(md, note, indexFiles(["a.png"], ["a.png"]));
    expect(r.matched).toBe(0);
    expect(r.content).toBe(md);
  });

  test("a plain link to a file and a #fragment are kept", () => {
    const r = relinkByName("[the spec](docs/spec.pdf#page=2) ![[pics/a.png#x|alt]]", note, indexFiles(["files/spec.pdf", "a/a.png"], ["files/spec.pdf", "a/a.png"]));
    expect(r.matched).toBe(2);
    expect(r.content).toBe("[the spec](files/spec.pdf#page=2) ![[a/a.png#x|alt]]");
  });
});
