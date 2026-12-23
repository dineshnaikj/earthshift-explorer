import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";

const asset = name => readFileSync(new URL("../public/" + name, import.meta.url), "utf8");
const code = asset("explorer.js");
const data = JSON.parse(asset("data.js").trim().replace(/^const earthData = /, "").replace(/;$/, ""));

// Load the shipped declarations, stopping just before the browser starts.
// The static bundle stays byte-identical to M3 and needs no test-only exports.
const bootstrap = code.lastIndexOf("\ntry {\n  startExplorer();");
assert.ok(bootstrap > 0, "Update the test entry point if bootstrapping changes");
const model = compileFunction(code.slice(0, bootstrap) +
  "\nreturn EarthModel.create(Retrieval, data);", ["data"])(data);

test("every square maps back to itself and margins stay outside the search", () => {
  assert.equal(model.count, 992);
  for (let i = 0; i < model.count; i++) {
    const { x, y } = model.point(i);
    assert.equal(model.address(x, y), i);
    assert.deepEqual([x, y], [32 + (i % 31) * 32, 16 + Math.floor(i / 31) * 32]);
    const [lon, lat] = data.centers[i];
    assert.ok(lon > -115 && lon < -114 && lat > 35 && lat < 37);
  }
  for (const [x, y] of [[15, 512], [1008, 512], [16, -1], [16, 1024]]) {
    assert.equal(model.address(x, y), null);
  }
  assert.equal(model.address(16, 0), 0);
  assert.equal(model.address(1007, 1023), 991);
  assert.throws(() => model.rank(992, false, 2000));
  assert.throws(() => model.rank(480, false, 0));
});

test("the 37 month-end readings reproduce the Bureau of Reclamation table", () => {
  // https://www.usbr.gov/lc/region/g4000/hourly/mead-elv.html
  const expected = [
    108345, 108300, 108261, 108385, 109049,
    109468, 109627, 109859, 109639, 109132, 108707, 108463, 108404, 108321, 108188, 108107, 108372,
    108595, 108726, 108439, 107930, 107350, 106877, 106765, 106796, 106768, 106677, 106497, 106639,
    106709, 106678, 106149, 105469, 104769, 104302, 104092, 104428
  ];
  const lake = JSON.parse(code.match(/const lake = (\[[^\]]+\])/)[1]);
  assert.deepEqual(lake, expected);
  assert.equal(lake[0] - lake.at(-1), 3917);
  assert.equal(((lake[0] - lake.at(-1)) * 0.003048).toFixed(2), "11.94");
});

test("optical coverage belongs only to the two recorded sites and both controls fail", () => {
  assert.deepEqual(Object.keys(model.optical), ["230", "236"]);
  for (const [id, end, pixels, cells, control] of [
    [230, "2022-08-03", 876, 219, 12],
    [236, "2022-08-18", 147, 34, 4]
  ]) {
    const site = model.optical[id];
    assert.deepEqual(site.dates, ["2019-08-14", end]);
    assert.deepEqual([site.valid, site.cells, site.control], [pixels, cells, control]);
    assert.ok(site.control < 13);
    const mask = site.green[0].map(Number.isFinite);
    assert.equal(mask.filter(Boolean).length, pixels);
    for (const band of [site.green, site.nir]) {
      assert.equal(band.length, 2);
      for (const image of band) {
        assert.equal(image.length, 1024);
        assert.deepEqual(image.map(Number.isFinite), mask);
      }
    }
    let covered = 0;
    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 32; x += 2) {
        if ([0, 1, 32, 33].filter(d => mask[32 * y + x + d]).length >= 3) covered++;
      }
    }
    assert.equal(covered, cells);
  }
});

