// Shared exact scoring for the Node experiment and the offline browser viewer.
const Retrieval = (() => {
  "use strict";
  const methods = ["D","raw","ordered","endpoints","hybrid","pooled","mean","median",
                   "random","fixed","magnitude","before","after","shuffled","near"];
  const W=31, COUNT=992, EVAL=24*W, REF=26*W, STEP=385, EPS=1e-5;
  const SEED=2718;
  const row=i=>Math.floor(i/W), col=i=>i%W;
  const quadrant=i=>(row(i)>=12?2:0)+(col(i)>=15?1:0);
  const distance=(i,j)=>320*Math.hypot(row(i)-row(j),col(i)-col(j));
  function donor(i) {
    const lo=col(i)<15?0:15, w=lo===0?15:16;
    return W*(row(i)+(row(i)%12<6?6:-6))+lo+(col(i)-lo+Math.floor(w/2))%w;
  }
  function allowed(i,j,regime) {
    return i<EVAL && j<EVAL && i!==j && distance(i,j)>=(regime==="960"?960:2000)
      && (regime!=="blocked" || (quadrant(i)^quadrant(j))===3);
  }
  function hash(i,j) {
    let x=SEED ^ Math.imul(i+1,0x9e3779b1) ^ Math.imul(j+1,0x85ebca77);
    x=Math.imul(x ^ (x>>>16),0x7feb352d);
    x=Math.imul(x ^ (x>>>15),0x846ca68b);
    return (x ^ (x>>>16))>>>0;
  }
  function dot(a,b) {
    let sum=0;
    for(let k=0;k<a.length;k++) sum+=a[k]*b[k];
    return sum;
  }
  const norm=v=>Math.sqrt(dot(v,v));
  const minus=(a,b)=>a.map((x,k)=>x-b[k]);
  const normalized=v=>{const n=norm(v);return n>EPS?v.map(x=>x/n):null};
  const median=xs=>{
    const sorted=[...xs].sort((a,b)=>a-b), k=sorted.length>>1;
    return sorted.length%2?sorted[k]:(sorted[k-1]+sorted[k])/2;
  };
  function reference(deltas) {
    const mean=new Float64Array(deltas[0].length), mid=mean.slice();
    for(let k=0;k<mean.length;k++){
      const xs=deltas.map(d=>d[k]);
      mean[k]=xs.reduce((s,x)=>s+x,0)/xs.length;
      mid[k]=median(xs);
    }
    return {mean,median:mid};
  }
  function fit(matrix) {
    const deltas=[];
    for(let i=REF;i<COUNT;i++){
      let k=i*STEP;
      deltas.push(Float64Array.from(matrix.subarray(k+64,k+128),(x,b)=>x-matrix[k+b]));
    }
    return reference(deltas);
  }
  function make(i,a,b,pool,magnitude,ref) {
    const raw=minus(b,a), l=norm(raw), ok=l>EPS;
    return {i,raw,l,mag:magnitude,a,b,before:normalized(a),after:normalized(b),
      jointNorm:Math.sqrt(dot(a,a)+dot(b,b)),
      D:ok?normalized(raw):null, pooled:ok?normalized(pool):null,
      mean:ok?normalized(minus(raw,ref.mean)):null,median:ok?normalized(minus(raw,ref.median)):null};
  }
  function prepare(matrix,ref,jitter=false) {
    return Array.from({length:matrix.length/STEP},(_,i)=>{
      const base=i*STEP;
      const part=(p,n)=>Float64Array.from(matrix.subarray(base+p,base+p+n),
        (x,k)=>x+(jitter?(hash(i,k+p)&1?1:-1)*1e-6:0));
      return make(i,part(0,64),part(64,64),part(128,256),matrix[base+384],ref);
    });
  }
  const cos=(a,b)=>a&&b?dot(a,b):NaN;
  function score(key,q,v,rev=false) {
    const sign=rev?-1:1;
    switch(key) {
      case "D": case "pooled": case "mean": case "median": return sign*cos(q[key],v[key]);
      case "raw": return -Math.sqrt(Math.max(0,q.l*q.l+v.l*v.l-2*sign*dot(q.raw,v.raw)));
      case "ordered": return q.jointNorm>EPS&&v.jointNorm>EPS?
        (dot(rev?q.b:q.a,v.a)+dot(rev?q.a:q.b,v.b))/(q.jointNorm*v.jointNorm):NaN;
      case "endpoints": return (cos(rev?q.after:q.before,v.before)+cos(rev?q.before:q.after,v.after))/2;
      case "hybrid": return (score("D",q,v,rev)+score("endpoints",q,v,rev))/2;
      case "random": return hash(q.i,v.i)/4294967296;
      case "fixed": return v.mag;
      case "magnitude": return -Math.abs(q.mag-v.mag);
      case "before": return cos(rev?q.after:q.before,v.before);
      case "after": return cos(rev?q.before:q.after,v.after);
      case "near": return -distance(q.i,v.i);
      default: throw Error("Unknown method "+key);
    }
  }
  function rank(method,q,gallery,rev=false) {
    const result=[];
    for(const v of gallery){
      const value=score(method,q,v,rev);
      if(Number.isFinite(value)) result.push({i:v.i,value});
    }
    return result.sort((x,y)=>y.value-x.value || x.i-y.i);
  }
  function overlap(x,y,k) {
    const first=new Set(x.slice(0,k).map(z=>z.i));
    return y.slice(0,k).filter(z=>first.has(z.i)).length/k;
  }
  function spearman(x,y) {
    // Rank positions after deterministic ID tie breaks, restricted to shared finite candidates.
    const ids=new Set(y.map(z=>z.i)), positions=new Map();
    for(const z of x) if(ids.has(z.i)) positions.set(z.i,positions.size);
    let n=0,s=0;
    for(const z of y) if(positions.has(z.i))s+=(n++-positions.get(z.i))**2;
    return n>1?1-6*s/(n*(n*n-1)):null;
  }
  return {methods,W,COUNT,EVAL,REF,STEP,EPS,SEED,row,col,distance,quadrant,donor,allowed,
    hash,dot,norm,normalized,median,reference,fit,make,prepare,score,rank,overlap,spearman};
})();
if(typeof module!=="undefined") module.exports=Retrieval;

