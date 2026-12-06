import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReferenceScope } from "@annotinder/contracts";
import { renderTemplate } from "../codebook/renderTemplate";
import { TemplateMarkdown } from "./TemplateMarkdown";

const scope: ReferenceScope = { $unit: { headline: "News" }, $var: {} };

describe("TemplateMarkdown blocks", () => {
  it("renders a style block as a styled element around its markdown, nested blocks nested", async () => {
    const rendered = await renderTemplate(
      ":::: style color: red\n# $unit.headline\n\n::: style font-size: 120%\nsome **text**\n:::\n::::\nafter",
      scope,
    );
    const html = renderToStaticMarkup(<TemplateMarkdown rendered={rendered} />);
    expect(html).toBe(
      '<div class="flex flex-col gap-4" style="color:red"><h1><span class="whitespace-pre-wrap" data-field="unit.headline">News</span></h1><div class="flex flex-col gap-4" style="font-size:120%"><p>some <strong>text</strong></p></div></div>\n<p>after</p>',
    );
  });

  it("marks the elements of unit fields with data-field, every time a field is used", async () => {
    const rendered = await renderTemplate("# $unit.headline\n\n$unit.headline\n\n{{ $unit.headline }}", scope);
    const html = renderToStaticMarkup(<TemplateMarkdown rendered={rendered} />);
    expect(html.match(/data-field="unit.headline"/g)).toHaveLength(3);
  });

  it("opens links in a new tab, without a way back to the study's page: in the text and in markdown values", async () => {
    const s: ReferenceScope = { $unit: { body: "see [the source](https://example.org/a)" }, $var: {} };
    const rendered = await renderTemplate("[Codebook](https://example.org/codebook)\n\n$unit.body::markdown", s);
    const html = renderToStaticMarkup(<TemplateMarkdown rendered={rendered} />);
    expect(html).toContain(
      '<a href="https://example.org/codebook" target="_blank" rel="noopener noreferrer">Codebook</a>',
    );
    expect(html).toContain('<a href="https://example.org/a" target="_blank" rel="noopener noreferrer">the source</a>');
  });

  it("renders the blocks of a snippet", async () => {
    const snippets = { banner: "::: style color: blue; font-size: 90%\n> **Experiment group.** A banner.\n:::" };
    const html = renderToStaticMarkup(
      <TemplateMarkdown rendered={await renderTemplate("[[banner]]", scope, undefined, "t", { snippets })} />,
    );
    expect(html).toContain('<div class="flex flex-col gap-4" style="color:blue;font-size:90%"><blockquote>');
    expect(html).toContain("<strong>Experiment group.</strong>");
    expect(html).not.toContain(":::");
  });

  it("shows typed blocks as one value of their kind, values put in as they are, marked with their name", async () => {
    const s: ReferenceScope = { $unit: { headline: "News", text: "about climate" }, $var: {} };
    const template = [
      "::: markdown intro",
      "**$unit.headline**: {{ $unit.text.replace('climate', '*climate*') }}",
      ":::",
      "{{ $unit.text.toUpperCase() }}::markdown",
      "::: text summary",
      "{{ $unit.text.slice(0, 5) }}",
      ":::",
    ].join("\n");
    const rendered = await renderTemplate(template, s, undefined, "t", { selectable: ["summary"] }); // not a unit field: never selectable
    const html = renderToStaticMarkup(<TemplateMarkdown rendered={rendered} />);
    expect(html).toContain('<div data-field="intro"><p><strong>News</strong>: about <em>climate</em></p></div>');
    expect(html).toContain("ABOUT CLIMATE");
    expect(rendered.values.at(-1)).toEqual({ suffix: "text", text: "about", block: true, field: "summary" });
  });

  it("plays ::audio and ::video values and blocks with controls, no autoplay, and no swipe from their controls", async () => {
    const s: ReferenceScope = {
      $unit: { clip: "https://example.org/clip.mp3", film: "https://example.org/film.mp4" },
      $var: {},
    };
    const rendered = await renderTemplate("$unit.clip::audio\n\n::: video film\n$unit.film\n:::", s);
    const html = renderToStaticMarkup(<TemplateMarkdown rendered={rendered} />);
    expect(html).toContain(
      '<div data-no-swipe="" data-field="unit.clip"><audio controls="" preload="metadata" src="https://example.org/clip.mp3" class="w-full"></audio></div>',
    );
    expect(html).toContain(
      '<div data-no-swipe="" data-field="film"><video controls="" playsInline="" preload="metadata" src="https://example.org/film.mp4"',
    );
    expect(html).not.toContain("autoplay");
  });

  it("says when it can't play a clip's link, and shows nothing for an empty one", async () => {
    const s: ReferenceScope = { $unit: { a: "javascript:alert(1)", b: "http://example.org/b.mp4", c: "" }, $var: {} };
    const html = renderToStaticMarkup(
      <TemplateMarkdown rendered={await renderTemplate("$unit.a::audio\n\n$unit.b::video\n\n$unit.c::audio", s)} />,
    );
    expect(html).not.toMatch(/<audio|<video|javascript:|http:/);
    expect(html.match(/its link must start with https:\/\//g)).toHaveLength(2);
  });
});
