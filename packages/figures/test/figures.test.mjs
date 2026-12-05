// d-2026-10-16-bt-figure-kit: the kit draws the grammar exactly, every time, in every host's theme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  render,
  buildTheme,
  dataTable,
  stampLine,
  resolveData,
  lbPortfolioResolver,
  lineFor,
  contrast,
  DRAWN,
} from "../dist/index.js";
import { Figure } from "../dist/react.js";

const dir = new URL("./fixtures/", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, dir), "utf8"));
const families = read("market-families.json");
const cells = read("market-cells.json");
const brands = Object.fromEntries(readdirSync(new URL("brands/", dir)).map((f) => [f.replace(".json", ""), read(`brands/${f}`)]));
const figures = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.startsWith("figure-"))
    .map((f) => [f.slice(7, -5), read(f)]),
);
const lb = buildTheme(brands["luhtech-business"], families, cells);
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

test("the colour port reproduces every line schema-registry stores (12 brands, 10 families)", () => {
  for (const [id, b] of Object.entries(brands)) {
    const c = b.color.chart;
    for (const role of ["planGhost", "accent", "changeUp", "changeDown"])
      assert.equal(lineFor(c[role].fill.hex, c.surfaces.light.surface.hex), c[role].line.hex, `${id} ${role}`);
  }
  for (const f of families.families) assert.equal(lineFor(f.hue.fill.hex, families.lightSurface.hex), f.hue.line.hex, f.id);
});

test("every brand builds a theme, and every market cell has a swatch and one place", () => {
  for (const b of Object.values(brands)) {
    const t = buildTheme(b, families, cells);
    assert.equal(Object.keys(t.markets).length, cells.length);
    assert.ok(contrast(t.ink, t.surface) >= 4.5, b.brandId);
    for (const s of Object.values(t.markets)) assert.ok(contrast(s.line, families.lightSurface.hex) >= 3, s.order.join());
  }
  const keys = Object.values(lb.markets).map((s) => s.order.join("|"));
  assert.equal(new Set(keys).size, keys.length);
});

test("the same record, data and theme draw the same bytes (golden hashes)", () => {
  const goldenPath = new URL("golden.json", import.meta.url);
  const got = {};
  for (const [brand, b] of Object.entries({ "luhtech-business": brands["luhtech-business"], ectropy: brands.ectropy }))
    for (const [k, f] of Object.entries(figures)) {
      const t = buildTheme(b, families, cells);
      const a = render(f, undefined, t, { number: 1 });
      assert.equal(render(f, undefined, t, { number: 1 }), a, `${brand} ${k} twice`);
      got[`${brand}/${k}`] = sha(a);
    }
  if (process.env.UPDATE_GOLDEN || !existsSync(goldenPath)) writeFileSync(goldenPath, JSON.stringify(got, null, 2) + "\n");
  assert.deepEqual(got, JSON.parse(readFileSync(goldenPath, "utf8")));
});

test("accessible as drawn: role, title, description, and the data table the record names", () => {
  const f = figures["ring-comparison"];
  const svg = render(f, undefined, lb);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-labelledby="fig-plan-against-draft-t fig-plan-against-draft-d"/);
  assert.ok(svg.includes(`<title id="fig-plan-against-draft-t">${f.alt}</title>`));
  assert.ok(svg.includes("<desc id=\"fig-plan-against-draft-d\">"));
  const table = dataTable(f);
  assert.match(table, /<caption[^>]*>Revenue and cost, plan against draft<\/caption>/);
  const themed = dataTable(f, undefined, lb);
  assert.ok(themed.includes(`color:${lb.ink}`) && themed.includes(`1px solid ${lb.grid}`), "the table takes the host theme");
  assert.equal((table.match(/<tr>/g) ?? []).length, 3);
  assert.equal(dataTable(figures.lever), "");
});

