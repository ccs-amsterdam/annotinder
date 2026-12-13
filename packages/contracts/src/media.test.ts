import { describe, expect, it } from "vitest";
import { mediaKindOfUrl, mediaUrl } from "./media.js";

describe("mediaUrl", () => {
  it("accepts https URLs, trimmed", () => {
    expect(mediaUrl(" https://example.org/clip.mp3\n", "audio")).toBe("https://example.org/clip.mp3");
    expect(mediaUrl("HTTPS://example.org/film.mp4", "video")).toBe("HTTPS://example.org/film.mp4");
  });

  it("accepts data URLs of its own kind of media only", () => {
    expect(mediaUrl("data:audio/mpeg;base64,AAAA", "audio")).toBe("data:audio/mpeg;base64,AAAA");
    expect(mediaUrl("DATA:Video/mp4;base64,AAAA", "video")).toBe("DATA:Video/mp4;base64,AAAA");
    expect(mediaUrl("data:image/png;base64,AAAA", "image")).toBe("data:image/png;base64,AAAA");
    expect(mediaUrl("data:video/mp4;base64,AAAA", "audio")).toBeNull();
    expect(mediaUrl("data:text/html,<script>x</script>", "video")).toBeNull();
  });

  it("refuses other schemes, relative links and empty values", () => {
    for (const url of [
      "http://example.org/a.mp3",
      "javascript:alert(1)",
      "blob:https://x/1",
      "/a.mp3",
      "a.mp3",
      "",
      "  ",
      "https://",
      "https://example.org/a b.mp3",
      "https://user@example.org/a.mp3",
    ])
      expect(mediaUrl(url, "audio")).toBeNull();
  });
});

describe("mediaKindOfUrl", () => {
  it("tells the kind from the file's extension, ignoring a query and case", () => {
    expect(mediaKindOfUrl("https://example.org/a/photo.JPG")).toBe("image");
    expect(mediaKindOfUrl("https://example.org/clip.mp3?token=1#t=10")).toBe("audio");
    expect(mediaKindOfUrl("https://example.org/film.webm")).toBe("video");
    expect(mediaKindOfUrl("data:audio/ogg;base64,AAAA")).toBe("audio");
  });

  it("is null for other links, pages and files", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=x",
      "https://example.org/a.pdf",
      "http://example.org/a.mp3",
      "photo.jpg",
      "data:text/plain,x",
      "https://example.mp3",
    ])
      expect(mediaKindOfUrl(url)).toBeNull();
  });

  it("is quick on long links full of # or .", () => {
    const start = Date.now();
    expect(mediaKindOfUrl(`https://example.org/${"#".repeat(100_000)}`)).toBeNull();
    expect(mediaKindOfUrl(`https://example.org/a${".a".repeat(100_000)}/`)).toBeNull();
    expect(mediaKindOfUrl(`https://example.org/${"?".repeat(100_000)}.mp3`)).toBeNull();
    expect(Date.now() - start).toBeLessThan(500);
  });
});