;
// Map pixels, window addresses and ranking coordinates all use the same north-up grid.
const EarthModel = (() => {
  "use strict";
  const size = 1024,
    cell = 32,
    margin = 16,
    center = 480;
  const methods = ["fixed", "D", "mean"];
  const palette = [
    [0.2, 11, 22, 44],
    [0.31, 30, 46, 87],
    [0.42, 49, 91, 137],
    [0.53, 53, 156, 166],
    [0.66, 137, 212, 177],
    [0.81, 244, 224, 138],
    [1.04, 251, 141, 77],
    [1.3, 250, 78, 91],
  ];
  const ramp =
    "linear-gradient(90deg," +
    palette.map(([v, r, g, b]) => "rgb(" + [r, g, b] + ") " + ((v - 0.2) / 1.1) * 100 + "%").join(",") +
    ")";
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const colors = Array.from({ length: 256 }, (_, byte) => {
    const d = clamp((byte * 2) / 255, 0.2, 1.3);
    const j = palette.findIndex(([v], i) => i && v >= d);
    const a = palette[j - 1],
      b = palette[j],
      t = (d - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)).concat(255);
  });
  function create(R, data) {
    const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const map = decode(data.overview);
    const buffer = decode(data.features).buffer;
    const matrix = new Float32Array(buffer);
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) {
      const view = new DataView(buffer);
      for (let k = 0; k < matrix.length; k++) matrix[k] = view.getFloat32(k * 4, true);
    }
    if (
      map.length !== size * size ||
      matrix.length !== R.COUNT * R.STEP ||
      data.centers.length !== R.COUNT ||
      !matrix.every(Number.isFinite)
    ) {
      throw Error("Invalid EarthShift dataset");
    }
    const windows = R.prepare(matrix, R.fit(matrix));
    const valid = (i) => Number.isInteger(i) && i >= 0 && i < R.COUNT;
    const point = (i) => ({ x: margin + cell / 2 + cell * R.col(i), y: cell / 2 + cell * R.row(i) });
    function address(x, y) {
      if (!(x >= margin && x < size - margin && y >= 0 && y < size)) return null;
      return Math.floor(y / cell) * R.W + Math.floor((x - margin) / cell);
    }
    function coordinates(i) {
      const [lon, lat] = data.centers[i];
      return lat.toFixed(5) + "° N, " + (-lon).toFixed(5) + "° W";
    }
    function rank(i, reverse, radius) {
      if (!valid(i) || ![960, 2000].includes(radius)) throw Error("Invalid search");
      const pool = windows.filter((w) => R.distance(i, w.i) >= radius);
      const hits = {};
      for (const k of methods) hits[k] = R.rank(k, windows[i], pool, reverse).slice(0, 5);
      return { hits, count: pool.length, overlap: Math.round(R.overlap(hits.D, hits.fixed, 5) * 5) };
    }
    function role(i) {
      if (i >= R.REF) return "Regional reference row";
      return i >= R.EVAL ? "Buffer row" : "Evaluation row";
    }
    function raster(image) {
      for (let i = 0; i < map.length; i++) image.data.set(colors[map[i]], i * 4);
    }
    return {
      valid,
      point,
      address,
      coordinates,
      rank,
      role,
      raster,
      optical: data.optical,
      magnitude: (i) => windows[i].mag,
      distance: R.distance,
      count: R.COUNT,
    };
  }
  return { create, size, cell, margin, center, methods, clamp, ramp };
})();
if (typeof module !== "undefined") module.exports = EarthModel;