test("the grammar: plan in the ghost, the accent only for what moved, change as amount and percent", () => {
  const rings = render(figures["ring-comparison"], undefined, lb);
  assert.ok(rings.indexOf(`fill="${lb.planGhost.fill}"`) < rings.indexOf(`fill="${lb.series.fill}"`), "plan drawn first, in the ghost");
  const lev = render(figures.lever, undefined, lb);
  assert.equal((lev.match(new RegExp(`fill="${lb.accent.fill}"`, "g")) ?? []).length, 2, "two moved levers, two accents");
  assert.match(lev, /2 levers moved from plan/);
  const tiles = render(figures["record-readings"], undefined, lb);
  assert.match(tiles, /\+\$670k · \+20% vs plan/);
  assert.match(tiles, /\+11\.4 pts vs plan/);
});

test("each register's stamp says what the pack's stamp column names", () => {
  const dg = (k) => figures[k].diagram;
  assert.match(stampLine(dg("ring-section")), /As of 2026-10-16 · version 1ad8145b · illustrative$/);
  assert.match(stampLine(dg("ring-series")), /Draft · published 2026-10-16 · modelled/);
  assert.match(stampLine(dg("lever")), /2 changes · modelled, not committed/);
  assert.match(stampLine(dg("ring-comparison")), /^Source: Closes by cell, close 12 · As of 2026-10-16 · illustrative$/);
});

test("a type not drawn yet keeps its frame, never disappears", () => {
  assert.ok(!DRAWN.includes("graph-sphere"));
  const svg = render(figures["graph-sphere"], undefined, lb);
  assert.match(svg, /Not drawn yet: graph-sphere/);
  assert.match(svg, /What we build meets who we serve/);
});

test("the React adapter serves the same SVG bytes", () => {
  const f = figures["ring-section"];
  const html = renderToStaticMarkup(createElement(Figure, { figure: f, theme: lb, number: 2 }));
  assert.ok(html.includes(render(f, undefined, lb, { number: 2 })));
});

test("data: an illustrative record's own, else the resolver for its source", async () => {
  assert.deepEqual(await resolveData(figures.lever), figures.lever.diagram.data);
  const real = structuredClone(figures["graph-sphere"]);
  await assert.rejects(resolveData(real, {}), /no resolver/);
  const calls = [];
  const fake = async (url, init) => {
    calls.push([url, init]);
    return new Response(JSON.stringify({ center: "x", nodes: [], edges: [] }));
  };
  const got = await resolveData(real, { "urn:luhtech:": lbPortfolioResolver({ headers: { Authorization: "Bearer t" }, fetch: fake }) });
  assert.equal(got.center, "x");
  assert.match(calls[0][0], /\/v1\/neighbourhood\?id=urn%3Aluhtech%3Aluhtech%3Arepo%3Aluhtech-business&depth=1$/);
  assert.equal(calls[0][1].headers.Authorization, "Bearer t");
  assert.equal(calls[0][1].redirect, "error");
});

test("rings that are not a plan are not ghosted; a cost past revenue leaves no ring", () => {
  const f = structuredClone(figures["ring-comparison"]);
  f.diagram.data = { rings: [{ label: "A", revenue: 100, cost: 85 }, { label: "B", revenue: 40, cost: 22 }, { label: "C", revenue: 60, cost: 72 }] };
  const svg = render(f, undefined, buildTheme(brands["luhtech-business"]));
  assert.ok(!svg.includes(`fill="${lb.planGhost.fill}"`));
  assert.match(svg, />-20%</);
});

test("a figure scales down to fit its container and never widens the page", () => {
  const svg = render(figures["ring-comparison"], undefined, lb);
  assert.match(svg, /^<svg [^>]*style="display:block;max-width:100%;height:auto"/);
});

// d-2026-12-03-lb-portfolio-figure (site-visuals child): venture-loops draws names and lines the host reads from
// the section's crossLinks; the record names no venture, and a brand the host does not give fails loudly.
const loops = read("venture-loops.json");
const ventures = Object.fromEntries(
  ["alpha", "bravo", "charlie", "delta", "echo", "record", "foxtrot", "golf"].map((b) => [b, { name: `Name ${b}`, line: `${b} works at one part of the line.` }]),
);

