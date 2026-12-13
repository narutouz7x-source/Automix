const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSearchQuery, parseSearchInput, resolveLavalinkTrack } = require("../src/lavalink/source-resolver");

test("keeps HTTPS track URLs unchanged", () => {
  const url = "https://soundcloud.com/artist/track";
  assert.equal(buildSearchQuery(url, "ytmsearch:"), url);
});

test("keeps explicit plugin search prefixes unchanged", () => {
  assert.deepEqual(parseSearchInput("scsearch:ambient mix", "ytmsearch:"), {
    query: "ambient mix",
    source: "scsearch"
  });
});

test("adds the configured default search prefix to plain text", () => {
  assert.equal(buildSearchQuery("ambient mix", "ytmsearch:"), "ytmsearch:ambient mix");
});

test("maps Lavalink player search results into the bot track shape", async () => {
  const fakePlayer = {
    search: async query => {
      assert.deepEqual(query, { query: "sample track", source: "ytmsearch" });
      return {
        tracks: [{
          encoded: "encoded-track",
          info: { title: "Sample Track", author: "Artist", sourceName: "youtube", uri: "https://example.test/track", length: 123000 }
        }]
      };
    }
  };

  const result = await resolveLavalinkTrack(fakePlayer, "sample track", { id: "user" }, "ytmsearch:");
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