test("reversing #480 changes the Direction winner and preserves the size ranking", () => {
  const f = model.rank(480, false, 2000);
  const r = model.rank(480, true, 2000);
  assert.equal(f.count, 871);
  assert.equal(r.count, 871);
  const first = list => [list[0].i, list[0].value.toFixed(4)];
  assert.deepEqual(first(f.hits.D), [598, "0.9718"]);
  assert.deepEqual(first(r.hits.D), [166, "-0.0750"]);
  assert.ok(r.hits.D.every(hit => hit.value < 0));
  assert.deepEqual(first(r.hits.fixed), [230, "0.5330"]);
  assert.equal(r.hits.fixed[1].i, 166);
  assert.deepEqual(f.hits.fixed, r.hits.fixed);
});

// Compute the scores independently from little-endian descriptor bytes.
// This checks search implementation, not environmental relevance.
function referenceRows() {
  const bytes = Buffer.from(data.features, "base64");
  assert.equal(bytes.length, 992 * 385 * 4);
  const rows = data.centers.map((_, id) => {
    const read = k => bytes.readFloatLE((385 * id + k) * 4);
    const delta = Array.from({length: 64}, (_, k) => read(64 + k) - read(k));
    return { id, delta, fixed: read(384), x: id % 31, y: Math.floor(id / 31) };
  });
  const mean = Array(64).fill(0);
  for (const row of rows.slice(-186)) row.delta.forEach((d, k) => { mean[k] += d / 186; });
  for (const row of rows) {
    row.adjusted = row.delta.map((d, k) => d - mean[k]);
    row.length = Math.hypot(...row.delta);
    row.adjustedLength = Math.hypot(...row.adjusted);
  }
  return rows;
}

test("independent top-five check for 992 squares, 2 radii, 2 time orders and 3 methods", () => {
  const rows = referenceRows();
  let checked = 0;
  for (const a of rows) {
    const candidates = rows.map(b => {
      let raw = 0, adjusted = 0;
      for (let k = 0; k < 64; k++) {
        raw += a.delta[k] * b.delta[k];
        adjusted += a.adjusted[k] * b.adjusted[k];
      }
      return {
        id: b.id, distance2: ((a.x-b.x)**2 + (a.y-b.y)**2) * 320**2,
        fixed: b.fixed, D: raw / (a.length * b.length),
        mean: adjusted / (a.adjustedLength * b.adjustedLength)
      };
    });
    for (const radius of [960, 2000]) {
      const pool = candidates.filter(b => b.distance2 >= radius**2);
      for (const reverse of [false, true]) {
        const actual = model.rank(a.id, reverse, radius);
        assert.equal(actual.count, pool.length);
        for (const method of ["D", "mean", "fixed"]) {
          const sign = reverse && method !== "fixed" ? -1 : 1;
          pool.sort((x, y) => sign * (y[method] - x[method]) || x.id - y.id);
          const hits = actual.hits[method];
          assert.equal(hits.length, 5);
          for (const [rank, hit] of hits.entries()) {
            const context = [a.id, radius, reverse, method, rank].join("/");
            assert.equal(hit.i, pool[rank].id, context);
            assert.ok(Math.abs(hit.value - sign * pool[rank][method]) < 1e-12, context);
            checked++;
          }
        }
      }
    }
  }
  assert.equal(checked, 59520);
});

test("shared links preserve the selected site and reject malformed selections", () => {
  const start = code.indexOf("  function parseView(");
  const end = code.indexOf("  function restoreView(");
  assert.ok(start > 0 && end > start);
  const parse = compileFunction(code.slice(start, end) + "\nreturn parseView;", ["model"])(model);
  assert.deepEqual(parse("#q=480&method=mean&rev=1&radius=960&rank=3&view=evidence&site=236&band=nir&split=51"), {
    values: {query: 480, method: "mean", reverse: true, radius: 960, rank: 2},
    page: "evidence", site: "236", band: "nir", divider: "51"
  });
  for (const fragment of ["", "#q=992", "#q=-1", "#q=1&q=2", "#q=12&site=166",
    "#q=1&split=101", "#q=1&method=other", "#q=1&rank=0", "#q=1&radius=1"]) {
    assert.equal(parse(fragment), null, fragment);
  }
});