test("venture-loops draws every placed, record and listed name from the host's crossLinks", () => {
  assert.ok(DRAWN.includes("venture-loops"));
  const svg = render(loops, undefined, lb, { number: 3, ventures });
  for (const b of Object.keys(ventures)) assert.ok(svg.includes(`Name ${b}`), b);
  assert.match(svg, /THE RECORD BENEATH ALL THREE LOOPS/);
  assert.match(svg, /Also in the portfolio: Name foxtrot · Name golf/);
  assert.ok(!JSON.stringify(loops.diagram.data).includes("Name "), "the record stores no name");
  assert.equal(render(loops, undefined, lb, { number: 3, ventures }), svg, "deterministic");
});

test("venture-loops refuses a brand its crossLinks do not carry", () => {
  const { echo, ...missing } = ventures;
  assert.throws(() => render(loops, undefined, lb, { ventures: missing }), /no crossLinks entry for echo/);
  assert.throws(() => render(loops, undefined, lb), /no crossLinks entry for alpha/);
});

test("venture-loops golden bytes, two brands", () => {
  const goldenPath = new URL("golden-venture-loops.json", import.meta.url);
  const got = {};
  for (const brand of ["luhtech-business", "ectropy"]) got[brand] = sha(render(loops, undefined, buildTheme(brands[brand], families, cells), { number: 1, ventures }));
  if (process.env.UPDATE_GOLDEN || !existsSync(goldenPath)) writeFileSync(goldenPath, JSON.stringify(got, null, 2) + "\n");
  assert.deepEqual(got, JSON.parse(readFileSync(goldenPath, "utf8")));
});

// Every drawn text reads against what it is drawn on, in both modes: 4.5:1, or 3:1 at 18.66px bold or 24px and up.
// What a text sits on is the last filled rect drawn before it that contains its anchor point, else the theme surface.
function textContrastFailures(svg, t) {
  const rects = [];
  const fails = [];
  const tokens = svg.match(/<rect\b[^>]*>|<text\b[^>]*>[\s\S]*?<\/text>/g) ?? [];
  const num = (tag, a) => parseFloat((tag.match(new RegExp(`\\s${a}="([-0-9.]+)"`)) ?? [])[1] ?? "0");
  for (const tok of tokens) {
    if (tok.startsWith("<rect")) {
      const fill = (tok.match(/\sfill="(#[0-9A-Fa-f]{6})"/) ?? [])[1];
      if (fill) rects.push({ x: num(tok, "x"), y: num(tok, "y"), w: num(tok, "width"), h: num(tok, "height"), fill });
      continue;
    }
    const fill = (tok.match(/\sfill="(#[0-9A-Fa-f]{6})"/) ?? [])[1];
    if (!fill) continue;
    const x = num(tok, "x"), y = num(tok, "y"), size = num(tok, "font-size") || 12;
    const bold = /font-weight="(600|700|bold)"/.test(tok);
    const under = [...rects].reverse().find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h + size);
    const bg = under ? under.fill : t.surface;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    const c = contrast(fill, bg);
    if (c < need) fails.push(`${tok.replace(/<[^>]+>/g, "").trim().slice(0, 40)} ${fill} on ${bg} = ${c.toFixed(2)}`);
  }
  return fails;
}

test("every drawn text reads against what it sits on, light and dark, every figure, every brand", () => {
  for (const mode of ["light", "dark"]) {
    for (const brand of Object.keys(brands)) {
      const t = buildTheme(brands[brand], families, cells, mode);
      for (const [k, f] of Object.entries(figures)) assert.deepEqual(textContrastFailures(render(f, undefined, t, { number: 1 }), t), [], `${brand} ${mode} ${k}`);
      assert.deepEqual(textContrastFailures(render(loops, undefined, t, { number: 1, ventures }), t), [], `${brand} ${mode} venture-loops`);
    }
  }
});