;
/* A single pixel-to-screen transform drives both drawing and hit testing. */
function createMap(model, state, choose, pick) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { size, cell, clamp } = EarthModel;
  const frame = $("frame"),
    stage = $("stage"),
    world = $("world");
  const px = (n) => n + "px";
  const canvas = $("raster"),
    ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(size, size);
  model.raster(pixels);
  ctx.putImageData(pixels, 0, 0);
  const pins = Array.from({ length: 5 }, (_, k) => {
    const node = document.createElement("div");
    node.className = "location";
    node.innerHTML =
      '<span class="lead"></span><span class="spatial"></span><button class="mark">' +
      (k + 1) +
      "</button>";
    const button = node.lastElementChild;
    button.onclick = () => pick(k);
    $("markers").append(node);
    return { node, button, line: node.firstElementChild, box: node.children[1] };
  });
  function thumb(el, i) {
    el.width = el.height = cell;
    const { x, y } = model.point(i);
    el.getContext("2d").drawImage(canvas, x - cell / 2, y - cell / 2, cell, cell, 0, 0, cell, cell);
  }
  let level = 0,
    drag = null,
    grid = false,
    pendingAction = null;
  let s, x, y, W, H, top, bottom, small;
  const current = () => state.hits[state.method];
  const screen = (i) => {
    const p = model.point(i);
    return { x: x + p.x * s, y: y + p.y * s };
  };
  const indexAt = (u, v) => model.address((u - x) / s, (v - y) / s);
  const position = (el, u, v) => {
    el.style.left = px(u);
    el.style.top = px(v);
  };
  const square = (el, w) => (el.style.width = el.style.height = px(w));
  function dimensions() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    small = W < 580 || H < 520;
    top = small ? 100 : Math.min(190, 80 + W * 0.095);
    bottom = small ? 72 : 105;
    const fit = Math.min(W - (small ? 26 : 56), H - top - bottom) / size;
    const initial = Math.max(W / 955, (H - top * 0.5) / 930);
    s = level < 0 ? fit : initial * 1.55 ** level;
    square(world, size * s);
    square($("exclusion"), (state.radius / 5) * s);
    const q = model.point(state.query);
    position($("exclusion"), q.x * s, q.y * s);
    canvas.style.imageRendering = s > 1.45 ? "pixelated" : "auto";
    $("in").disabled = level === 5;
    $("out").disabled = level === -1;
    frame.style.touchAction = level > 0 ? "none" : "pan-y";
    const barWidth = Math.max(46, Math.min(small ? 80 : 140, W * 0.45 - 86));
    const m = [2000, 1000, 500, 250, 100, 50, 20].find((n) => (n * s) / 10 <= barWidth) || 10;
    $("scale").style.width = px((m * s) / 10);
    $("scale").textContent = m >= 1000 ? m / 1000 + " km" : m + " m";
  }
  function constrain() {
    // Leave room to reach the outer cells without selecting through the controls.
    const left = small ? 22 : 48,
      right = small ? 66 : 90;
    x = size * s < W - left - right ? (W - size * s) / 2 : clamp(x, W - right - size * s, left);
    y =
      size * s < H - top - bottom
        ? (H - top - bottom - size * s) / 2 + top
        : clamp(y, H - bottom - size * s, top);
  }
  const obstacle = (p, w, h = w) => ({ x: p.x, y: p.y, w, h });
  function markerOffset(p, k, occupied) {
    // Favor short leaders, then try progressively larger rings for tight clusters.
    const gap = small ? 34 : 40;
    const start = [-Math.PI / 2, -Math.PI / 3, Math.PI / 2, Math.PI * 0.8, Math.PI][k];
    const distance = (cell * s) / 2 + gap * 0.78;
    for (let j = 0; j <= 5; j++) {
      for (let n = 0; n < 16; n++) {
        const theta = start + (Math.ceil(n / 2) * (n % 2 ? 1 : -1) * Math.PI) / 8;
        const u = Math.cos(theta) * (distance + j * gap * 0.6);
        const v = Math.sin(theta) * (distance + j * gap * 0.6);
        const ax = p.x + u,
          ay = p.y + v;
        if (ax < gap / 2 + 2 || ax > W - gap / 2 - 2 || ay < gap / 2 + 2 || ay > H - gap / 2 - 2)
          continue;
        if (
          occupied.some((r) => Math.abs(ax - r.x) < r.w + gap / 2 && Math.abs(ay - r.y) < r.h + gap / 2)
        )
          continue;
        occupied.push(obstacle({ x: ax, y: ay }, gap / 2));
        return [u, v];
      }
    }
    return null;
  }
  function draw() {
    constrain();
    world.style.transform = "translate(" + px(x) + "," + px(y) + ")";
    // Fade from the real north edge even when panning into the padded margin.
    $("shade").style.setProperty("--north-edge", px(Math.max(0, y + 1)));
    $("shade").hidden = level < 0;
    const q = screen(state.query),
      ref = $("refpoint"),
      label = ref.firstElementChild;
    position(ref, q.x, q.y);
    ref.style.setProperty("--sz", px(cell * s));
    ref.hidden = q.x < 0 || q.y < 0 || q.x > W || q.y > H;
    const below = q.y - (cell * s) / 2 < top + 35;
    ref.classList.toggle("below", below);
    const labelX = clamp(q.x, 56, W - 56);
    const labelY = q.y + (below ? 1 : -1) * ((cell * s) / 2 + 24);
    label.hidden = grid || labelY > H - 18 || (labelX > W - 118 && labelY > H - 205);
    label.style.transform = "translateX(" + px(labelX - q.x) + ")";
    const points = current().map((hit) => screen(hit.i));
    const busy = [
      obstacle(q, (cell * s) / 2 + 6),
      obstacle({ x: 0, y: 0 }, small ? 176 : Math.max(275, W * 0.38), top),
      obstacle({ x: W, y: 0 }, 68, small ? 74 : 108),
      obstacle({ x: W, y: H }, small ? 60 : 80, small ? 196 : 250),
      obstacle({ x: 0, y: H }, W - 60, bottom - 5),
      ...points.map((p) => obstacle(p, (cell * s) / 2 + 2)),
    ];
    if (!ref.hidden && !label.hidden) busy.push(obstacle({ x: labelX, y: labelY }, 53, 20));
    pins.forEach(({ node, button, line, box }, k) => {
      const p = points[k];
      node.hidden = !p || p.x < 0 || p.y < 0 || p.x > W || p.y > H;
      if (node.hidden) return;
      const hit = current()[k];
      position(node, p.x, p.y);
      square(box, cell * s);
      node.classList.toggle("active", k === state.rank);
      node.style.zIndex = k === state.rank ? "2" : "1";
      button.setAttribute("aria-pressed", String(k === state.rank));
      button.setAttribute("aria-label", "Area " + (k + 1) + " on the map, square #" + hit.i);
      const offset = !grid && markerOffset(p, k, busy);
      button.hidden = line.hidden = !offset;
      if (!offset) return;
      const [u, v] = offset;
      position(button, u, v);
      line.style.left = line.style.top = "0px";
      line.style.width = px(Math.hypot(u, v));
      line.style.transform = "rotate(" + Math.atan2(v, u) + "rad)";
    });
  }
  function hideHover() {
    $("hover").hidden = $("tip").hidden = true;
  }
  function center(i) {
    const p = model.point(i);
    x = W / 2 - p.x * s;
    y = (H + top - bottom) / 2 - p.y * s;
  }
  function layout(action = "keep") {
    if (!stage.clientWidth || !stage.clientHeight) {
      if (action !== "keep") pendingAction = action;
      return;
    }
    if (action === "keep" && pendingAction) action = pendingAction;
    pendingAction = null;
    hideHover();
    const prev = s && { x: (W / 2 - x) / s, y: (H / 2 - y) / s };
    dimensions();
    if (!prev || action === "home" || level < 0) {
      x = (W - size * s) / 2;
      y = small ? H * 0.195 : H * 0.095;
      if (level < 0) y = (H + top - bottom - size * s) / 2;
    } else {
      x = W / 2 - prev.x * s;
      y = H / 2 - prev.y * s;
    }
    if (action === "query" || action === "result") {
      const i = action === "query" ? state.query : current()[state.rank].i;
      const p = screen(i);
      if (level > 0 || p.x < 24 || p.x > W - 72 || p.y < top || p.y > H - bottom) center(i);
    }
    draw();
  }
  function zoom(z) {
    level = clamp(z, -1, 5);
    layout(level < 0 ? "fit" : level === 0 ? "home" : "result");
  }
  function toggleGrid(on) {
    grid = on;
    $("mesh").hidden = !on;
    $("grid").setAttribute("aria-pressed", String(on));
    $("grid").title = on ? "Hide grid and restore pin labels (G)" : "Show window grid (G)";
    if (s) draw();
  }
  $("grid").onclick = () => toggleGrid(!grid);
  $("in").onclick = () => zoom(level + 1);
  $("out").onclick = () => zoom(level - 1);
  $("fit").onclick = () => zoom(-1);
  function pointAt(e) {
    const b = frame.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }
  frame.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    hideHover();
    const p = pointAt(e);
    drag = { id: e.pointerId, start: p, origin: { x, y }, moved: false };
    frame.setPointerCapture(e.pointerId);
  };
  frame.onpointermove = (e) => {
    const p = pointAt(e);
    if (drag) {
      if (drag.id !== e.pointerId) return;
      const dx = p.x - drag.start.x,
        dy = p.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      frame.classList.add("moving");
      x = drag.origin.x + dx;
      y = drag.origin.y + dy;
      draw();
    } else if (e.pointerType !== "touch") {
      const i = indexAt(p.x, p.y);
      if (i === null) return hideHover();
      const center = model.point(i);
      const highlight = $("hover"),
        tip = $("tip");
      position(highlight, center.x * s, center.y * s);
      square(highlight, cell * s);
      tip.textContent = "#" + i + " · " + model.coordinates(i);
      position(tip, clamp(p.x + 16, 8, W - 240), p.y < 66 ? p.y + 20 : p.y - 48);
      highlight.hidden = tip.hidden = false;
    }
  };
  function cancel() {
    drag = null;
    frame.classList.remove("moving");
  }
  frame.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const p = pointAt(e);
    const click = !drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 5;
    cancel();
    const i = indexAt(p.x, p.y);
    if (click && i !== null) choose(i);
  };
  frame.onpointerleave = hideHover;
  frame.onpointercancel = frame.onlostpointercapture = cancel;
  frame.onkeydown = (e) => {
    const key = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 31, ArrowUp: -31 }[e.key];
    if (!key) return;
    e.preventDefault();
    const i = state.query + key;
    if (model.valid(i) && model.distance(i, state.query) === 320) choose(i);
  };
  window.addEventListener("keydown", (e) => {
    if ($("explore").hidden || $("guide").open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[1-5]$/.test(e.key)) pick(Number(e.key) - 1);
    if (e.key === "+" || e.key === "=") zoom(level + 1);
    if (e.key === "-") zoom(level - 1);
    if (e.key === "0") zoom(-1);
    if (e.key.toLowerCase() === "g") toggleGrid(!grid);
  });
  window.addEventListener("resize", () => layout());
  return {
    layout,
    thumb,
    home() {
      level = 0;
      toggleGrid(false);
      layout("home");
    },
  };
}

