const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSearchQuery, resolveLavalinkTrack } = require("../src/lavalink/source-resolver");

test("keeps HTTPS track URLs unchanged", () => {
  const url = "https://soundcloud.com/artist/track";
  assert.equal(buildSearchQuery(url, "ytmsearch:"), url);
});

test("keeps explicit plugin search prefixes unchanged", () => {
  assert.equal(buildSearchQuery("scsearch:ambient mix", "ytmsearch:"), "scsearch:ambient mix");
});

test("adds the configured default search prefix to plain text", () => {
  assert.equal(buildSearchQuery("ambient mix", "ytmsearch:"), "ytmsearch:ambient mix");
});

test("maps Lavalink search results into the bot track shape", async () => {
  const fakeLavalink = {
    search: async query => {
      assert.equal(query, "ytmsearch:sample track");
      return {
        tracks: [{
          encoded: "encoded-track",
          info: { title: "Sample Track", author: "Artist", sourceName: "youtube", uri: "https://example.test/track", length: 123000 }
        }]
      };
    }
  };

  const result = await resolveLavalinkTrack(fakeLavalink, "sample track", { id: "user" }, "ytmsearch:");
  assert.equal(result.title, "Sample Track");
  assert.equal(result.provider, "youtube");
  assert.equal(result.attribution, "Artist");
  assert.equal(result.lavalinkTrack.encoded, "encoded-track");
});

test("reports an empty Lavalink search result clearly", async () => {
  await assert.rejects(
    () => resolveLavalinkTrack({ search: async () => ({ tracks: [] }) }, "no match", null, "ytmsearch:"),
    /could not resolve/
  );
});
