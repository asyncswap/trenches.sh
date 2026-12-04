import { expect, test } from "bun:test";
import { handlePicture, pictureUrl, savePicture } from "./pictures";
import { localDb } from "./sqlite";
import { handleUsers } from "./store";

const X = "https://pbs.twimg.com/profile_images/1/a_normal.jpg";
const picture = (body = "face", type = "image/jpeg") => async () => new Response(body, { headers: { "content-type": type } });
const setup = async () => {
  const env = { DB: localDb(":memory:") };
  await env.DB.prepare("INSERT INTO users (id, created_at, seen_at, handle, image) VALUES ('u1', 1, 1, 'a', ?1)").bind(X).run();
  return { env, image: async () => ((await (await handleUsers(env)).json()) as { image: string | null }[])[0]!.image };
};

test("serves our own copy of a picture and keeps it when X drops the link", async () => {
  const { env, image } = await setup();
  expect(await image()).toBe(X);
  const asked: string[] = [];
  await savePicture(env.DB, "u1", X, async url => (asked.push(url), picture()()));
  await savePicture(env.DB, "u1", X, async url => (asked.push(url), picture()()));
  expect(asked).toEqual([X.replace("normal", "200x200")]);
  const url = (await image())!;
  expect(url).toStartWith("/api/picture/");
  const res = await handlePicture(env, url.slice("/api/picture/".length));
  expect(res.headers.get("content-type")).toBe("image/jpeg");
  expect(await res.text()).toBe("face");
});

test("a new picture replaces the old one and no picture removes it", async () => {
  const { env, image } = await setup();
  await savePicture(env.DB, "u1", X, picture());
  const old = (await image())!;
  const next = X.replace("/1/", "/2/");
  await env.DB.prepare("UPDATE users SET image = ?1").bind(next).run();
  await savePicture(env.DB, "u1", next, picture("new"));
  expect(await image()).not.toBe(old);
  expect((await handlePicture(env, old.slice("/api/picture/".length))).status).toBe(404);
  await env.DB.prepare("UPDATE users SET image = NULL").bind().run();
  await savePicture(env.DB, "u1", null);
  expect(await image()).toBeNull();
});

test("takes pictures only from X, and only real ones", async () => {
  const { env, image } = await setup();
  expect(pictureUrl(X)).toBe(X);
  for (const bad of ["https://evil.example/a.jpg", "https://pbs.twimg.com.evil.example/a.jpg", "http://pbs.twimg.com/a.jpg", "https://pbs.twimg.com@evil.example/a", undefined]) expect(pictureUrl(bad)).toBeNull();
  await savePicture(env.DB, "u1", X, picture("<svg/>", "image/svg+xml"));
  await savePicture(env.DB, "u1", X, picture("x".repeat(100_001)));
  await savePicture(env.DB, "u1", X, async () => new Response("gone", { status: 404, headers: { "content-type": "image/jpeg" } }));
  expect(await image()).toBe(X);
  expect((await handlePicture(env, "nope")).status).toBe(404);
});
