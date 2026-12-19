const test = require("node:test");
const assert = require("node:assert/strict");
const { env } = require("../src/config/env");
const http = require("../src/utils/httpClient");

const calls = [];
const responses = [];
http.get = async (url, config) => {
  calls.push({ url, ...config });
  assert.ok(responses.length, "unexpected HTTP call");
  return { data: responses.shift() };
};
const { fetchTwitterMentions } = require("../src/services/twitterIngestionService");

test.beforeEach(() => {
  calls.length = responses.length = 0;
  Object.assign(env, {
    twitterProvider: "blipbird",
    blipbirdApiKey: "new",
    twitterApiKey: "legacy",
    twitterBearerToken: "",
  });
});

test("only the selected provider gets the search key", async () => {
  responses.push({ tweets: [{ id: "42", text: "demo", createdAt: new Date().toISOString() }] });
  const { mentions } = await fetchTwitterMentions({ keyword: "demo" });
  assert.equal(mentions[0].content, "demo");
  assert.equal(calls[0].url, "https://api.blipbird.com/twitter/tweet/advanced_search");
  assert.equal(calls[0].headers["X-API-Key"], "new");
  assert.equal(calls[0].maxRedirects, 0);
  env.twitterProvider = "twitterapi";
  responses.push({ tweets: [{ id: "43", text: "legacy" }] });
  await fetchTwitterMentions({ keyword: "demo" });
  assert.equal(calls[1].url, "https://api.twitterapi.io/twitter/tweet/advanced_search");
  assert.equal(calls[1].headers["X-API-Key"], "legacy");
});

test("missing key never borrows the old one", async () => {
  env.blipbirdApiKey = "";
  await assert.rejects(fetchTwitterMentions({ keyword: "demo" }), { code: "TWITTER_CONFIG_MISSING" });
  assert.equal(calls.length, 0);
});

test("empty results skip the duplicate request and preserve the v2 fallback", async () => {
  env.twitterBearerToken = "official";
  responses.push({ tweets: [] }, { data: [] });
  await fetchTwitterMentions({ keyword: "demo" });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://api.twitter.com/2/tweets/search/recent");
  assert.deepEqual(calls[1].headers, { Authorization: "Bearer official" });
});

test("a malformed page is not an empty result", async () => {
  responses.push({ status: "error" });
  await assert.rejects(fetchTwitterMentions({ keyword: "demo" }), /Invalid Twitter search/);
  assert.equal(calls.length, 1);
});