;
function startExplorer() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const text = (id, value) => {
    $(id).textContent = value;
  };
  const score = (v) => v.toFixed(4).replace("-", "−");
  const km = (meters) => (meters / 1000).toFixed(2) + " km";
  const setPressed = (el, on) => el.setAttribute("aria-pressed", String(on));
  const methods = {
    D: {
      title: "Direction",
      heading: "Where did readings change in a similar way?",
      description: "Which areas changed in a similar direction, regardless of size?",
    },
    mean: {
      title: "Regional trend removed",
      heading: "Which patterns remain after adjustment?",
      description: "Which directions still look alike after removing the regional mean?",
    },
    fixed: {
      title: "Largest change",
      heading: "Where did satellite readings change most?",
      description: "Which areas changed the most? This ranking ignores the order of the years.",
    },
  };
  const defaults = { query: EarthModel.center, method: "fixed", reverse: false, radius: 2000, rank: 0 };
  const state = { ...defaults };
  const model = EarthModel.create(Retrieval, earthData);
  const map = createMap(model, state, choose, pick);
  document.documentElement.style.setProperty("--ramp", EarthModel.ramp);
  const hit = () => state.hits[state.method][state.rank];
  const dateLabel = () => (state.reverse ? "2022 → 2019" : "2019 → 2022");
  const separation = () => (state.radius === 2000 ? "2 km" : "960 m");
  const distance = (i) => km(model.distance(state.query, i));
  const fixed = () => state.method === "fixed";
  const queryText = () =>
    "Reference #" +
    state.query +
    " · " +
    model.coordinates(state.query) +
    " · " +
    model.role(state.query);
  const opticalID = () => [hit().i, state.query].find((i) => model.optical[i]);

  const choices = Array.from({ length: 5 }, (_, k) => {
    const button = document.createElement("button");
    button.className = "choice";
    button.innerHTML =
      '<canvas class="tile" aria-hidden="true"></canvas><span class="num">' + (k + 1) + "</span>";
    button.onclick = () => pick(k);
    $("strip").append(button);
    return button;
  });
  function detail() {
    const { i, value } = hit();
    choices.forEach((btn, k) => setPressed(btn, k === state.rank));
    text("subtitle", "Area " + (state.rank + 1) + " · #" + i);
    const weak = !fixed() && value <= 0;
    const lead = weak ? "Nonpositive score" :
      state.rank === 0
        ? fixed()
          ? "Largest change"
          : "Top similarity score"
        : "Rank " + (state.rank + 1);
    text("caption", lead + " · " + model.coordinates(i));
    $("scoreHelp").classList.toggle("weak", weak);
    $("score").classList.toggle("negative", weak);
    text("scoreNote", fixed()
      ? "Higher scores mean more change across the square. The cause remains unknown."
      : weak
        ? "A score of zero or below gives no positive match. Color shows the size of the shift."
        : "Closer to 1 means a more similar signal. The cause may differ.");
    text("labAction", state.reverse ? "Review reversed search" : "Try reversing time");
    text("distance", distance(i));
    text("score", score(value));
    text("metric", fixed() ? "Change score" : "Cosine similarity");
    $("use").setAttribute("aria-label", "Use square #" + i + " as reference");
    $("compareLink").hidden = opticalID() === undefined && !fixed();
    text(
      "compareLink",
      opticalID() === undefined ? "Review evidence and limits" : "Compare dates for #" + opticalID(),
    );
    $("fixedLink").hidden = fixed();
  }
  function explore() {
    const empty = !fixed() && state.hits[state.method][0].value <= 0;
    text("modeTitle", fixed() ? "Largest change · " + separation() + " minimum" : "Experimental · " + dateLabel());
    text("questionTitle", empty ? "No positive match for this pattern" : methods[state.method].heading);
    text("instruction", fixed()
      ? "Orange marks larger shifts. Pick a pin to inspect a 320 m square or tap the map to move the reference."
      : methods[state.method].title + " for #" + state.query + ". " +
        (empty ? "Even the highest score is zero or lower." : "Select a map square to try another reference."));
    text("listTitle", fixed() ? "Top five areas" : "Top five scores");
    text("queryLabel", "Reference #" + state.query + " · " + state.count + " candidates");
    $("queryLabel").parentElement.title = queryText() + " · Select by ID";
    choices.forEach((button, k) => {
      const { i, value } = state.hits[state.method][k];
      const label = "Inspect area " + (k + 1) + ", square #" + i + ", score " + score(value);
      button.setAttribute("aria-label", label);
      button.title = label;
      map.thumb(button.firstElementChild, i);
    });
    detail();
  }
  function pick(k) {
    state.rank = k;
    detail();
    map.layout("result");
    syncView();
  }
  function choose(i) {
    if (!model.valid(i)) return;
    state.query = i;
    state.rank = 0;
    search("query");
  }
  function search(action) {
    Object.assign(state, model.rank(state.query, state.reverse, state.radius));
    explore();
    if (!$("search").hidden) lab();
    if (!$("evidence").hidden) evidence();
    map.layout(action);
    syncView();
  }
  $("reset").onclick = () => {
    Object.assign(state, defaults);
    $("band").value = "green";
    $("split").value = "50";
    lastSelection = null;
    search("home");
    map.home();
  };
  $("use").onclick = () => choose(hit().i);
  $("fixedLink").onclick = () => showResult("fixed", 0);
  $("compareLink").onclick = () => {
    lastSelection = null;
    switchPage("evidence");
    if (opticalID() === undefined) return;
    $("comparisonTitle").scrollIntoView({ block: "start" });
    $("split").focus({ preventScroll: true });
  };
  function showResult(method, rank) {
    state.method = method;
    state.rank = rank;
    explore();
    switchPage("explore", "result");
  }

  const panels = {};
  for (const [key, meta] of Object.entries(methods)) {
    const panel = document.createElement("article");
    panel.className = "method";
    panel.innerHTML =
      "<h3>" + meta.title + "</h3><p>" + meta.description + '</p><div class="rows"></div>';
    panels[key] = Array.from({ length: 5 }, (_, k) => {
      const button = document.createElement("button");
      button.className = "row";
      button.innerHTML =
        '<span class="rank">' +
        (k + 1) +
        '</span><canvas class="tile" aria-hidden="true"></canvas>' +
        '<span class="resultLabel"><strong></strong><small></small></span><b class="value"></b>';
      button.onclick = () => showResult(key, k);
      panel.lastElementChild.append(button);
      return button;
    });
    $("methods").append(panel);
  }
  function lab() {
    const best = state.hits.D[0];
    $("radius").value = String(state.radius);
    text(
      "labIntro",
      "Reverse the years for the reference square. All " +
        state.count +
        " candidates keep their 2019 to 2022 time order.",
    );
    text("reverseText", state.reverse ? "Restore forward order" : "Reverse the years");
    text("labQuery", "Reference · #" + state.query);
    text("timelabel", dateLabel());
    text("labCoordinates", model.coordinates(state.query) + " · " + model.role(state.query));
    text("winner", score(best.value));
    text("winnote", "#" + best.i + " · " + distance(best.i) + " away");
    map.thumb($("referenceTile"), state.query);
    map.thumb($("winnerTile"), best.i);
    const summary =
      best.value <= 0
        ? "No positive direction match."
        : best.value >= 0.9
          ? "The top directions are closely aligned."
          : "The top direction score is positive.";
    $("readout").classList.toggle("warn", best.value <= 0);
    $("summary").innerHTML =
      "<strong>" +
      summary +
      "</strong> " +
      state.overlap +
      " of the five highest direction scores also rank in the five largest changes.";
    if (state.reverse) {
      const forward = model.rank(state.query, false, state.radius).hits.D[0];
      $("summary").append(" Reversing #" + state.query + " changed the top result from #" +
        forward.i + " (" + score(forward.value) + ") to #" + best.i + " (" + score(best.value) +
        "). The largest shift stayed at #" + state.hits.fixed[0].i + ".");
    }
    for (const [key, buttons] of Object.entries(panels)) {
      buttons.forEach((btn, k) => {
        const { i, value } = state.hits[key][k];
        map.thumb(btn.querySelector("canvas"), i);
        btn.querySelector("strong").textContent = "#" + i;
        btn.querySelector("small").textContent = distance(i);
        btn.querySelector("b").textContent = score(value);
        btn.title = "Show #" + i + " on the map · " + model.coordinates(i);
        btn.setAttribute(
          "aria-label",
          methods[key].title +
            ", rank " +
            (k + 1) +
            ", #" +
            i +
            ", " +
            distance(i) +
            ", score " +
            score(value) +
            ". Show on map",
        );
      });
    }
  }
  $("reverse").onclick = () => {
    state.reverse = !state.reverse;
    state.rank = 0;
    search("keep");
  };
  $("radius").onchange = () => {
    state.radius = Number($("radius").value);
    state.rank = 0;
    search("keep");
  };

  function split() {
    const percent = $("split").valueAsNumber;
    for (const b of document.querySelectorAll("[data-split]")) {
      setPressed(b, percent === Number(b.dataset.split));
    }
    $("swipe").style.setProperty("--divider", percent + "%");
    // Don't leave the earlier date sitting on top of later pixels, or vice versa.
    $("leftDate").hidden = percent < 40;
    $("rightDate").hidden = percent > 60;
    $("split").setAttribute("aria-valuetext", percent + "% earlier, " + (100 - percent) + "% later");
  }
  function compare() {
    const id = Number($("chip").value),
      site = model.optical[id];
    const band = $("band").value;
    const role = id === hit().i ? "your selected result" :
      id === state.query ? "your reference square" : "a separate study site";
    text("coverageNote", "Viewing #" + id + ", " + role + ". Only #230 and #236 have paired observations.");
    text("chipLocation", "#" + id + " · " + model.coordinates(id));
    text("dates", site.dates.join(" → "));
    text("scenes", site.scenes.join(" · "));
    text(
      "quality",
      "Failed validation. " +
        site.valid +
        " of 1,024 pixels have shared support. " +
        site.cells +
        " of 256 cells passed coverage (205 required). " +
        site.control +
        " of 16 control pixels qualified (13 required).",
    );
    for (let k = 0; k < 2; k++) {
      const date = site.dates[k];
      text(k === 0 ? "leftDate" : "rightDate", date);
      const ctx = $(k === 0 ? "earlier" : "later").getContext("2d");
      const img = ctx.createImageData(32, 32);
      site[band][k].forEach((n, i) => {
        if (n === null) return;
        // Both dates have one fixed linear transfer. Alpha remains zero for gaps.
        const tone = Math.round((n / 3500) * 255);
        img.data.set([tone, tone, tone, 255], i * 4);
      });
      ctx.putImageData(img, 0, 0);
    }
    split();
  }
  function evidence() {
    const { i, value } = hit();
    text(
      "locationinfo",
      "Area " +
        (state.rank + 1) +
        " · Square #" +
        i +
        " · " +
        model.coordinates(i) +
        ". " +
        methods[state.method].title +
        " score " +
        score(value) +
        ", " +
        distance(i) +
        " from the reference.",
    );
    text(
      "queryInfo",
      queryText() +
        ". " +
        dateLabel() +
        " · " +
        state.count +
        " candidates at least " +
        separation() +
        " away.",
    );
    const selection = state.query + "/" + i;
    if (lastSelection !== selection) {
      $("chip").value = String(opticalID() ?? 230);
      lastSelection = selection;
    }
    compare();
  }
  $("chip").onchange = $("band").onchange = () => { compare(); syncView(); };
  $("split").oninput = () => { split(); syncView(); };
  for (const b of document.querySelectorAll("[data-split]")) {
    b.onclick = () => { $("split").value = b.dataset.split; split(); syncView(); };
  }
  $("inspectChip").onclick = () => {
    const i = Number($("chip").value);
    switchPage("explore");
    choose(i);
  };
  $("export").onclick = () => {
    const locationInfo = (i) => ({
      id: i,
      lonLat: earthData.centers[i],
      rowRole: model.role(i),
      change: model.magnitude(i),
    });
    const record = {
      source:
        "The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.",
      dataset: "Annual v1 via TGE Labs, https://source.coop/tge-labs/aef, accessed 2026-12-17",
      license: "https://creativecommons.org/licenses/by/4.0/",
      processing:
        "Normalized annual vectors, 32 by 32 pixels per square. Change is mean pixel 1 minus cosine.",
      limits:
        "Experimental similarity only. Both optical sites failed. No verified cause or environmental match.",
      reference: locationInfo(state.query),
      referenceYears: dateLabel(),
      candidateYears: [2019, 2022],
      minimumDistanceMetres: state.radius,
      candidateCount: state.count,
      displayedMethod: methods[state.method].title,
      selected: hit().i,
      viewFragment: viewFragment(),
      opticalComparison: {
        square: Number($("chip").value),
        dates: model.optical[$("chip").value].dates,
        band: $("band").value,
        earlierPercent: $("split").valueAsNumber,
        status: "Failed validation",
      },
      rankings: {},
    };
    for (const [key, hits] of Object.entries(state.hits)) {
      record.rankings[methods[key].title] = hits.map(({ i, value }) => ({
        ...locationInfo(i),
        score: value,
        distanceMetres: model.distance(state.query, i),
      }));
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "earthshift-" + state.query + (state.reverse ? "-reverse" : "-forward") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Bureau of Reclamation, Lake Mead at Hoover Dam. Month-end elevations
  // in hundredths of a foot, August 2019 through August 2022 inclusive.
  const lake = [108345, 108300, 108261, 108385, 109049, 109468, 109627, 109859, 109639, 109132, 108707, 108463, 108404, 108321, 108188, 108107, 108372, 108595, 108726, 108439, 107930, 107350, 106877, 106765, 106796, 106768, 106677, 106497, 106639, 106709, 106678, 106149, 105469, 104769, 104302, 104092, 104428];
  const sourceURL = "https://www.usbr.gov/lc/region/g4000/hourly/mead-elv.html";
  const monthName = k => new Intl.DateTimeFormat("en-US", {
    month:"short", year:"numeric", timeZone:"UTC"
  }).format(new Date(Date.UTC(2019, 7+k, 1)));
  const feet = value => (value/100).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
  const drop = lake[0] - lake[36];
  const siteB = model.optical[230];
  const comparisons = [false,true].map(rev => model.rank(480,rev,2000));
  const first = comparisons[0].hits.D[0], opposite = comparisons[1].hits.D[0];
  const topScore = score(model.magnitude(230));
  const correctlyPinned = siteB && siteB.control === 12 && !model.optical[166] &&
    first.i === 598 && opposite.i === 166 && opposite.value < 0 && topScore === "0.5330" &&
    comparisons.every(r => r.count === 871 && r.hits.fixed[0].i === 230 && r.hits.fixed[1].i === 166);
  const questions = [
    {
      name: "The shoreline", id:230, key:0,
      title:"Which caption would you publish?",
      lead:"Square #230 has the highest change score (" + topScore + ") of 992 areas. Check the lake record and choose the claim the evidence supports.",
      options:[
        "The lake level was lower at the end of August 2022 than at the end of August 2019.",
        "The orange square changed from open water to dry land.",
        "The score means 53.3% of the square lost water."
      ],
      headline:"The lake fell. What happened here is still open.",
      fact:"The level at Hoover Dam fell " + feet(drop) + " ft (" + (drop*0.003048).toFixed(2) +
        " m) between the two August readings, from " + feet(lake[0]) + " to " + feet(lake[36]) + " ft.",
      reason:"Only " + siteB.control + " of 16 pixels in the area set aside to check the images were usable. We needed 13. The score measures a signal change, so it cannot tell us how much land dried out.",
      check:"Inspect images for #230", next:"Check another square"
    },
    {
      name:"The location", id:166, key:2,
      title:"Can we use the other square’s images?",
      lead:"Square #166 is " + model.distance(230,166).toFixed(0) + " m from #230, along the same bright band. Which statement can you defend?",
      options:[
        "The images from #230 prove that #166 dried out too.",
        "The lack of images for #166 means nothing changed there.",
        "The signal changed at #166. Its cause still needs local evidence."
      ],
      headline:"Nearby evidence belongs to a different place.",
      fact:"Square #166 scored " + score(model.magnitude(166)) + " for change. Only #230 and #236 have paired optical images in this study, and both failed quality checks.",
      reason:"A nearby image gives context. To verify this square we would need clear, aligned observations of #166 at both dates. A gap in coverage tells us nothing about the direction of change.",
      check:"Find #166 on the map", next:"Reverse the search"
    },
    {
      name:"The reversal", id:480, key:1,
      title:"Does first place mean a match?",
      lead:"Reverse the years for square #480. The other squares keep their original time order. What does the highest Direction score mean now?",
      options:[
        "The winner proves the same event happened in reverse.",
        "None of the candidates has a positive direction score.",
        "The largest change must be the closest match."
      ],
      headline:"First place can still score below zero.",
      fact:"Going forward, #" + first.i + " leads with " + score(first.value) + ". Reversing the example makes #" + opposite.i + " the highest result at " + score(opposite.value) + " across 871 candidates.",
      reason:"The search compares patterns in satellite readings. A negative score cannot confirm an opposite event. The largest shift by size is still #230, because reversing the example leaves the size ranking alone.",
      check:"See the reversed rankings",next:"Start again"
    }
  ];
  const lesson = {n:1, review:false, selection:null, reversed:false};
  function setLesson(n,review=false) {
    Object.assign(lesson,{n,review,selection:null,reversed:n===3 && review});
    $("month").value = 36;
  }
  const lessonFragment = () => "#lesson=" + lesson.n + (lesson.review ? "&review=1" : "");
  // Reuse the same measured 10 m raster and square coordinates as Explore.
  function drawLessonMap() {
    if ($("investigate").hidden) return;
    const id = lesson.n === 3 ? (lesson.reversed ? opposite.i : first.i) : questions[lesson.n-1].id;
    const {x,y} = model.point(id), scene = $("scene"), target = $("lessonTarget");
    const w=scene.clientWidth, h=scene.clientHeight;
    if (!w || !h) return;
    const canvas=$("lessonRaster"), ctx=canvas.getContext("2d");
    const ratio=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio);
    const available=Math.max(h*.46,$("sceneInset").offsetTop);
    const side=Math.max(w*1.08, h*.91, available*1.4);
    const left=Math.max(w-side, Math.min(0,w*.445-x*side/1024));
    const top=Math.min(h*.19, available*.60-y*side/1024);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.drawImage($("raster"),left,top,side,side);
    const sz=side/32;
    target.style.cssText="width:"+sz+"px;height:"+sz+"px;left:"+(left+x*side/1024-sz/2)+"px;top:"+(top+y*side/1024-sz/2)+"px";
    text("targetNumber","#"+id);
  }
  const ordinate = v => 94-(v-104000)*.0145;
  function makeCurve() {
    const path=lake.map((v,i)=>(i===0?"M":"L")+(600*i/36)+" "+ordinate(v)).join(" ");
    $("curve").innerHTML='<defs><linearGradient id="fall" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#87f5d5" stop-opacity=".34"/><stop offset="1" stop-color="#87f5d5" stop-opacity=".02"/></linearGradient></defs>' +
      '<path d="M0 20H600 M0 55H600 M0 90H600" stroke="#bedadd" stroke-opacity=".23" stroke-dasharray="4 5"/>' +
      '<path d="'+path+' L600 100H0Z" fill="url(#fall)"/><path d="'+path+'" stroke="#88f6ce" stroke-linejoin="round" stroke-width="2.7" vector-effect="non-scaling-stroke" fill="none"/>';
  }
  function readGauge() {
    const i=Number($("month").value), amount=lake[i]-lake[0];
    const reading=monthName(i)+" · "+feet(lake[i])+" ft";
    text("gaugeValue",reading);
    $("month").setAttribute("aria-valuetext",reading);
    $("gaugeDot").style.left=i*100/36+"%";
    $("gaugeDot").style.top=ordinate(lake[i])+"%";
    text("gaugeDiff",amount===0?"Baseline · "+feet(lake[0])+" ft":
      feet(Math.abs(amount))+" ft "+(amount>0?"above":"below")+" Aug 2019");
  }
  $("month").oninput=readGauge;
  $("plot").addEventListener("pointermove", e => {
    if (e.pointerType!=="mouse" || e.buttons) return;
    const rect=$("plot").getBoundingClientRect();
    $("month").value=Math.round((e.clientX-rect.left)*36/rect.width);readGauge();
  });
  function showDirection() {
    const winner=lesson.reversed ? opposite : first;
    setPressed($("turnYears"),lesson.reversed);
    $("turnYears").querySelector("span").textContent=lesson.reversed ? "Restore years":"Reverse years";
    text("turnResult",(lesson.reversed?"2022 → 2019":"2019 → 2022")+"   ·   #"+winner.i+"   ·   "+score(winner.value));
    drawLessonMap();
  }
  $("turnYears").onclick=()=>{
    lesson.reversed=!lesson.reversed;
    showDirection();
    if (!lesson.review) updateLock();
  };
  function updateLock() {
    const locked=lesson.n===3 && !lesson.reversed;
    $("pickHint").textContent=locked?"Choose Reverse years on the map to unlock the answers.":"Choose one answer to check the evidence.";
    $("caseBody").querySelectorAll(".response").forEach(b=>b.disabled=locked);
  }
  function lessonFocus(){
    const head=$("lessonHeading");
    if(head) head.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function present(n){
    setLesson(n);renderLesson();syncView();lessonFocus();
  }
  function inspectCase(){
    Object.assign(state,defaults,{rank:lesson.n===2?1:0,reverse:lesson.n===3,method:lesson.n===3?"D":"fixed"});
    lastSelection=null;
    $("band").value="green";$("split").value=50;
    search("home");map.home();
    switchPage(["evidence","explore","search"][lesson.n-1],"result");
  }
  function renderLesson(){
    const n=lesson.n, item=questions[n-1], wrap=$("caseBody");
    ["waterPanel","pairPanel","directionPanel"].forEach((id,i)=>$(id).hidden=i!==n-1);
    text("caseLabel","0"+n+" / 03   ·   "+item.name);
    $("lessonSteps").replaceChildren();
    questions.forEach((q,i)=>{
      const b=document.createElement("button");b.textContent=i+1;
      b.setAttribute("aria-label","Investigation "+(i+1)+", "+q.name);
      if(i+1===n) b.setAttribute("aria-current","step");
      b.onclick=()=>present(i+1);$("lessonSteps").append(b);
    });
    if(!correctlyPinned){
      wrap.textContent="These exercises require the Lake Mead M3 data. Open Explore to inspect the loaded measurements.";
      return;
    }
    if(!lesson.review){
      wrap.innerHTML='<h2 tabindex="-1" id="lessonHeading"></h2><p class="caseLead"></p><div id="answers" role="group" aria-labelledby="lessonHeading"></div><p id="pickHint"></p>';
      text("lessonHeading",item.title);wrap.querySelector(".caseLead").textContent=item.lead;
      item.options.forEach((option,i)=>{
        const b=document.createElement("button");b.className="response";
        const letter=document.createElement("span");letter.textContent="ABC"[i];
        b.append(letter,document.createTextNode(option));
        b.onclick=()=>{lesson.selection=i;lesson.review=true;renderLesson();syncView();lessonFocus();};
        $("answers").append(b);
      });
      updateLock();
    }else{
      const picked=lesson.selection, right=picked===item.key;
      wrap.innerHTML='<div id="feedback"></div><h2 tabindex="-1" id="lessonHeading"></h2><p class="caseFact"></p><p class="caseReason"></p><button id="inspectCase"></button><button id="nextCase" class="cta"></button><div class="lessonExtras"><button id="retry">Try again</button><button id="saveNotes">Save notes ↓</button></div>';
      text("feedback",(picked===null?"Answer":right?"Correct":"You chose "+"ABC"[picked]+". Best answer")+" · "+"ABC"[item.key]);
      if (picked!==null&&!right) $("feedback").className="rethink";
      text("lessonHeading",item.headline);
      wrap.querySelector(".caseFact").textContent=item.fact;
      wrap.querySelector(".caseReason").textContent=item.reason;
      text("inspectCase",item.check+" →");$("inspectCase").onclick=inspectCase;
      text("nextCase",item.next+" →");$("nextCase").onclick=()=>present(n%3+1);
      $("retry").onclick=()=>present(n);
      $("saveNotes").onclick=downloadNotes;
    }
    if(n===1)readGauge();
    if(n===3)showDirection();
    drawLessonMap();
  }
  $("teacher").onclick=()=>guide("teacher");
  $("classLink").onclick=()=>{
    guide("share");text("guideheading","Share this question");
    $("guidecopy").querySelector("p").textContent="Open investigation "+lesson.n+" without revealing the answer.";
    prepareShare("#lesson="+lesson.n);
    const notes=$("guidecopy").querySelectorAll("p");if(notes.length>2)notes[2].remove();
  };
  function downloadNotes(){
    const lines=["EARTHSHIFT  /  Lake Mead · 2019 and 2022","Teacher answer key", ""];
    questions.forEach((item,i)=>lines.push((i+1)+". "+item.title,"Answer "+"ABC"[item.key]+" · "+item.options[item.key],item.fact,item.reason,""));
    lines.push("Sources",sourceURL,"Bureau of Reclamation, Lake Mead at Hoover Dam, month-end elevation in feet.",
      "The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.",
      "Annual v1 via TGE Labs, normalized and aggregated by EarthShift. https://source.coop/tge-labs/aef",
      "https://creativecommons.org/licenses/by/4.0/","Contains modified Copernicus Sentinel data 2019 and 2022.",
      "Local optical checks failed. No verified event, cause or geographic alignment.","","Month-end elevation (ft)");
    lake.forEach((v,i)=>lines.push(monthName(i)+"  "+feet(v)));
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain;charset=utf-8"}));
    link.download="EarthShift-Lake-Mead-Notes.txt";link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  makeCurve();map.thumb($("tileB"),230);map.thumb($("tileN"),166);
  new ResizeObserver(drawLessonMap).observe($("scene"));

  function switchPage(page, action = "keep") {
    for (const id of ["investigate", "explore", "search", "evidence"]) $(id).hidden = id !== page;
    for (const b of document.querySelectorAll(".navbtn")) {
      if (b.dataset.page === page) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    if (page === "investigate") renderLesson();
    if (page === "explore") map.layout(action);
    if (page === "search") lab();
    if (page === "evidence") evidence();
    syncView();
    window.scrollTo(0, 0);
    document.querySelector('.navbtn[aria-current="page"]').focus({ preventScroll: true });
  }
  document.querySelectorAll("[data-page]").forEach((b) => (b.onclick = () => switchPage(b.dataset.page)));
  function guide(key) {
    const info = {
      share: [
        "Save this view",
        "<p>Reopen the same square, ranking, time order and tab. The map recenters for the new screen.</p>",
      ],
      map: [
        "Read the map",
        '<p>Compare annual satellite signals near Lake Mead.</p><div class="ramp"></div>' +
          "<p><strong>Dark blue</strong> shows small changes. <strong>Yellow, orange and red</strong> show larger shifts. Color cannot identify an event.</p>" +
          "<ol><li>Pick a pin or thumbnail to inspect one 320 m square. Select the map itself to move the reference.</li>" +
          "<li>Use + and − to zoom, then drag to pan. The crosshair fits all squares. The grid hides pin labels so you can select beneath them.</li>" +
          "<li>Focus the map and use arrow keys to move. Keys 1–5 select results, G toggles the grid and 0 fits the region.</li>" +
          "<li>In Search lab, reverse the reference to compare rankings. Evidence shows two dated optical pairs and their quality limits.</li></ol>",
      ],
      rank: [
        "Why these five?",
        "<p>For reference <strong>#" +
          state.query +
          "</strong>, " +
          state.count +
          " squares lie at least " +
          separation() +
          " away. Each square contains 1,024 paired pixels.</p><p>" +
          (fixed()
            ? "Largest change ranks the mean of 1 − cosine similarity across pixels. Higher scores indicate greater change. Reversing the years leaves this list unchanged."
            : methods[state.method].title +
              " ranks cosine similarity between changes in average annual embeddings." +
              (state.method === "mean"
                ? " We subtract a mean shift estimated from the southern six rows."
                : "") +
              " Only the reference follows the selected time order, " +
              dateLabel() +
              ".") +
          "</p><p>Scores are unitless. They do not give the probability of an event. Ties go to the lower square ID.</p>",
      ],
      reference: [
        "The reference square",
        "<p><strong>" +
          queryText() +
          "</strong></p><p>Change score " +
          score(model.magnitude(state.query)) +
          ". The dashed circle excludes centers closer than " +
          separation() +
          ". Distance is measured between square centers.</p>" +
          "<p>Choose any of 992 squares. The grid runs west to east, starting with #0 in the northwest.</p>",
      ],
    };
    if (key === "share" && !$("investigate").hidden) {
      info.share[1] = "<p>This link reopens the " + (lesson.review ? "explanation" : "question") +
        " for investigation " + lesson.n + ". Personal answers stay private.</p>";
    }
    if (key === "map" && !$("investigate").hidden) {
      info.map[1] = '<p>The white outline marks one 320 m square. The map shows changes in annual satellite readings.</p><div class="ramp"></div>' +
      '<p>Dark blue means a smaller change. Warm colors mean a larger change. A color alone cannot identify water loss.</p>' +
      '<p>Choose a caption to see the explanation. Use Explore to inspect any square, Search lab to compare rankings, or Evidence for dated images and data sources.</p>';
    }
    info.teacher = ["Teach with this map",
      "<p>Use Share question to give learners a clean starting point. Ask everyone to choose an answer before reading the explanation.</p>" +
      "<ol><li>Ask what a gauge can tell us about a lake and about one square.</li>" +
      "<li>Check whether a photograph belongs to the place under discussion.</li>" +
      "<li>Reverse the example. Does a first place finish guarantee a positive match?</li></ol>" +
      "<p>Choose Share view on an explanation to send the answer key. Save notes exports all three conclusions and sources. No login or student details are collected.</p>"];
    const [title, body] = info[key];
    text("guideheading", title);
    $("guidecopy").innerHTML = body;
    $("shareBox").hidden = key !== "share";
    if (key === "share") prepareShare();
    $("jump").hidden = key !== "reference";
    $("idInput").value = state.query;
    $("guide").showModal();
    if (key === "reference") $("idInput").focus();
  }
  document.querySelectorAll("[data-guide]").forEach((b) => (b.onclick = () => guide(b.dataset.guide)));
  $("jump").onsubmit = (e) => {
    e.preventDefault();
    const i = $("idInput").valueAsNumber;
    if (!model.valid(i)) return;
    $("guide").close();
    choose(i);
  };
  $("ok").onclick = $("close").onclick = () => $("guide").close();
  $("guide").onclick = (e) => {
    if (e.target !== $("guide")) return;
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      e.target.close();
  };
  // This fragment captures the data selection. Pan and zoom depend on viewport size.
  let lastSelection = null;
  let restoring = false;
  function viewFragment() {
    if (!$("investigate").hidden) return lessonFragment();
    const page = $("evidence").hidden ? ($("search").hidden ? "explore" : "search") : "evidence";
    const params = new URLSearchParams({
      q: state.query, method: state.method, rev: Number(state.reverse),
      radius: state.radius, rank: state.rank + 1, view: page
    });
    if (page === "evidence") {
      params.set("site", $("chip").value);
      params.set("band", $("band").value);
      params.set("split", $("split").value);
    }
    return "#" + params;
  }
  function syncView() {
    if (restoring) return;
    const next = viewFragment();
    if (location.hash === next) return;
    // Sandboxed local previews may prevent history updates. Sharing still works.
    try { history.replaceState(null, "", next); } catch { /* Local file restrictions */ }
  }
  function parseView(hash) {
    if (!hash || hash.length > 240) return null;
    const p = new URLSearchParams(hash.slice(1));
    const keys = ["q", "method", "rev", "radius", "rank", "view", "site", "band", "split"];
    for (const key of p.keys()) if (!keys.includes(key) || p.getAll(key).length !== 1) return null;
    const q = p.get("q"), method = p.get("method") ?? "fixed", page = p.get("view") ?? "explore";
    if (!/^(0|[1-9][0-9]{0,2})$/.test(q) || !model.valid(Number(q)) ||
        !["D","mean","fixed"].includes(method) || !["explore","search","evidence"].includes(page)) return null;
    const rev = p.get("rev") ?? "0", radius = p.get("radius") ?? "2000", rank = p.get("rank") ?? "1";
    if (!["0","1"].includes(rev) || !["960","2000"].includes(radius) || !/^[1-5]$/.test(rank)) return null;
    const site = p.get("site"), band = p.get("band") ?? "green", divider = p.get("split") ?? "50";
    if (site !== null && !["230", "236"].includes(site)) return null;
    if (!["green","nir"].includes(band) || !/^(0|[1-9][0-9]?|100)$/.test(divider)) return null;
    return { values: { query: Number(q), method, reverse: rev === "1", radius: Number(radius),
      rank: Number(rank) - 1 }, page, site, band, divider };
  }
  function restoreView() {
    const route = /^#lesson=([123])(&review=1)?$/.exec(location.hash);
    const saved = parseView(location.hash);
    const page = route || !location.hash ? "investigate" : (saved?.page ?? "explore");
    setLesson(route ? Number(route[1]) : 1, Boolean(route?.[2]));
    restoring = true;
    lastSelection = null;
    Object.assign(state, saved?.values ?? defaults);
    $("band").value = saved?.band ?? "green";
    $("split").value = saved?.divider ?? "50";
    if ($("guide").open) $("guide").close();
    search("home");
    map.home();
    if (page !== "explore" || $("explore").hidden) switchPage(page, "result");
    if (page === "evidence" && saved?.site) {
      $("chip").value = saved.site;
      compare();
    }
    map.layout("result");
    restoring = false;
    syncView();
  }
  function prepareShare(fragment = viewFragment()) {
    const file = location.protocol === "file:";
    const url = new URL(location.href);
    url.search = "";
    url.hash = fragment;
    $("shareUrl").value = file ? url.hash : url.href;
    text("shareLabel", file ? "View fragment" : "View link");
    text("copyUrl", file ? "Copy fragment" : "Copy link");
    text("copyState", "");
    if (file || ["127.0.0.1","localhost","[::1]"].includes(location.hostname)) {
      const p = document.createElement("p");
      p.textContent = file ? "Local file. Paste this fragment after the filename in the address bar." :
        "Local preview. This link works only while this server is running on your device.";
      $("guidecopy").append(p);
    }
  }
  $("shareUrl").onclick = (event) => event.target.select();
  $("copyUrl").onclick = async () => {
    const field = $("shareUrl");
    try {
      await navigator.clipboard.writeText(field.value);
      text("copyState", "Copied.");
    } catch {
      field.focus();
      field.select();
      text("copyState", "Select Copy from your device menu or press Ctrl+C or ⌘C.");
    }
  };
  window.addEventListener("hashchange", restoreView);
  restoreView();

  document.body.dataset.ready = "true";
}
try {
  startExplorer();
} catch (error) {
  document.getElementById("loadError").hidden = false;
  document.querySelector("main").hidden = true;
  throw error;
}
