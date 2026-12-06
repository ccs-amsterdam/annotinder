import { describe, expect, it } from "vitest";
import { mediaUrl } from "./mediaUrl";

describe("mediaUrl", () => {
  it("accepts https URLs, trimmed", () => {
    expect(mediaUrl(" https://example.org/clip.mp3\n", "audio")).toBe("https://example.org/clip.mp3");
    expect(mediaUrl("HTTPS://example.org/film.mp4", "video")).toBe("HTTPS://example.org/film.mp4");
  });

  it("accepts data URLs of its own kind of media only", () => {
    expect(mediaUrl("data:audio/mpeg;base64,AAAA", "audio")).toBe("data:audio/mpeg;base64,AAAA");
    expect(mediaUrl("DATA:Video/mp4;base64,AAAA", "video")).toBe("DATA:Video/mp4;base64,AAAA");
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
    ])
      expect(mediaUrl(url, "audio")).toBeNull();
  });
});
