const test = require("node:test");
const assert = require("node:assert/strict");
const { isSoundCloudUrl } = require("../src/automix/source-manager");

test("recognizes supported SoundCloud track URLs", () => {
  assert.equal(isSoundCloudUrl("https://soundcloud.com/artist/track"), true);
  assert.equal(isSoundCloudUrl("https://www.soundcloud.com/artist/track"), true);
  assert.equal(isSoundCloudUrl("http://soundcloud.com/artist/track"), false);
  assert.equal(isSoundCloudUrl("https://example.com/track"), false);
  assert.equal(isSoundCloudUrl("not a URL"), false);
});
