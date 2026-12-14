// tree_js_core.js (V3.7 — Lossless port of @casmo/tree.js@0.9.0 pure-JS core + all 29 species)
// Migrated verbatim from user's tree-js-web-dual.zip (zero three/webgpu dependencies).
(function (global) {
  'use strict';

  // === [1/5] profile-UIVCuFGN.js ===
// src/definition/types.ts
/**
* Tree Definition schema (see GLOSSARY.md). Plain JSON: it is what the Tree Editor exports
* and what `createTree` consumes. Every field is documented with its unit and allowed range;
* the runtime rules live in `schema.ts` and the defaults in `defaults.ts`.
*
* Conventions: lengths in metres (scene units), angles in degrees, colours as `#rrggbb`,
* "fraction" fields are 0..1. Fields named `*Variation` are Seed ranges: the Seed picks a
* value within ± that fraction of the base value.
*/
/**
* Current Tree Definition schema version. Bump it, and add a migration in `migrations.ts`,
* whenever the format changes or a generator change would alter existing trees (ADR 0003).
*/
var CURRENT_SCHEMA_VERSION = 3;
/** All Twist Styles. */
var TWIST_STYLES = ["snake", "corkscrew"];
/** All Spins. */
var SPINS = [
	"random",
	"clockwise",
	"counterclockwise"
];
/** Maximum number of branching levels below the trunk. */
var MAX_BRANCH_LEVELS = 4;
/** Most Tip Branches a branch level can grow on each parent. */
var MAX_TIP_BRANCHES = 4;
/** The Tip Branches of a branch level whose `tipBranches` is absent, on every level (ADR 0021). */
var DEFAULT_TIP_BRANCHES = 1;
/** The Tip Branches of a branch `level`: its `tipBranches`, or when absent 1 on every level (ADR 0021). */
function tipBranchesOf(level) {
	return level.tipBranches ?? DEFAULT_TIP_BRANCHES;
}
/** All Leaf Types. */
var LEAF_TYPES = [
	"broad",
	"lobed",
	"palmate",
	"compound",
	"needle",
	"scale"
];
/** All Bark Types. */
var BARK_TYPES = [
	"furrowed",
	"smooth",
	"papery",
	"fibrous",
	"plated"
];
/** Leaf Masses of a `shape: 'mass'` crown without `leaves.masses`. */
var DEFAULT_LEAF_MASSES = 8;
/** Leaf Start of a Definition without `leaves.growthStart`. */
var DEFAULT_LEAF_GROWTH_START = .1;
/** Every Fruit Type. */
var FRUIT_TYPES = [
	"round",
	"pear",
	"nut",
	"cone",
	"berry"
];
/** Every shading model the schema accepts (each Style draws with one of them). */
var SHADINGS = [
	"standard",
	"flat",
	"toon",
	"painted",
	"whimsical",
	"enchanted",
	"stylized-painted"
];
/** Whether a shading model is drawn with the painted look (`painted` and `stylized-painted`). */
var isPaintedShading = (shading) => shading === "painted" || shading === "stylized-painted";
/** The strongest Inner Glow a Definition (and `tree.innerGlow`) accepts, for leaves and bark veins alike. */
var MAX_INNER_GLOW = 4;
// src/definition/defaults.ts
/** Defaults for one branching level; fills fields missing from a partial `branches[i]`. */
var DEFAULT_BRANCH_LEVEL = {
	count: 6,
	start: .35,
	end: .95,
	angle: 45,
	angleVariation: .2,
	spiral: 137.5,
	length: .5,
	lengthVariation: .2,
	radius: .6,
	taper: .3,
	sides: 6,
	sections: 5,
	bend: .1,
	gravity: .1
};
/** Defaults for the fields of a `fruit` block (a Definition has no Fruit unless it has the block). */
var DEFAULT_FRUIT = {
	type: "round",
	count: 2,
	size: .12,
	sizeVariation: .2,
	hang: .7
};
/** Defaults for the fields of a `roots` block (a Definition has no Roots unless it has the block). */
var DEFAULT_ROOTS = {
	count: 5,
	length: .25,
	lengthVariation: .3,
	radius: .35,
	angle: 12,
	bend: .3
};
/** Defaults for the fields of a `materials.bark.groundTint` block (no Ground Tint unless it has the block). */
var DEFAULT_GROUND_TINT = {
	color: "#3f4a2a",
	height: .5,
	strength: .6
};
/** Defaults for the fields of a partial `materials.leaf.translucency` block (no Leaf Translucency unless it has the block). */
var DEFAULT_TRANSLUCENCY = {
	strength: .5,
	edge: .5,
	ambient: .3
};
/** Defaults for the fields of a partial `materials.occlusion` block (no Structural Occlusion unless it has the block). */
var DEFAULT_OCCLUSION = { strength: .7 };
/** Defaults for the fields of a partial `materials.innerGlow` block (no Inner Glow unless it has the block). */
var DEFAULT_INNER_GLOW = {
	leaf: 1,
	veins: 1
};
/** Fruit amount when the Season Profile has no `fruit` track: all Fruit at full size all year. */
var DEFAULT_FRUIT_AMOUNT = [{
	t: 0,
	value: 1
}];
/** Fruit colour when the Season Profile has no `fruitColor` track. */
var DEFAULT_FRUIT_COLOR = [{
	t: 0,
	value: "#b8322a"
}];
/**
* The documented defaults: a small broadleaf tree with two branching levels.
* Anything a Definition leaves out is taken from here.
*/
var DEFAULT_DEFINITION = {
	schemaVersion: 3,
	name: "",
	trunk: {
		length: 4,
		radius: .25,
		taper: .4,
		sides: 8,
		sections: 8,
		lengthVariation: .15,
		bend: .08
	},
	branches: [{ ...DEFAULT_BRANCH_LEVEL }, {
		...DEFAULT_BRANCH_LEVEL,
		count: 4,
		start: .2,
		angle: 40,
		length: .45,
		sides: 4,
		sections: 3
	}],
	leaves: {
		count: 8,
		shape: "card",
		size: .25,
		sizeVariation: .2,
		start: .3,
		angle: 40
	},
	materials: {
		shading: "standard",
		bark: {
			color: "#6b4a2b",
			roughness: .9,
			map: null,
			normalMap: null
		},
		leaf: {
			roughness: .7,
			map: null,
			alphaTest: .5
		}
	},
	season: {
		leafColor: [
			{
				t: 0,
				value: "#8bc34a"
			},
			{
				t: .25,
				value: "#3e7d2b"
			},
			{
				t: .5,
				value: "#3e7d2b"
			},
			{
				t: .62,
				value: "#d8892b"
			},
			{
				t: .72,
				value: "#a0401f"
			}
		],
		leafCoverage: [
			{
				t: 0,
				value: .3
			},
			{
				t: .1,
				value: 1
			},
			{
				t: .62,
				value: 1
			},
			{
				t: .75,
				value: 0
			},
			{
				t: .97,
				value: 0
			},
			{
				t: 1,
				value: .3
			}
		],
		blossom: [{
			t: 0,
			value: 0
		}],
		blossomColor: "#f7c6d9"
	},
	wind: {
		trunk: .2,
		branches: .5,
		leaves: .8,
		frequency: 1
	},
	variation: {
		color: .1,
		growth: .1,
		season: .05
	},
	sculpts: []
};
// src/random/index.ts
/**
* Random: the only source of randomness in tree.js.
*
* Determinism contract: the same Seed gives the same numbers on every machine
* and across releases within a major version. `Math.random` is never used
* (enforced by ESLint). Everything here is plain 32-bit integer math.
*/
var FNV_OFFSET = 2166136261;
var FNV_PRIME = 16777619;
/** FNV-1a 32-bit hash of a string (UTF-16 code units, low byte then high byte). */
function hashString(input) {
	let h = FNV_OFFSET;
	for (let i = 0; i < input.length; i++) {
		const c = input.charCodeAt(i);
		h ^= c & 255;
		h = Math.imul(h, FNV_PRIME);
		if (c > 255) {
			h ^= c >>> 8;
			h = Math.imul(h, FNV_PRIME);
		}
	}
	return h >>> 0;
}
/** FNV-1a 32-bit hash over raw bytes; `h` continues a previous hash. */
function hashBytes(bytes, h = FNV_OFFSET) {
	for (let i = 0; i < bytes.length; i++) {
		h ^= bytes[i];
		h = Math.imul(h, FNV_PRIME);
	}
	return h >>> 0;
}
/** Mixes any number of 32-bit values into one well-distributed 32-bit hash. */
function hashCombine(...values) {
	let h = FNV_OFFSET;
	for (const v of values) {
		h = Math.imul(h ^ v >>> 0, FNV_PRIME);
		h = fmix32(h);
	}
	return h >>> 0;
}
/** Scratch for {@link seedToUint32} (called for every branch, leaf and Fruit): no allocation per call. */
var SEED_VIEW = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
/** Converts any finite number (including fractions and negatives) to a 32-bit seed. */
function seedToUint32(seed) {
	if (!Number.isFinite(seed)) throw new TypeError(`Seed must be a finite number, got ${seed}`);
	SEED_VIEW.setFloat64(0, seed, true);
	return hashCombine(SEED_VIEW.getUint32(0, true), SEED_VIEW.getUint32(4, true));
}
function fmix32(h) {
	h ^= h >>> 16;
	h = Math.imul(h, 2246822507);
	h ^= h >>> 13;
	h = Math.imul(h, 3266489909);
	h ^= h >>> 16;
	return h >>> 0;
}
/** Seeded PRNG (mulberry32). */
function createRandom(seed) {
	return fromState(seedToUint32(seed));
}
function fromState(origin) {
	let state = origin;
	const next = () => {
		state = state + 1831565813 >>> 0;
		let t = state;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
	return {
		next,
		range: (min, max) => min + (max - min) * next(),
		int: (min, max) => min + Math.floor(next() * (max - min + 1)),
		fork: (key) => fromState(hashCombine(origin, typeof key === "number" ? seedToUint32(key) : hashString(key)))
	};
}
/**
* A stable 0..1 (exclusive) number from a Seed and a key (a branch path, leaf id, purpose...).
* It makes no stream draws (ADR 0003), so it never shifts or is shifted by other random numbers.
*/
function seedRandom(seed, key) {
	return hashCombine(seedToUint32(seed), hashString(key)) / 4294967296;
}
// src/math/index.ts
/**
* Deterministic maths: the same bits on every machine and JavaScript engine.
*
* ECMAScript leaves `Math.sin`, `Math.cos`, `Math.exp`, `Math.log`, `Math.pow`, `Math.hypot`, `**`
* and friends "implementation-approximated", so engines (and engine versions) may differ in the
* last bit, which would change a Seed's tree. Everything here is built from `+ - * /`,
* `Math.sqrt`, `Math.round`/`Math.floor` and exact bit manipulation, which IEEE 754 and the spec
* pin down exactly. The algorithms are those of fdlibm (sun.com, 1993), accurate to about 1 ulp.
* ESLint forbids the platform functions in the code that feeds generated geometry and hashes.
*/
var bits = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
/** 2^k as an exact double, for -1022 <= k <= 1023. */
function powerOfTwo(k) {
	bits.setUint32(0, k + 1023 << 20);
	bits.setUint32(4, 0);
	return bits.getFloat64(0);
}
var PIO2_1 = 1.5707963267341256;
var PIO2_2 = 6077100506303966e-26;
var PIO2_3 = 20222662487111665e-37;
var INV_PIO2 = .6366197723675814;
var S1 = -.16666666666666632;
var S2 = .00833333333332249;
var S3 = -.0001984126982985795;
var S4 = 27557313707070068e-22;
var S5 = -2.5050760253406863e-8;
var S6 = 158969099521155e-24;
var C1 = .0416666666666666;
var C2 = -.001388888888887411;
var C3 = 2480158728947673e-20;
var C4 = -2.7557314351390663e-7;
var C5 = 2.087572321298175e-9;
var C6 = -11359647557788195e-27;
/** sin on |x| <= π/4. */
function kernelSin(x) {
	const z = x * x;
	const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
	return x + z * x * (S1 + z * r);
}
/** cos on |x| <= π/4. */
function kernelCos(x) {
	const z = x * x;
	const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
	const hz = .5 * z;
	const w = 1 - hz;
	return w + (1 - w - hz + z * r);
}
/** `x` reduced to |r| <= ~π/4, and the quadrant (0..3) it came from. Accurate for |x| < 2^20 · π/2. */
function reduce(x) {
	if (Math.abs(x) <= Math.PI / 4) return [x, 0];
	const n = Math.round(x * INV_PIO2);
	return [x - n * PIO2_1 - n * PIO2_2 - n * PIO2_3, (n % 4 + 4) % 4];
}
/** Deterministic `Math.sin`. */
function sin(x) {
	if (!Number.isFinite(x)) return NaN;
	if (x === 0) return x;
	const [r, q] = reduce(x);
	return q === 0 ? kernelSin(r) : q === 1 ? kernelCos(r) : q === 2 ? -kernelSin(r) : -kernelCos(r);
}
/** Deterministic `Math.cos`. */
function cos(x) {
	if (!Number.isFinite(x)) return NaN;
	const [r, q] = reduce(x);
	return q === 0 ? kernelCos(r) : q === 1 ? -kernelSin(r) : q === 2 ? -kernelCos(r) : kernelSin(r);
}
var LN2_HI = .6931471803691238;
var LN2_LO = 19082149292705877e-26;
var INV_LN2 = 1.4426950408889634;
var P1 = .16666666666666602;
var P2 = -.0027777777777015593;
var P3 = 6613756321437934e-20;
var P4 = -16533902205465252e-22;
var P5 = 4.1381367970572385e-8;
/** Deterministic `Math.exp`. */
function exp(x) {
	if (Number.isNaN(x)) return NaN;
	if (x > 709.782712893384) return Number.POSITIVE_INFINITY;
	if (x < -745.1332191019411) return 0;
	if (x === 0) return 1;
	const k = Math.round(x * INV_LN2);
	const hi = x - k * LN2_HI;
	const lo = k * LN2_LO;
	const r = hi - lo;
	const t = r * r;
	const c = r - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
	const y = 1 - (lo - r * c / (2 - c) - hi);
	if (k >= -1021) return k === 1024 ? y * 2 * powerOfTwo(1023) : y * powerOfTwo(k);
	return y * powerOfTwo(k + 1e3) * powerOfTwo(-1e3);
}
var LG1 = .6666666666666735;
var LG2 = .3999999999940942;
var LG3 = .2857142874366239;
var LG4 = .22222198432149784;
var LG5 = .1818357216161805;
var LG6 = .15313837699209373;
var LG7 = .14798198605116586;
var TWO54 = 0x40000000000000;
/** Deterministic `Math.log` (natural logarithm). */
function log(x) {
	if (Number.isNaN(x) || x < 0) return NaN;
	if (x === 0) return Number.NEGATIVE_INFINITY;
	if (x === Number.POSITIVE_INFINITY) return x;
	let k = 0;
	if (x < 22250738585072014e-324) {
		x *= TWO54;
		k = -54;
	}
	bits.setFloat64(0, x);
	let high = bits.getUint32(0);
	k += (high >>> 20) - 1023;
	high &= 1048575;
	const i = high + 614244 & 1048576;
	bits.setUint32(0, high | i ^ 1072693248);
	k += i >>> 20;
	const f = bits.getFloat64(0) - 1;
	const s = f / (2 + f);
	const z = s * s;
	const w = z * z;
	const r = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7))) + w * (LG2 + w * (LG4 + w * LG6));
	const hfsq = .5 * f * f;
	return k * LN2_HI - (hfsq - (s * (hfsq + r) + k * LN2_LO) - f);
}
/** Deterministic `Math.pow` (`x ** y`), for the finite values the library uses. */
function pow(x, y) {
	if (y === 0) return 1;
	if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
	if (x === 1) return 1;
	if (x === 0) return y > 0 ? 0 : Number.POSITIVE_INFINITY;
	if (x < 0) {
		if (!Number.isInteger(y)) return NaN;
		const p = exp(y * log(-x));
		return y % 2 === 0 ? p : -p;
	}
	return exp(y * log(x));
}
/** Deterministic `Math.hypot` of a 3-vector. */
function hypot3(x, y, z) {
	return Math.sqrt(x * x + y * y + z * z);
}
/** Smoothstep from `edge0` to `edge1` (0 below, 1 above, smooth between), as in GLSL. */
function smoothstep(edge0, edge1, x) {
	const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
	return t * t * (3 - 2 * t);
}
// src/season/profile.ts
/** Smallest keyframe span used as a divisor (two keys at the same `t` make a step). */
var KEYFRAME_EPSILON = 1e-5;
/** Interpolation weight of the segment `t0..t1` at `s` (0 before, 1 after). */
function segmentWeight(s, t0, t1) {
	return Math.min(Math.max((s - t0) / Math.max(t1 - t0, KEYFRAME_EPSILON), 0), 1);
}
function mixValue(a, b, f) {
	if (typeof a === "number") return a + (b - a) * f;
	return a.map((x, i) => x + (b[i] - x) * f);
}
/**
* Samples a keyframe track at Season `s`: linear between keys, holding the first value
* before the first key and the last value after the last one. Computed as a chain of
* mixes (one per segment), the same chain the shader runs.
*/
function sampleTrack(track, s) {
	let out = track[0].value;
	for (let i = 0; i < track.length - 1; i++) out = mixValue(out, track[i + 1].value, segmentWeight(s, track[i].t, track[i + 1].t));
	return out;
}
/** Brings any Season into 0..1: values inside 0..1 (including 1, the last day of winter) are kept, others wrap around the year. */
function wrapSeason(s) {
	return s >= 0 && s <= 1 ? s : s - Math.floor(s);
}
/** sRGB transfer curve -> linear, per channel (as three.js `SRGBToLinear`). */
function srgbToLinear(c) {
	return c < .04045 ? c * .0773993808 : pow(c * .9478672986 + .0521327014, 2.4);
}
/** `#rrggbb` -> linear RGB. */
function hexToLinear(hex) {
	const n = parseInt(hex.slice(1), 16);
	return [
		srgbToLinear((n >> 16 & 255) / 255),
		srgbToLinear((n >> 8 & 255) / 255),
		srgbToLinear((n & 255) / 255)
	];
}
/** A Season Profile's Fruit tracks, with the defaults for absent ones. */
function fruitTracks(profile) {
	return {
		fruit: profile.fruit ?? DEFAULT_FRUIT_AMOUNT,
		fruitColor: profile.fruitColor ?? DEFAULT_FRUIT_COLOR
	};
}
/**
* Evaluates the Season Profile at `season`, shifted by `shift` (a Seed's timing offset,
* see {@link seasonShift}) and wrapped around the year.
*/
function evaluateSeason(profile, season, shift = 0) {
	const s = wrapSeason(season + shift);
	return {
		season: s,
		leafColor: sampleTrack(profile.leafColor.map((k) => ({
			t: k.t,
			value: hexToLinear(k.value)
		})), s),
		leafCoverage: sampleTrack(profile.leafCoverage, s),
		blossom: sampleTrack(profile.blossom, s),
		blossomColor: hexToLinear(profile.blossomColor),
		fruit: sampleTrack(fruitTracks(profile).fruit, s),
		fruitColor: sampleTrack(fruitTracks(profile).fruitColor.map((k) => ({
			t: k.t,
			value: hexToLinear(k.value)
		})), s)
	};
}
/** The {@link PartSeason} of vertex `vertex` in `aSeason` attribute data (3 floats per vertex). */
function partSeasonAt(aSeason, vertex) {
	return {
		shift: aSeason[vertex * 3],
		coverageRank: aSeason[vertex * 3 + 1],
		blossomRank: aSeason[vertex * 3 + 2]
	};
}
/**
* A Seed's Season timing shift for the whole tree: within ± half of `variation.season`.
* Per-leaf jitter ({@link leafSeasonAttribute}) takes the other half, so a leaf stays within the range.
*/
function seasonShift(seed, variation) {
	return (seedRandom(seed, "season") * 2 - 1) * (variation.season / 2);
}
/** The Season timing (`aSeason` attribute) of one leaf; see {@link PartSeason}. */
function leafSeasonAttribute(seed, variation, leafId) {
	const jitter = (seedRandom(seed, `${leafId}#season`) * 2 - 1) * (variation.season / 2);
	return {
		shift: seasonShift(seed, variation) + jitter,
		coverageRank: seedRandom(seed, `${leafId}#coverage`),
		blossomRank: seedRandom(seed, `${leafId}#blossom`)
	};
}
/** The Season timing (`aSeason` attribute) of one Fruit: like a leaf's, with the Fruit's rank as `coverageRank`. */
function fruitSeasonAttribute(seed, variation, fruitId) {
	const jitter = (seedRandom(seed, `fruit/${fruitId}#season`) * 2 - 1) * (variation.season / 2);
	return {
		shift: seasonShift(seed, variation) + jitter,
		coverageRank: seedRandom(seed, `fruit/${fruitId}#rank`),
		blossomRank: 0
	};
}
/** `aSeason` for wood vertices: the tree's timing shift, no ranks. */
function woodSeasonAttribute(seed, variation) {
	return {
		shift: seasonShift(seed, variation),
		coverageRank: 0,
		blossomRank: 0
	};
}
/**
* Evaluates one leaf from its Season timing (`aSeason` attribute, see {@link partSeasonAt}): the
* exact CPU twin of the leaf shader (see `createSeasonNodes`). Use it to bake a tree at a Season.
*/
function leafSeason(profile, season, part) {
	const state = evaluateSeason(profile, season, part.shift);
	const blossom = state.blossom > part.blossomRank;
	return {
		visible: blossom || state.leafCoverage > part.coverageRank,
		blossom,
		color: blossom ? state.blossomColor : state.leafColor
	};
}
/**
* Evaluates one Fruit from its Season timing (`aSeason` of the fruit mesh: shift, the Fruit's
* rank as `coverageRank`): the exact CPU twin of the Fruit shader (see `createFruitSeasonNodes`).
* A Fruit shows while the Fruit amount is above its rank, scaled about its attachment point by the amount.
*/
function fruitSeason(profile, season, part) {
	const state = evaluateSeason(profile, season, part.shift);
	const visible = state.fruit > part.coverageRank;
	return {
		visible,
		scale: visible ? state.fruit : 0,
		color: state.fruitColor
	};
}


  const smoothstep$1 = smoothstep;

  // === [2/5] profiles-BAiyeFlh.js ===
// src/season/profiles.ts
/**
* Ready-made Season Profiles for the Styles (Season: 0 spring, 0.25 summer, 0.5 autumn,
* 0.75 winter, 1 last day of winter).
* - `deciduous`: broadleaf; fresh green in spring, deep green in summer, orange and red in
*   autumn while the leaves fall, bare in winter, buds return at the very end of winter.
* - `evergreen`: conifer; full all year, only darkens a little in winter.
*/
var SEASON_PROFILES = {
	deciduous: {
		leafColor: [
			{
				t: 0,
				value: "#8bc34a"
			},
			{
				t: .2,
				value: "#3e7d2b"
			},
			{
				t: .5,
				value: "#3e7d2b"
			},
			{
				t: .58,
				value: "#d8892b"
			},
			{
				t: .68,
				value: "#a0401f"
			},
			{
				t: .97,
				value: "#a0401f"
			},
			{
				t: 1,
				value: "#8bc34a"
			}
		],
		leafCoverage: [
			{
				t: 0,
				value: .4
			},
			{
				t: .08,
				value: 1
			},
			{
				t: .6,
				value: 1
			},
			{
				t: .74,
				value: 0
			},
			{
				t: .96,
				value: 0
			},
			{
				t: 1,
				value: .4
			}
		],
		blossom: [{
			t: 0,
			value: 0
		}],
		blossomColor: "#f7c6d9"
	},
	evergreen: {
		leafColor: [
			{
				t: 0,
				value: "#3f7a35"
			},
			{
				t: .25,
				value: "#2f6a2e"
			},
			{
				t: .55,
				value: "#2f6a2e"
			},
			{
				t: .75,
				value: "#26502b"
			},
			{
				t: .92,
				value: "#26502b"
			},
			{
				t: 1,
				value: "#3f7a35"
			}
		],
		leafCoverage: [{
			t: 0,
			value: 1
		}],
		blossom: [{
			t: 0,
			value: 0
		}],
		blossomColor: "#f7c6d9"
	}
};



  // === [3/5] names-Dl6QcmZv.js ===
// src/definition/crown-shape.ts
/** The cone's shortest branches, as a fraction of the level's declared length. */
var MIN_CONE = .1;
/**
* The conifer cone as a Crown Shape length curve for a branch level starting at `start`: full length
* at `start`, shrinking linearly to a tenth of it near the trunk tip, never below a tenth (the v2
* generator's `max(0.1, (1 - t) / (1 - start))`). Written by the v2 -> v3 migration and used by every
* Style's own conifer.
*/
function coneCurve(start) {
	return [
		{
			t: start,
			value: 1
		},
		{
			t: .9 + MIN_CONE * start,
			value: MIN_CONE
		},
		{
			t: 1,
			value: MIN_CONE
		}
	];
}
// src/definition/migrations.ts
/**
* Schema migrations. `MIGRATIONS[n]` turns a raw (unvalidated) schemaVersion `n` object into
* a raw schemaVersion `n + 1` object. Migrations run in order before defaults and validation,
* so they only need to move/rename what changed; missing fields are defaulted afterwards.
*
* To change the format: bump CURRENT_SCHEMA_VERSION, add `MIGRATIONS[old]`, and add a
* fixture in test/fixtures/definition-v<old>.json with a test.
*/
var MIGRATIONS = {
	/**
	* v1 -> v2: `bark` moved into `materials.bark`; branches, leaves, Season Profile, Wind,
	* variation and sculpts were added. A v1 tree was a bare trunk, so it keeps no branches
	* and no leaves (same tree as before).
	*/
	1: (input) => {
		const { bark, ...rest } = input;
		return {
			...rest,
			schemaVersion: 2,
			branches: [],
			leaves: { count: 0 },
			...bark === void 0 ? {} : { materials: { bark } }
		};
	},
	/**
	* v2 -> v3: `form` is removed (ADR 0004). A conifer's cone becomes a Crown Shape length curve on
	* the first branch level (identical tree); a broadleaf just drops `form`. Unknown `form` values are
	* kept so validation reports them.
	*/
	2: (input) => {
		const { form, ...rest } = input;
		const out = {
			...rest,
			schemaVersion: 3
		};
		if (form !== void 0 && form !== "broadleaf" && form !== "conifer") out.form = form;
		if (form !== "conifer") return out;
		const branches = Array.isArray(rest.branches) ? rest.branches : DEFAULT_DEFINITION.branches.map((b) => ({ ...b }));
		if (branches.length === 0) return out;
		const [first, ...deeper] = branches;
		if (typeof first !== "object" || first === null || Array.isArray(first)) return out;
		const level = first;
		const start = typeof level.start === "number" ? level.start : DEFAULT_BRANCH_LEVEL.start;
		return {
			...out,
			branches: [{
				...level,
				lengthProfile: coneCurve(start)
			}, ...deeper]
		};
	}
};
// src/definition/schema.ts
/** Thrown for an invalid Tree Definition; `field` is the path of the bad field, e.g. `branches[1].angle`. */
var TreeDefinitionError = class extends Error {
	field;
	constructor(field, message) {
		super(`Invalid Tree Definition: ${field} ${message}`);
		this.name = "TreeDefinitionError";
		this.field = field;
	}
};
var ROOT = "(root)";
var join = (path, key) => path === ROOT ? key : `${path}.${key}`;
var show = (v) => v === void 0 ? "undefined" : JSON.stringify(v);
function isObject(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
/** Leaf schema from a predicate; `undefined` takes the fallback, or is reported missing. */
function leaf(expected, ok) {
	return (value, fallback, path) => {
		const v = value === void 0 ? fallback : value;
		if (v === void 0) throw new TreeDefinitionError(path, "is missing");
		if (!ok(v)) throw new TreeDefinitionError(path, `must be ${expected}, got ${show(v)}`);
		return Array.isArray(v) ? [...v] : v;
	};
}
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
var range = (min, max) => leaf(`a number from ${min} to ${max}`, (v) => isNum(v) && v >= min && v <= max);
var unit = range(0, 1);
var nonNegative = leaf("a number >= 0", (v) => isNum(v) && v >= 0);
var positive = leaf("a number > 0", (v) => isNum(v) && v > 0);
var finite = leaf("a finite number", isNum);
var intAtLeast = (min) => leaf(`an integer >= ${min}`, (v) => Number.isInteger(v) && v >= min);
var intRange = (min, max) => leaf(`an integer from ${min} to ${max}`, (v) => Number.isInteger(v) && v >= min && v <= max);
/** Faces around a Fruit or a Root (its polygon detail). */
var partSides = intRange(3, 16);
var hexColor = leaf("a colour like \"#6b4a2b\"", (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v));
var text = leaf("a string", (v) => typeof v === "string");
var bool = leaf("true or false", (v) => typeof v === "boolean");
var url = leaf("a URL string or null", (v) => v === null || typeof v === "string" && v.length > 0);
var vec3 = leaf("[x, y, z] numbers", (v) => Array.isArray(v) && v.length === 3 && v.every(isNum));
var oneOf = (...values) => leaf(`one of ${values.map((x) => `"${x}"`).join(", ")}`, (v) => values.includes(v));
var literal = (expected) => leaf(String(expected), (v) => v === expected);
/** An optional field: absent (undefined) stays absent, anything else must match `schema`. */
function optional(schema) {
	return (value, fallback, path) => value === void 0 && fallback === void 0 ? void 0 : schema(value, fallback, path);
}
/** An optional block: absent stays absent; a given (possibly partial) block is filled from `defaults`. */
function optionalBlock(schema, defaults) {
	return (value, fallback, path) => value === void 0 && fallback === void 0 ? void 0 : schema(value, fallback ?? defaults, path);
}
/** Object with exactly these fields; unknown fields are rejected (catches typos). */
function obj(fields) {
	return (value, fallback, path) => {
		if (value === void 0 && fallback === void 0) throw new TreeDefinitionError(path, "is missing");
		const given = value === void 0 ? {} : value;
		if (!isObject(given)) throw new TreeDefinitionError(path, `must be an object, got ${show(given)}`);
		for (const key of Object.keys(given)) if (!(key in fields)) throw new TreeDefinitionError(join(path, key), "is not a known field");
		const out = {};
		for (const key of Object.keys(fields)) {
			const field = fields[key](given[key], fallback?.[key], join(path, key));
			if (field !== void 0) out[key] = field;
		}
		return out;
	};
}
/** Array; a missing array takes the fallback array, each item is filled from `itemFallback`. */
function arr(item, opts = {}) {
	const { min = 0, max = Infinity, itemFallback } = opts;
	return (value, fallback, path) => {
		const v = value === void 0 ? fallback : value;
		if (v === void 0) throw new TreeDefinitionError(path, "is missing");
		if (!Array.isArray(v)) throw new TreeDefinitionError(path, `must be an array, got ${show(v)}`);
		if (v.length < min) throw new TreeDefinitionError(path, `must have at least ${min} entries`);
		if (v.length > max) throw new TreeDefinitionError(path, `must have at most ${max} entries`);
		return v.map((x, i) => item(x, itemFallback, `${path}[${i}]`));
	};
}
/** Adds a cross-field check; `check` returns [field, problem] or null. */
function refine(schema, check) {
	return (value, fallback, path) => {
		const v = schema(value, fallback, path);
		const problem = check(v);
		if (problem) throw new TreeDefinitionError(join(path, problem[0]), problem[1]);
		return v;
	};
}
/** Union discriminated by `key`. */
function tagged(key, variants) {
	const names = Object.keys(variants);
	return (value, fallback, path) => {
		if (!isObject(value)) throw new TreeDefinitionError(path, `must be an object, got ${show(value)}`);
		const variant = variants[value[key]];
		if (!variant) throw new TreeDefinitionError(join(path, key), `must be one of ${names.map((n) => `"${n}"`).join(", ")}, got ${show(value[key])}`);
		return variant(value, fallback, path);
	};
}
/** Keyframe track: at least one key, `t` in 0..1 and non-decreasing. */
function track(value) {
	const keys = arr(obj({
		t: unit,
		value
	}), { min: 1 });
	return (v, fallback, path) => {
		const out = keys(v, fallback, path);
		for (let i = 1; i < out.length; i++) if (out[i].t < out[i - 1].t) throw new TreeDefinitionError(`${path}[${i}].t`, `must be >= the previous keyframe's t (${out[i - 1].t}), got ${out[i].t}`);
		return out;
	};
}
/** The Twist fields shared by branch levels and the trunk (TwistSettings). */
var twistFields = {
	twist: optional(unit),
	twists: optional(intRange(1, 8)),
	twistStyle: optional(oneOf(...TWIST_STYLES)),
	spin: optional(oneOf(...SPINS)),
	twistCurve: optional(unit)
};
var branchLevel = refine(obj({
	count: intAtLeast(0),
	tipBranches: optional(intRange(0, 4)),
	start: unit,
	end: unit,
	angle: range(0, 180),
	angleVariation: unit,
	spiral: range(0, 360),
	length: positive,
	lengthVariation: unit,
	radius: unit,
	taper: unit,
	sides: intAtLeast(3),
	sections: intAtLeast(1),
	bend: unit,
	gravity: range(-1, 1),
	...twistFields,
	followTwist: optional(bool),
	lengthProfile: optional(track(nonNegative)),
	angleProfile: optional(track(nonNegative))
}), (b) => b.end < b.start ? ["end", `must be >= start (${b.start}), got ${b.end}`] : null);
var branchPath = leaf("a branch path like \"0\", \"1\" or \"0.3.1\"", (v) => typeof v === "string" && /^\d+(\.\d+)*$/.test(v));
var sculpt = tagged("action", {
	delete: obj({
		action: literal("delete"),
		seed: finite,
		path: branchPath
	}),
	move: obj({
		action: literal("move"),
		seed: finite,
		path: branchPath,
		rotation: vec3,
		scale: positive
	}),
	leaves: obj({
		action: literal("leaves"),
		seed: finite,
		path: branchPath,
		coverage: unit
	})
});
/** The whole Tree Definition schema (current version). Mirrors the interfaces in types.ts. */
var treeDefinition = obj({
	schemaVersion: literal(3),
	name: text,
	species: optional(text),
	styleScale: optional(positive),
	trunk: obj({
		length: positive,
		radius: positive,
		taper: unit,
		sides: intAtLeast(3),
		sections: intAtLeast(1),
		lengthVariation: unit,
		bend: unit,
		stems: optional(intAtLeast(1)),
		spread: optional(range(0, 90)),
		gravity: optional(range(-1, 1)),
		...twistFields,
		flare: optional(unit),
		flareSections: optional(intAtLeast(1))
	}),
	branches: arr(branchLevel, {
		max: 4,
		itemFallback: DEFAULT_BRANCH_LEVEL
	}),
	leaves: obj({
		type: optional(oneOf(...LEAF_TYPES)),
		count: intAtLeast(0),
		shape: oneOf("card", "clump", "needle", "puff", "mass"),
		size: positive,
		sizeVariation: unit,
		start: unit,
		angle: range(0, 180),
		masses: optional(intAtLeast(1)),
		massLayering: optional(positive),
		growthStart: optional(unit)
	}),
	fruit: optionalBlock(obj({
		type: oneOf(...FRUIT_TYPES),
		count: nonNegative,
		size: positive,
		sizeVariation: unit,
		hang: unit,
		sides: optional(partSides)
	}), DEFAULT_FRUIT),
	roots: optionalBlock(obj({
		count: intRange(0, 12),
		length: unit,
		lengthVariation: unit,
		radius: unit,
		angle: range(0, 60),
		bend: unit,
		sides: optional(partSides),
		sections: optional(intAtLeast(1))
	}), DEFAULT_ROOTS),
	materials: obj({
		shading: oneOf(...SHADINGS),
		bark: obj({
			type: optional(oneOf(...BARK_TYPES)),
			color: hexColor,
			roughness: unit,
			map: url,
			normalMap: url,
			groundTint: optionalBlock(obj({
				color: hexColor,
				height: positive,
				strength: unit
			}), DEFAULT_GROUND_TINT)
		}),
		leaf: obj({
			roughness: unit,
			map: url,
			alphaTest: unit,
			crownNormals: optional(unit),
			translucency: optionalBlock(obj({
				strength: unit,
				edge: unit,
				ambient: unit
			}), DEFAULT_TRANSLUCENCY)
		}),
		occlusion: optionalBlock(obj({ strength: unit }), DEFAULT_OCCLUSION),
		innerGlow: optionalBlock(obj({
			leaf: range(0, 4),
			veins: range(0, 4)
		}), DEFAULT_INNER_GLOW)
	}),
	season: obj({
		leafColor: track(hexColor),
		leafCoverage: track(unit),
		blossom: track(unit),
		blossomColor: hexColor,
		fruit: optional(track(unit)),
		fruitColor: optional(track(hexColor)),
		leafPalettes: optional(arr(obj({
			leafColor: track(hexColor),
			accent: hexColor
		}), { min: 1 }))
	}),
	wind: obj({
		trunk: unit,
		branches: unit,
		leaves: unit,
		frequency: positive
	}),
	variation: obj({
		color: unit,
		growth: unit,
		season: unit
	}),
	sculpts: arr(sculpt)
});
/**
* Validates a raw current-version Definition and fills every missing field from
* {@link DEFAULT_DEFINITION}. Returns a fresh object (never aliases input or defaults).
*/
function validateDefinition(raw) {
	return treeDefinition(raw, DEFAULT_DEFINITION, ROOT);
}
// src/definition/parse.ts
/**
* Turns untrusted input into a complete, valid Tree Definition:
* - `input` is a Definition object (e.g. parsed JSON) or a JSON string;
* - older `schemaVersion`s are migrated to {@link CURRENT_SCHEMA_VERSION};
* - missing fields are filled from {@link DEFAULT_DEFINITION} (missing fields of a
*   `branches[i]` entry from {@link DEFAULT_BRANCH_LEVEL});
* - every field is validated; unknown fields are rejected.
* Throws {@link TreeDefinitionError} naming the first bad field (`field`, e.g. `branches[1].angle`).
* Never mutates `input`.
*/
function parseDefinition(input) {
	let raw = input;
	if (typeof raw === "string") try {
		raw = JSON.parse(raw);
	} catch (e) {
		throw new TreeDefinitionError("(root)", `is not valid JSON: ${e.message}`);
	}
	if (!isObject(raw)) throw new TreeDefinitionError("(root)", "must be an object");
	const version = raw.schemaVersion;
	if (version === void 0) throw new TreeDefinitionError("schemaVersion", "is missing");
	if (!Number.isInteger(version) || version < 1) throw new TreeDefinitionError("schemaVersion", `must be an integer >= 1, got ${JSON.stringify(version)}`);
	if (version > 3) throw new TreeDefinitionError("schemaVersion", `is ${version}, newer than this version of @casmo/tree.js supports (3); upgrade the library`);
	for (let v = version; v < 3; v++) raw = MIGRATIONS[v](raw);
	return validateDefinition(raw);
}
/**
* Starts from a Definition (e.g. a built-in Style) and changes a few parameters:
* objects are merged deeply, arrays and values replace. Returns a new, validated Definition.
*
* ```ts
* const tall = extendDefinition(broadleaf, { trunk: { length: 7 }, wind: { leaves: 1 } });
* ```
*/
function extendDefinition(base, patch) {
	const parsed = parseDefinition(base);
	if (!isObject(patch)) throw new TreeDefinitionError("(root)", "patch must be an object");
	return parseDefinition({
		...merge(parsed, patch),
		schemaVersion: 3
	});
}
function merge(base, patch) {
	const out = { ...base };
	for (const [key, value] of Object.entries(patch)) {
		if (value === void 0) continue;
		out[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
	}
	return out;
}
/**
* Fetches a Tree Definition JSON file (e.g. a Tree Editor export) and parses it with
* {@link parseDefinition}. Rejects with an Error for an HTTP error, or a TreeDefinitionError.
*/
async function fetchDefinition(url, init) {
	const response = await fetch(url, init);
	if (!response.ok) throw new Error(`Could not load Tree Definition from ${String(url)}: HTTP ${response.status}`);
	return parseDefinition(await response.text());
}
// src/generator/vec.ts
var add = (a, b) => [
	a[0] + b[0],
	a[1] + b[1],
	a[2] + b[2]
];
var sub = (a, b) => [
	a[0] - b[0],
	a[1] - b[1],
	a[2] - b[2]
];
var scale = (a, s) => [
	a[0] * s,
	a[1] * s,
	a[2] * s
];
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
var length = (a) => hypot3(a[0], a[1], a[2]);
function normalize(a) {
	const l = length(a);
	return l > 1e-12 ? scale(a, 1 / l) : [
		0,
		1,
		0
	];
}
var lerp = (a, b, t) => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t
];
/** Any unit vector perpendicular to the unit vector `v`. */
function perpendicular(v) {
	return normalize(cross(Math.abs(v[1]) < .9 ? [
		0,
		1,
		0
	] : [
		1,
		0,
		0
	], v));
}
/** `v` turned by `angle` radians about the unit `axis` (right-handed, Rodrigues); `v` itself for angle 0. */
function rotate(v, axis, angle) {
	if (angle === 0) return v;
	const c = cos(angle);
	const s = sin(angle);
	return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}
// src/generator/frames.ts
/**
* Parallel-transport frames, one per skeleton point: the cross-section does not twist
* as the branch bends, so swept rings stay even for branches in any direction. A Corkscrew
* (`branch.roll` given) rolls each frame around its tangent on top, by its share of the roll at that
* point's fraction of the length (ADR 0016); the roll is not carried on to the next frame.
*/
function branchFrames(branch) {
	const pts = branch.points.map((p) => p.position);
	const n = pts.length;
	const segment = (i) => normalize(sub(pts[Math.min(i + 1, n - 1)], pts[Math.min(i, n - 2)]));
	const frames = [];
	for (let i = 0; i < n; i++) {
		const tangent = i === 0 && branch.parent === null ? [
			0,
			1,
			0
		] : i === 0 || i === n - 1 ? segment(Math.min(i, n - 2)) : normalize(add(segment(i - 1), segment(i)));
		let normal;
		if (i === 0) normal = perpendicular(tangent);
		else {
			const previous = frames[i - 1].normal;
			normal = normalize(sub(previous, scale(tangent, dot(previous, tangent))));
		}
		frames.push({
			tangent,
			normal,
			binormal: cross(tangent, normal)
		});
	}
	if (!branch.roll) return frames;
	const total = pathLength(branch);
	let walked = 0;
	return frames.map((frame, i) => {
		if (i > 0) walked += length(sub(pts[i], pts[i - 1]));
		return rolled(frame, total > 0 ? branch.roll * walked / total : 0);
	});
}
/** `frame` rolled around its tangent by `angle` radians (right-handed). */
function rolled({ tangent, normal, binormal }, angle) {
	const [c, s] = [cos(angle), sin(angle)];
	return {
		tangent,
		normal: add(scale(normal, c), scale(binormal, s)),
		binormal: sub(scale(binormal, c), scale(normal, s))
	};
}
/** Total length of a branch's centre line. */
function pathLength(branch) {
	let total = 0;
	for (let i = 1; i < branch.points.length; i++) total += length(sub(branch.points[i].position, branch.points[i - 1].position));
	return total;
}
/** The point, frame and radius at fraction `t` (0..1) of a branch's length. */
function sampleBranch(branch, frames, t) {
	const pts = branch.points;
	const total = pathLength(branch);
	const target = Math.min(Math.max(t, 0), 1) * total;
	let walked = 0;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1];
		const b = pts[i];
		const segment = length(sub(b.position, a.position));
		if (walked + segment >= target || i === pts.length - 1) {
			const f = segment > 0 ? Math.min(Math.max((target - walked) / segment, 0), 1) : 0;
			const tangent = normalize(sub(b.position, a.position));
			const normal = normalize(sub(frames[i - 1].normal, scale(tangent, dot(frames[i - 1].normal, tangent))));
			const frame = {
				tangent,
				normal,
				binormal: cross(tangent, normal)
			};
			const roll = branch.roll && total > 0 ? branch.roll * (target - walked) / total : 0;
			return {
				position: lerp(a.position, b.position, f),
				radius: a.radius + (b.radius - a.radius) * f,
				...roll ? rolled(frame, roll) : frame
			};
		}
		walked += segment;
	}
	const last = pts[pts.length - 1];
	return {
		position: last.position,
		radius: last.radius,
		...frames[frames.length - 1]
	};
}
/** How far `twist` = 1 swings a branch away from its course at every turn, or leans a Corkscrew off it, radians (45°). */
var SWING = Math.PI / 4;
/** Over how many turns a Corkscrew's lean eases in from its start direction (half a turn). */
var EASE_TURNS = .5;
/** Sections a twisted branch or Stem needs per turn for the turn to show: 3 for a Snake (ADR 0015), 6 for a Corkscrew's full turn around its course (ADR 0016). */
var SECTIONS_PER_TURN = {
	snake: 3,
	corkscrew: 6
};
/** `at` with its directions (course, side, curve axis) each turned by `turn`, such as a rotation placing a Stem; the same Spin. */
function turnCorkscrew(at, turn) {
	return {
		spin: at.spin,
		course: turn(at.course),
		side: turn(at.side),
		curveAxis: turn(at.curveAxis)
	};
}
/**
* The Sections a branch or Stem with these Twist settings is built with when twisted: max(`sections`,
* 3 × Twists) for a Snake (ADR 0015), max(`sections`, 6 × Twists) for a Corkscrew (ADR 0016).
*/
function twistedSections(sections, settings) {
	if ((settings.twist ?? 0) <= 0) return sections;
	return Math.max(sections, SECTIONS_PER_TURN[settings.twistStyle ?? "snake"] * (settings.twists ?? 2));
}
/**
* The built Section where original Section `j` of `sections` starts once the branch or Stem is built
* with `built` (>= `sections`) Sections (ADR 0015): Bend's jitter and the trunk's Bend corners stay there.
*/
function originalSectionStart(j, sections, built) {
	return Math.ceil(j * built / sections);
}
/**
* The Twist of one branch or Stem built with `sections` Sections, starting in the unit direction
* `start`. A branch samples {@link TwistPath.steer} at the middle of each Section; a Stem samples its
* base Section at the very start (so the base grows upright) and the others at their middle.
* `random` must be the branch's or Stem's own Twist stream (ADR 0003: never a stream today's draws
* use); it picks the direction of every turn around the branch's axis, each turn roughly opposite
* the last so the path snakes. A Corkscrew makes the same draws (the first turn's direction is where
* its phase starts), then one for its Spin, also when the Spin is given, and then one for the axis
* its Twist Curve turns the course about, also when the Twist Curve is 0 (ADR 0003).
*
* `follow` is the parent's {@link CorkscrewPhase} where this branch attaches, given when its level has Follow
* Twist: a Corkscrew then takes its Spin, starts its phase at its side and bends its Twist Curve about
* its curve axis, both carried from the parent's course onto `start` (the draws stay the same). A Snake
* or a branch without Twist ignores it.
*/
function twistPath(settings, sections, start, random, follow) {
	const twist = settings.twist ?? 0;
	if (twist <= 0) return {
		sections,
		spin: 0,
		curveAxis: null,
		takesBend: () => true,
		steer: (course) => course,
		roll: () => 0,
		corkscrewAt: () => null
	};
	const turns = settings.twists ?? 2;
	const builtSections = twistedSections(sections, settings);
	const swing = twist * SWING;
	const axisA = perpendicular(start);
	const axisB = cross(start, axisA);
	const sides = [];
	let azimuth = random.range(0, Math.PI * 2);
	const corkscrewStart = azimuth;
	for (let j = 0; j < turns; j++) {
		if (j > 0) azimuth += Math.PI + random.range(-Math.PI / 2, Math.PI / 2);
		sides.push(add(scale(axisA, cos(azimuth)), scale(axisB, sin(azimuth))));
	}
	const takesBend = (n) => originalSectionStart(Math.floor(n * sections / builtSections), sections, builtSections) === n;
	if (settings.twistStyle === "corkscrew") {
		const picked = random.next() < .5 ? 1 : -1;
		let spin = settings.spin === "clockwise" ? 1 : settings.spin === "counterclockwise" ? -1 : picked;
		const curveAzimuth = random.range(0, Math.PI * 2);
		let curveAxis = add(scale(axisA, cos(curveAzimuth)), scale(axisB, sin(curveAzimuth)));
		const side = follow && carry(follow.side, follow.course, start);
		const axis = follow && carry(follow.curveAxis, follow.course, start);
		let [fromA, fromB, phase0] = [
			axisA,
			axisB,
			corkscrewStart
		];
		if (follow && side && axis) {
			spin = follow.spin;
			[fromA, fromB, phase0] = [
				side,
				cross(start, side),
				0
			];
			curveAxis = axis;
		}
		const curve = (settings.twistCurve ?? 0) * Math.PI;
		const roll = (u) => spin * 2 * Math.PI * turns * Math.min(Math.max(u, 0), 1);
		/** The course at `u` turned by the Twist Curve, the side the Corkscrew leans to there and the curve axis; null where the course turned right round from `start`. */
		const corkscrewAt = (course, u) => {
			const phase = phase0 + roll(u);
			let side = carry(add(scale(fromA, cos(phase)), scale(fromB, sin(phase))), start, course);
			if (!side) return null;
			const axis = carry(curveAxis, start, course);
			if (curve > 0) {
				const angle = curve * smoothstep(Math.min(Math.max(u, 0), 1));
				course = rotate(course, axis, angle);
				side = rotate(side, axis, angle);
			}
			return {
				spin,
				course,
				side,
				curveAxis: axis
			};
		};
		return {
			sections: builtSections,
			spin,
			curveAxis,
			takesBend,
			roll,
			corkscrewAt,
			steer: (course, u) => {
				const at = corkscrewAt(course, u);
				if (!at) return course;
				const along = Math.min(Math.max(u, 0), 1) * turns;
				const lean = swing * smoothstep(Math.min(along / EASE_TURNS, 1));
				return normalize(add(scale(at.course, cos(lean)), scale(at.side, sin(lean))));
			}
		};
	}
	return {
		sections: builtSections,
		spin: 0,
		curveAxis: null,
		takesBend,
		roll: () => 0,
		corkscrewAt: () => null,
		steer: (course, u) => {
			const along = Math.min(Math.max(u, 0), 1) * turns;
			const turn = Math.min(Math.floor(along), turns - 1);
			const angle = swing * (1 - Math.abs(2 * (along - turn) - 1));
			const side = sub(sides[turn], scale(course, dot(sides[turn], course)));
			const size = length(side);
			if (size < 1e-9) return course;
			return normalize(add(scale(course, cos(angle)), scale(side, sin(angle) / size)));
		}
	};
}
/** 0 at 0, 1 at 1, with no slope at either end: the Corkscrew's lean and its Twist Curve ease in (and out) without a kink. */
var smoothstep = (x) => x * x * (3 - 2 * x);
/**
* The unit vector `v` (across `from`) turned by the smallest rotation taking unit `from` onto unit
* `to`, so it lies across `to`; null where `to` is (almost) opposite `from` and there is no such rotation.
*/
function carry(v, from, to) {
	const c = dot(from, to);
	if (c < -1 + 1e-9) return null;
	const w = cross(from, to);
	return normalize(add(add(scale(v, c), cross(w, v)), scale(w, dot(w, v) / (1 + c))));
}
// src/generator/trunk.ts
var DEG$4 = Math.PI / 180;
/** The leader: the part of a Stem above this fraction of its length is what trunk gravity bends. */
var LEADER_START = 2 / 3;
/** How far trunk `gravity` = ±1 turns the leader over its length, degrees. */
var LEADER_BEND = 120;
/** Seed range of each Stem's lean: ± this fraction of `spread`. */
var SPREAD_VARIATION = .3;
/** Seed range of each Stem's place around the ring: ± this fraction of the gap between Stems. */
var RING_JITTER = .25;
/** Radius of the ring the Stems stand in, as a fraction of the trunk radius (several Stems only). */
var RING_RADIUS = 1;
/** How far a Stem's base ring sinks straight down below the ground, as a fraction of the trunk radius (no seam on uneven terrain). */
var BASE_SINK = .1;
/** Root Flare zone: the bottom fraction of a Stem's length (measured along it, after Sculpts) that widens. */
var FLARE_ZONE = .12;
/** Root Flare width: at `flare` = 1 the base ring is (1 + this) × the trunk radius. */
var FLARE_WIDTH = .8;
/**
* Builds the Stems: `trunk.stems` full trunks standing in a small ring at the base, paths "0", "1", ...
*
* Path stability (ADR 0003): Stem 0's centre line draws from `random.fork('trunk')` exactly as a
* single trunk always did, Stem i > 0 from `random.fork('trunk/<i>')`; each Stem's Twist turns come
* from that stream's own `fork('twist')` (ADR 0015); the ring and the leans come from
* `random.fork('stems')`. So a single upright Stem without gravity is today's trunk, bit for bit.
*
* Each Corkscrew Stem's phase along its length goes into `corkscrews` under its path, turned with the
* Stem as it is placed (Trunk gravity, lean), so the first-level branches on it with Follow Twist can
* pick it up (`buildBranches`).
*/
function buildStems(definition, random, corkscrews) {
	const { trunk } = definition;
	const { stems: count = 1, spread = 0, gravity = 0 } = trunk;
	const ring = random.fork("stems");
	const turn = ring.range(0, Math.PI * 2);
	const stems = [];
	for (let i = 0; i < count; i++) {
		const r = ring.fork(i);
		const azimuth = turn + (i + r.range(-.25, RING_JITTER)) / count * Math.PI * 2;
		const tilt = Math.min(spread * (1 + r.range(-.3, SPREAD_VARIATION)), 90) * DEG$4;
		const offset = count > 1 ? trunk.radius * RING_RADIUS : 0;
		const { points, twisting, courses } = centreLine(trunk, random.fork(i === 0 ? "trunk" : `trunk/${i}`));
		const { stem, place } = placeStem(String(i), points, gravity, azimuth, tilt, offset);
		const roll = twisting.roll(1);
		stems.push(roll ? {
			...stem,
			roll
		} : stem);
		if (twisting.spin) corkscrews.set(stem.path, (u) => {
			const k = Math.min(Math.floor(u * courses.length), courses.length - 1);
			const at = twisting.corkscrewAt(courses[k], u);
			return at && turnCorkscrew(at, (v) => place(v, k));
		});
	}
	return stems;
}
/**
* One upright, unbent Stem's centre line at the origin, varied by the Seed within the trunk's ranges,
* then snaked by the trunk's Twist (ADR 0015: max(Sections, 3 × Twists) Sections). The Twist's turns
* come from the Stem's own `random.fork('twist')`, so the draws of today's centre line never shift.
* A Corkscrew Stem (6 × Twists Sections, ADR 0016) corkscrews the same way, around its upright course.
*/
function centreLine(trunk, random) {
	const line = straightLine(trunk, random);
	const twisting = twistPath(trunk, trunk.sections, [
		0,
		1,
		0
	], random.fork("twist"));
	if ((trunk.twist ?? 0) <= 0) return {
		points: line,
		twisting,
		courses: []
	};
	const untwisted = resample(line, twisting.sections);
	const points = [untwisted[0]];
	const courses = [];
	for (let k = 0; k < twisting.sections; k++) {
		const segment = sub(untwisted[k + 1].position, untwisted[k].position);
		const size = length(segment);
		const u = k === 0 ? 0 : (k + .5) / twisting.sections;
		courses.push(size > 0 ? scale(segment, 1 / size) : [
			0,
			1,
			0
		]);
		const direction = size > 0 ? twisting.steer(courses[k], u) : segment;
		points.push({
			position: add(points[k].position, scale(direction, size)),
			radius: untwisted[k + 1].radius
		});
	}
	return {
		points,
		twisting,
		courses
	};
}
/** Today's centre line: upright, drifting sideways by up to `bend` per Section. */
function straightLine(trunk, random) {
	const stemLength = trunk.length * (1 + random.range(-trunk.lengthVariation, trunk.lengthVariation));
	const sectionLength = stemLength / trunk.sections;
	const maxDrift = trunk.bend * sectionLength;
	const points = [];
	let x = 0;
	let z = 0;
	for (let i = 0; i <= trunk.sections; i++) {
		const t = i / trunk.sections;
		if (i > 0) {
			x += random.range(-maxDrift, maxDrift);
			z += random.range(-maxDrift, maxDrift);
		}
		points.push({
			position: [
				x,
				t * stemLength,
				z
			],
			radius: trunk.radius * (1 + (trunk.taper - 1) * t)
		});
	}
	return points;
}
/**
* The same polyline on `sections` (>= its own) Sections: every original corner is kept, where the
* original Section starts as for a branch's Bend (ADR 0015), and the extra Sections are spread evenly
* within the original Sections, so Bend's drift stays exact.
*/
function resample(line, sections) {
	const n = line.length - 1;
	const cornerAt = (j) => originalSectionStart(j, n, sections);
	const points = [line[0]];
	for (let j = 0; j < n; j++) {
		const [a, b] = [line[j], line[j + 1]];
		const [from, to] = [cornerAt(j), cornerAt(j + 1)];
		for (let k = from + 1; k < to; k++) {
			const f = (k - from) / (to - from);
			points.push({
				position: add(a.position, scale(sub(b.position, a.position), f)),
				radius: a.radius + (b.radius - a.radius) * f
			});
		}
		points.push(b);
	}
	return points;
}
/**
* Bends the leader by `gravity`, leans the Stem `tilt` radians out towards `azimuth` and moves its
* base `offset` out along the ring. All bending happens in the vertical plane towards `azimuth`.
* `place` turns a direction along the centre line's Section `k` as that Section was turned.
*/
function placeStem(path, line, gravity, azimuth, tilt, offset) {
	const out = [
		cos(azimuth),
		0,
		sin(azimuth)
	];
	const axis = cross([
		0,
		1,
		0
	], out);
	let points = line;
	const bends = [];
	if (gravity !== 0) {
		const sections = line.length - 1;
		const first = Math.min(sections - 1, Math.ceil(LEADER_START * sections));
		const step = -gravity * LEADER_BEND * DEG$4 / (sections - first);
		let bend = 0;
		points = line.slice(0, first + 1);
		for (let k = first; k < sections; k++) {
			bend = Math.min(Math.max(bend + step, -tilt), Math.PI - tilt);
			bends[k] = bend;
			const segment = sub(line[k + 1].position, line[k].position);
			points.push({
				position: add(points[k].position, rotate(segment, axis, bend)),
				radius: line[k + 1].radius
			});
		}
	}
	if (tilt !== 0) points = points.map((p) => ({
		position: rotate(p.position, axis, tilt),
		radius: p.radius
	}));
	if (offset !== 0) points = points.map((p) => ({
		position: add(p.position, scale(out, offset)),
		radius: p.radius
	}));
	return {
		stem: {
			path,
			parent: null,
			level: 0,
			attach: 0,
			direction: rotate([
				0,
				1,
				0
			], axis, tilt),
			points
		},
		place: (v, k) => rotate(v, axis, tilt + (bends[k] ?? 0))
	};
}
// src/generator/branches.ts
var DEG$3 = Math.PI / 180;
/** How far `gravity` = ±1 turns a branch over its whole length (sum of per-section pulls). */
var GRAVITY_PER_BRANCH = 1.5;
/**
* The Stems and then every branch on them, before Sculpts: the Stems from `random` ({@link buildStems}),
* the branches from `random.fork('branches')`, with each Corkscrew Stem passed on for Follow Twist.
*/
function growStemsAndBranches(definition, random) {
	const corkscrews = /* @__PURE__ */ new Map();
	const stems = buildStems(definition, random, corkscrews);
	return [...stems, ...buildBranches(definition, stems, random.fork("branches"), corkscrews)];
}
/**
* Grows all branching levels on every Stem, breadth first (level by level, over all Stems).
*
* Branch path stability (ADR 0003): a parent's spiral phase comes from `random.fork(parentPath)`
* and each child's shape from `random.fork(childPath)`; a child's Twist turns come from that stream's
* own `fork('twist')`, so Twist never shifts the draws of its shape (ADR 0015). So a branch depends
* only on its ancestors and its own path, never on its siblings' subtrees, on deeper levels or on leaves.
*
* `stemCorkscrews` holds each Corkscrew Stem's phase along its length (by path), which first-level
* branches with Follow Twist pick up; a Stem without one is not followed.
*/
function buildBranches(definition, stems, random, stemCorkscrews) {
	const out = [];
	const queue = [...stems];
	const corkscrews = new Map(stemCorkscrews);
	for (let q = 0; q < queue.length; q++) {
		const parent = queue[q];
		const level = definition.branches[parent.level];
		if (!level) continue;
		const children = growChildren(parent, level, random, corkscrews);
		out.push(...children);
		queue.push(...children);
	}
	return out;
}
/** A Crown Shape curve's multiplier at attach position `t`; an absent curve is flat (1). */
var crownShape = (curve, t) => curve ? sampleTrack(curve, t) : 1;
/**
* Grows one parent's children: first its `count` side branches spread between the level's `start` and
* `end`, then its Tip Branches at the very tip (starting just inside it, ADR 0021), at the paths after
* them (`<parent>.<count>`, ...), so turning Tip Branches on or off never moves a side branch or shifts
* its draws (ADR 0003, ADR 0019). The Crown Shape curves (`lengthProfile`, `angleProfile`) scale each
* child's length and angle by where it sits on the parent (ADR 0004); a Tip Branch sits at `t` = 1. Each
* Corkscrew child's phase goes into `corkscrews` under its path, so its own children can follow it
* (Follow Twist).
*/
function growChildren(parent, level, random, corkscrews) {
	const count = level.count;
	const followed = level.followTwist ? corkscrews.get(parent.path) : void 0;
	const parentRandom = random.fork(parent.path);
	const azimuth0 = parentRandom.range(0, Math.PI * 2);
	const frames = branchFrames(parent);
	const parentLength = pathLength(parent);
	const lengthAt = (t, r) => parentLength * level.length * crownShape(level.lengthProfile, t) * (1 + r.range(-level.lengthVariation, level.lengthVariation));
	const children = [];
	for (let i = 0; i < count; i++) {
		const path = `${parent.path}.${i}`;
		const r = random.fork(path);
		const t = level.start + (level.end - level.start) * (i + r.range(.15, .85)) / count;
		const at = sampleBranch(parent, frames, t);
		const start = leaning(at, Math.min(level.angle * crownShape(level.angleProfile, t) * (1 + r.range(-level.angleVariation, level.angleVariation)), 180) * DEG$3, azimuth0 + i * level.spiral * DEG$3);
		const length = lengthAt(t, r);
		children.push(growBranch(parent, level, {
			path,
			random: r,
			attach: t,
			at,
			start,
			length,
			baseRadius: at.radius * level.radius
		}, followed, corkscrews));
	}
	const tips = tipBranchesOf(level);
	if (tips === 0) return children;
	const at = sunkTipOf(parent, frames);
	const turn = parentRandom.range(0, Math.PI * 2);
	for (let j = 0; j < tips; j++) {
		const path = `${parent.path}.${count + j}`;
		const r = random.fork(path);
		const splay = (tips > 1 ? 1 : 0) + r.range(-level.angleVariation, level.angleVariation);
		const start = leaning(at, Math.min(.5 * level.angle * crownShape(level.angleProfile, 1) * splay, 180) * DEG$3, turn + j * Math.PI * 2 / tips);
		const length = lengthAt(1, r);
		children.push(growBranch(parent, level, {
			path,
			random: r,
			attach: 1,
			at,
			start,
			length,
			baseRadius: at.radius,
			tip: true
		}, followed, corkscrews));
	}
	return children;
}
/**
* Where a Tip Branch starts: inside `parent`'s tip, so its first ring never lifts off the parent's end cap
* (ADR 0021). Back along the parent's centre line from its last point by the parent's tip radius, but no
* further than the start of its last section (so never past its base either), with the parent's radius
* there; the frame is the parent's tip frame, so the Tip Branch heads the same way as from the tip itself.
*/
function sunkTipOf(parent, frames) {
	const last = parent.points[parent.points.length - 1];
	const before = parent.points[parent.points.length - 2] ?? last;
	const section = length(sub(last.position, before.position));
	const sinkDepth = Math.min(last.radius, section);
	const backFraction = section > 0 ? sinkDepth / section : 0;
	return {
		...sampleBranch(parent, frames, 1),
		position: lerp(last.position, before.position, backFraction),
		radius: last.radius + (before.radius - last.radius) * backFraction
	};
}
/** The unit direction `angle` (radians) away from `at`'s tangent, towards `azimuth` (radians) around it. */
function leaning(at, angle, azimuth) {
	const across = add(scale(at.normal, cos(azimuth)), scale(at.binormal, sin(azimuth)));
	return normalize(add(scale(at.tangent, cos(angle)), scale(across, sin(angle))));
}
/**
* Grows one child of `parent` from its {@link ChildStart}: Twist, Bend and Gravity along its Sections and
* the level's taper, the same for a side branch and a Tip Branch. A Corkscrew child's phase goes into `corkscrews`.
*/
function growBranch(parent, level, { path, random: r, attach, at, start, length, baseRadius, tip }, followed, corkscrews) {
	const twisting = twistPath(level, level.sections, start, r.fork("twist"), followed?.(attach));
	const sections = twisting.sections;
	const pull = [
		0,
		level.gravity * GRAVITY_PER_BRANCH / sections,
		0
	];
	let course = start;
	const step = length / sections;
	const courses = twisting.spin ? [] : null;
	const points = [];
	let position = at.position;
	for (let s = 0; s <= sections; s++) {
		points.push({
			position,
			radius: baseRadius * (1 + (level.taper - 1) * (s / sections))
		});
		if (s === sections) break;
		const wander = twisting.takesBend(s) ? [
			r.range(-1, 1),
			r.range(-1, 1),
			r.range(-1, 1)
		] : null;
		course = normalize(add(wander ? add(course, scale(wander, level.bend)) : course, pull));
		courses?.push(course);
		position = add(position, scale(twisting.steer(course, (s + .5) / sections), step));
	}
	if (courses) corkscrews.set(path, (u) => twisting.corkscrewAt(courses[Math.min(Math.floor(u * sections), sections - 1)], u));
	const roll = twisting.roll(1);
	return {
		path,
		parent: parent.path,
		level: parent.level + 1,
		attach,
		direction: start,
		points,
		...roll ? { roll } : {},
		...tip ? { tip } : {}
	};
}
// src/generator/crown.ts
/** Axes of the ellipsoid. */
var D = 3;
var MAX_STEPS = 400;
/** No axis is flatter than this fraction of the largest one (a single flat leaf card still has a volume). */
var MIN_FLATNESS = .001;
/** The Volume of a tree with no leaves and no branches (every Stem Sculpted away). */
var EMPTY = {
	center: [
		0,
		0,
		0
	],
	radii: [
		1,
		1,
		1
	]
};
/**
* How far `p` sits from the Crown Volume's centre, in units of the ellipsoid:
* 0 at the centre, 1 on the shell, > 1 outside. (`1 - crownDistance` is how deep a point is in the crown.)
*/
function crownDistance({ center, radii }, p) {
	const x = (p[0] - center[0]) / radii[0];
	const y = (p[1] - center[1]) / radii[1];
	const z = (p[2] - center[2]) / radii[2];
	return Math.sqrt(x * x + y * y + z * z);
}
/**
* The unit outward normal at `p` of the Crown Volume's ellipsoid through `p` (the shell scaled to pass
* through it), i.e. the normalized gradient `(p - center) / radii²`. At the centre itself: straight up.
*/
function crownNormal({ center, radii }, p) {
	const x = (p[0] - center[0]) / (radii[0] * radii[0]);
	const y = (p[1] - center[1]) / (radii[1] * radii[1]);
	const z = (p[2] - center[2]) / (radii[2] * radii[2]);
	const length = Math.sqrt(x * x + y * y + z * z);
	return length > 0 ? [
		x / length,
		y / length,
		z / length
	] : [
		0,
		1,
		0
	];
}
/**
* Fits the Crown Volume to the leaf vertex positions of the fully grown tree. A tree without leaves gets
* a Volume around its branches (centre lines, Roots excluded).
*/
function crownVolume(leafPositions, branches) {
	if (leafPositions.length > 0) return fitEllipsoid(leafPositions);
	const points = branches.flatMap((b) => b.points.map((p) => p.position));
	return points.length > 0 ? fitEllipsoid(Float64Array.from(points.flat())) : {
		center: [...EMPTY.center],
		radii: [...EMPTY.radii]
	};
}
/**
* The smallest axis-aligned ellipsoid around `positions` (x, y, z triples), close to minimum volume.
*
* Frank-Wolfe on the dual (as in Khachiyan's algorithm, restricted to axis-aligned ellipsoids): weights
* on the points give a weighted mean `m` and per-axis variance `v`, and the ellipsoid `sum (p - m)² / (3v)
* <= 1`. Each step moves weight to the point furthest outside, or off the weighted point furthest inside
* (an away step), by an exact line search on `sum log v`.
* Converged, the furthest point lies on the shell; the ellipsoid is then scaled to contain every point
* exactly. Only + - * / and sqrt, no randomness: the same numbers on every machine.
*/
function fitEllipsoid(positions) {
	const n = positions.length / D;
	const u = new Float64Array(n);
	const core = /* @__PURE__ */ new Set();
	for (let i = 0; i < D; i++) {
		let lo = 0;
		let hi = 0;
		for (let j = 1; j < n; j++) {
			if (positions[j * D + i] < positions[lo * D + i]) lo = j;
			if (positions[j * D + i] > positions[hi * D + i]) hi = j;
		}
		core.add(lo).add(hi);
	}
	for (const j of core) u[j] = 1 / core.size;
	const m = [
		0,
		0,
		0
	];
	const q = [
		0,
		0,
		0
	];
	const v = [
		0,
		0,
		0
	];
	const p = [
		0,
		0,
		0
	];
	const at = (j) => {
		p[0] = positions[j * D];
		p[1] = positions[j * D + 1];
		p[2] = positions[j * D + 2];
		return p;
	};
	for (const j of core) {
		at(j);
		for (let i = 0; i < D; i++) {
			m[i] += u[j] * p[i];
			q[i] += u[j] * p[i] * p[i];
		}
	}
	const floorOf = () => MIN_FLATNESS * MIN_FLATNESS * Math.max(q[0] - m[0] * m[0], q[1] - m[1] * m[1], q[2] - m[2] * m[2], 1e-12);
	let floor = floorOf();
	const variances = () => {
		for (let i = 0; i < D; i++) v[i] = Math.max(q[i] - m[i] * m[i], floor);
	};
	/**
	* Scores every point (its squared distance in units of sqrt(v) per axis): the furthest point of all,
	* and the nearest point that carries weight. Returns [furthest, its score, nearest, its score].
	*/
	const extremes = () => {
		const [m0, m1, m2] = m;
		const w0 = 1 / v[0];
		const w1 = 1 / v[1];
		const w2 = 1 / v[2];
		let far = 0;
		let farScore = -1;
		let near = -1;
		let nearScore = Infinity;
		for (let j = 0, o = 0; j < n; j++, o += D) {
			const x = positions[o] - m0;
			const y = positions[o + 1] - m1;
			const z = positions[o + 2] - m2;
			const score = x * x * w0 + y * y * w1 + z * z * w2;
			if (score > farScore) {
				farScore = score;
				far = j;
			}
			if (score < nearScore && u[j] > 0) {
				nearScore = score;
				near = j;
			}
		}
		return [
			far,
			farScore,
			near,
			nearScore
		];
	};
	variances();
	let [far, score, near, nearScore] = extremes();
	for (let step = 0; step < MAX_STEPS && score > D * 1.01; step++) {
		const away = D - nearScore > score - D && u[near] < 1;
		const j = away ? near : far;
		at(j);
		const drop = -u[j] / (1 - u[j]);
		const a = away ? lineSearch(m, q, p, floor, drop, 0) : lineSearch(m, q, p, floor, 0, 1);
		const weight = a === drop ? 0 : (1 - a) * u[j] + a;
		for (let k = 0; k < n; k++) u[k] *= 1 - a;
		u[j] = weight;
		for (let i = 0; i < D; i++) {
			m[i] = (1 - a) * m[i] + a * p[i];
			q[i] = (1 - a) * q[i] + a * p[i] * p[i];
		}
		floor = floorOf();
		variances();
		[far, score, near, nearScore] = extremes();
	}
	return {
		center: [
			m[0],
			m[1],
			m[2]
		],
		radii: [
			Math.sqrt(v[0] * score),
			Math.sqrt(v[1] * score),
			Math.sqrt(v[2] * score)
		]
	};
}
/**
* The step `a` in `lo..hi` towards point `p` (away from it when negative) that maximizes `sum log v(a)`,
* where moving weight `a` to `p` gives `v(a) = (1-a) q + a p² - ((1-a) m + a p)²`. Concave in `a`, so its
* derivative `sum v'(a) / v(a)` falls through 0 at most once: bisect for it.
*/
function lineSearch(m, q, p, floor, lo, hi) {
	const slope = (a) => {
		let s = 0;
		for (let i = 0; i < D; i++) {
			const mean = (1 - a) * m[i] + a * p[i];
			const variance = Math.max((1 - a) * q[i] + a * p[i] * p[i] - mean * mean, floor);
			s += (p[i] * p[i] - q[i] - 2 * mean * (p[i] - m[i])) / variance;
		}
		return s;
	};
	if (slope(lo) <= 0) return lo;
	if (slope(hi) >= 0) return hi;
	for (let k = 0; k < 40; k++) {
		const mid = (lo + hi) / 2;
		if (slope(mid) > 0) lo = mid;
		else hi = mid;
	}
	return (lo + hi) / 2;
}
// src/generator/wind.ts
var NO_SWAY = {
	base: 0,
	gain: 0,
	flutter: false
};
/** Branch sway of every branch (by path). `branches` must be ordered parents first (the skeleton is). */
function branchSway(branches, levels) {
	const gain = levels > 0 ? 1 / levels : 0;
	const out = /* @__PURE__ */ new Map();
	for (const branch of branches) {
		if (branch.parent === null) {
			out.set(branch.path, NO_SWAY);
			continue;
		}
		const parent = out.get(branch.parent);
		out.set(branch.path, {
			base: parent.base + parent.gain * branch.attach,
			gain,
			flutter: false
		});
	}
	return out;
}
/** The sway of a leaf: its branch's sway at the attach point, plus flutter. */
function leafSway(branch, attach) {
	return {
		base: branch.base + branch.gain * attach,
		gain: 0,
		flutter: true
	};
}
/** Fills the trunk-sway channel (x of `aWind`) from each vertex's height. */
function writeTrunkSway(buffers, trunkHeight) {
	const aWind = buffers.attributes.aWind.array;
	const count = buffers.positions.length / 3;
	for (let v = 0; v < count; v++) {
		const h = Math.min(Math.max(buffers.positions[v * 3 + 1] / Math.max(trunkHeight, 1e-6), 0), 1);
		aWind[v * 3] = h * h;
	}
}
// src/generator/attributes.ts
/** Allocates the per-vertex attributes of a wood (or Fruit) mesh for `vertexCount` vertices. */
function createAttributes(vertexCount) {
	const scalar = () => ({
		array: new Float32Array(vertexCount),
		itemSize: 1
	});
	return {
		aLevel: scalar(),
		aAlong: scalar(),
		aAttach: scalar(),
		aRandom: scalar(),
		aOrigin: {
			array: new Float32Array(vertexCount * 3),
			itemSize: 3
		},
		aGrowth: {
			array: new Float32Array(vertexCount * 3),
			itemSize: 3
		},
		aSeason: {
			array: new Float32Array(vertexCount * 3),
			itemSize: 3
		},
		aWind: {
			array: new Float32Array(vertexCount * 3),
			itemSize: 3
		}
	};
}
/**
* Allocates the per-vertex attributes of a leaf mesh for `vertexCount` vertices: those of
* {@link createAttributes} plus the twig a leaf rides on (`aTwigGrowth`, `aTwigOrigin`, ADR 0020).
*/
function createLeafAttributes(vertexCount) {
	return {
		aTwigGrowth: {
			array: new Float32Array(vertexCount * 2),
			itemSize: 2
		},
		aTwigOrigin: {
			array: new Float32Array(vertexCount * 3),
			itemSize: 3
		},
		...createAttributes(vertexCount)
	};
}
/** Writes one vertex's attributes; `radius` = its distance from the part's centre line. */
function writePart(attributes, v, part, along, radius = 0) {
	attributes.aLevel.array[v] = part.level;
	attributes.aAlong.array[v] = along;
	attributes.aAttach.array[v] = part.attach;
	attributes.aRandom.array[v] = part.random;
	attributes.aOrigin.array.set(part.origin, v * 3);
	attributes.aGrowth.array.set([
		part.growth.start,
		part.growth.end,
		radius
	], v * 3);
	attributes.aSeason.array.set([
		part.season.shift,
		part.season.coverageRank,
		part.season.blossomRank
	], v * 3);
	if (part.twig) {
		attributes.aTwigGrowth.array.set([part.twig.growth.start, part.twig.growth.end], v * 2);
		attributes.aTwigOrigin.array.set(part.twig.origin, v * 3);
	}
	const sway = part.sway ?? NO_SWAY;
	attributes.aWind.array[v * 3 + 1] = Math.min(sway.base + sway.gain * along, 1);
	attributes.aWind.array[v * 3 + 2] = sway.flutter ? along : 0;
}
/** The Growth facts of one leaf part: its own window, and its twig's (to ride on). Fully grown without `growth`. */
function leafPartGrowth(growth, origin) {
	return {
		growth: growth?.leaf ?? {
			start: 0,
			end: 0
		},
		twig: {
			growth: growth?.twig ?? {
				start: 0,
				end: 0
			},
			origin: growth?.twigOrigin ?? origin
		}
	};
}
// src/generator/leaf-masses.ts
/** k-means rounds; the clustering settles well before this on a crown. */
var ROUNDS = 15;
/** A mass reaches about this many standard deviations of its leaves out from its centre. */
var SPREAD = 2;
/** Where a leaf sits along its card, as a fraction of its size: the card's centre. */
var LEAF_CENTRE = .45;
/** How far cards reach inwards from the shell, as a fraction of the mass radius. */
var DEPTH$1 = .6;
/** How much the card plane faces out of its mass (0 = random .. 1 = tangent to the shell). */
var OUTWARD = .4;
/** How much the card's own bottom-to-top (v) adds to its tip light: a little per-card gradient. */
var CARD_TIP = .4;
/**
* Season timing spread over a mass (#116): a card on the shell is up to this much of the year ahead of one
* deep inside, so the outside turns first (warm autumn tips over a greener inside) and each mass a little
* differently ({@link MASS_SEASON}), instead of the whole crown turning one colour at once. Only ever ahead
* (never behind the tree's own timing), so in early spring no card wraps back into the end of winter.
*/
var SHELL_SEASON = .035;
/** Season timing spread between masses (how far ahead of the tree a mass can be), in years. */
var MASS_SEASON = .025;
/** Below this (unit) height in its mass a card is often moved up: fewer cards underneath. */
var UNDERSIDE = -.4;
/**
* Groups points (leaf centres) into at most `k` Leaf Masses: farthest-point seeds from the highest point,
* then k-means, with heights counted `layering` times (> 1: wide, flat masses in layers). Returns the masses (empty clusters dropped) and each point's mass index. Deterministic.
* Radii are {@link SPREAD} standard deviations, at least `minRadius`, the height kept between 0.6 and 1.1
* times the width (masses read as round clumps, not slivers).
*/
function clusterLeafMasses(points, k, minRadius, layering = 1) {
	if (points.length === 0) return {
		masses: [],
		assign: []
	};
	const sq = (x) => x * x;
	const d2 = (a, b) => sq(a[0] - b[0]) + sq((a[1] - b[1]) * layering) + sq(a[2] - b[2]);
	const centres = [[...points.reduce((a, b) => b[1] > a[1] ? b : a)]];
	while (centres.length < Math.min(k, points.length)) {
		let best = points[0];
		let bestD = -1;
		for (const p of points) {
			let d = Infinity;
			for (const c of centres) d = Math.min(d, d2(c, p));
			if (d > bestD) [best, bestD] = [p, d];
		}
		if (bestD <= 0) break;
		centres.push([...best]);
	}
	let assign = [];
	for (let round = 0; round < ROUNDS; round++) {
		assign = points.map((p) => nearest(centres, p, d2));
		const sums = centres.map(() => [
			0,
			0,
			0,
			0
		]);
		points.forEach((p, i) => {
			const s = sums[assign[i]];
			s[0] += p[0];
			s[1] += p[1];
			s[2] += p[2];
			s[3] += 1;
		});
		sums.forEach((s, c) => {
			if (s[3] > 0) centres[c] = [
				s[0] / s[3],
				s[1] / s[3],
				s[2] / s[3]
			];
		});
	}
	const used = centres.map((_, c) => assign.includes(c));
	const index = centres.map((_, c) => used.slice(0, c).filter(Boolean).length);
	return {
		masses: centres.flatMap((centre, c) => {
			if (!used[c]) return [];
			const own = points.filter((_, i) => assign[i] === c);
			const sd = [
				0,
				1,
				2
			].map((a) => Math.sqrt(own.reduce((s, p) => s + sq(p[a] - centre[a]), 0) / own.length));
			const wide = Math.max(sd[0], sd[2]);
			const rx = Math.max(Math.max(sd[0], wide * .75) * SPREAD, minRadius);
			const rz = Math.max(Math.max(sd[2], wide * .75) * SPREAD, minRadius);
			const ry = Math.min(Math.max(sd[1] * SPREAD, rx * .6), rx * 1.1);
			return [{
				centre,
				radii: [
					rx,
					Math.max(ry, minRadius),
					rz
				]
			}];
		}),
		assign: assign.map((c) => index[c])
	};
}
function nearest(centres, p, d2) {
	let best = 0;
	let bestD = d2(centres[0], p);
	for (let c = 1; c < centres.length; c++) {
		const d = d2(centres[c], p);
		if (d < bestD) [best, bestD] = [c, d];
	}
	return best;
}
/** Distance of `p` from a mass's centre in units of its ellipsoid (1 = on the shell). */
function massDistance({ centre, radii }, p) {
	return hypot3((p[0] - centre[0]) / radii[0], (p[1] - centre[1]) / radii[1], (p[2] - centre[2]) / radii[2]);
}
/** Unit outward normal at `p` of the mass's ellipsoid through `p` (straight up at the centre). */
function massNormal({ centre, radii }, p) {
	const g = [
		(p[0] - centre[0]) / (radii[0] * radii[0]),
		(p[1] - centre[1]) / (radii[1] * radii[1]),
		(p[2] - centre[2]) / (radii[2] * radii[2])
	];
	return dot(g, g) > 1e-12 ? normalize(g) : [
		0,
		1,
		0
	];
}
var clamp01 = (x) => Math.min(1, Math.max(0, x));
function massCrown(masses) {
	let bottom = Infinity;
	let top = -Infinity;
	let cx = 0;
	let cz = 0;
	for (const m of masses) {
		bottom = Math.min(bottom, m.centre[1] - m.radii[1]);
		top = Math.max(top, m.centre[1] + m.radii[1]);
		cx += m.centre[0] / masses.length;
		cz += m.centre[2] / masses.length;
	}
	let reach = 1e-6;
	for (const m of masses) reach = Math.max(reach, hypot3(m.centre[0] - cx, 0, m.centre[2] - cz) + Math.max(m.radii[0], m.radii[2]));
	return {
		bottom,
		top: Math.max(top, bottom + 1e-6),
		cx,
		cz,
		reach
	};
}
/**
* How buried a point is (0 open .. 1 hidden), painted rather than lit: inside or near other masses,
* near the trunk in the lower crown, and low in the crown.
*/
function occlusionAt(p, masses, self, crown) {
	let occ = 0;
	masses.forEach((m, i) => {
		if (i !== self) occ += smoothstep$1(1.35, .7, massDistance(m, p)) * .55;
	});
	const axis = hypot3(p[0] - crown.cx, 0, p[2] - crown.cz) / crown.reach;
	occ += smoothstep$1(.75, .1, axis) * .35 * smoothstep$1(crown.top, crown.bottom, p[1]);
	occ += smoothstep$1((crown.top + crown.bottom) / 2, crown.bottom, p[1]) * .3;
	return clamp01(occ);
}
/** A random vector with each component in ±`spread` (per axis). */
var jitter = (r, x, y0, y1, z) => [
	r.range(-x, x),
	r.range(y0, y1),
	r.range(-z, z)
];
/**
* Leaf geometry for `shape: 'mass'`: the leaves grouped into `grouping.count` Leaf Masses (heights counted
* `grouping.layering` times, see {@link clusterLeafMasses}), each leaf one square
* spray card (UVs 0..1, stem at v = 0) inside its mass, towards the side of the mass the leaf is on,
* between the shell and {@link DEPTH} inwards, its plane partly facing out and its tip out and up.
* Each card keeps its leaf's tint, Growth window and Season timing; it sprouts and flutters about its own
* base (`aOrigin`), and sways with its whole mass (the mean branch sway of the mass's leaves).
* Besides the usual part attributes the vertices carry:
* - `aMass` (vec3): the outward normal of the mass's ellipsoid there (the painted shading bends to it);
* - `aPaint` (vec4): x = height in the crown (0 bottom .. 1 top), y = how buried (0 open .. 1 hidden),
*   z = tip light (0 deep in the mass .. 1 at a card tip on the shell), w = a random number per mass.
* The geometry's own normals are the card normals.
*/
function massLeafGeometry(leaves, grouping, level, seed, variation = { season: 0 }, growth = [], branchSway = /* @__PURE__ */ new Map()) {
	const n = leaves.length;
	const positions = new Float32Array(n * 4 * 3);
	const normals = new Float32Array(n * 4 * 3);
	const uvs = new Float32Array(n * 4 * 2);
	const colors = new Float32Array(n * 4 * 3);
	const indices = new Uint32Array(n * 6);
	const attributes = createLeafAttributes(n * 4);
	const aMass = new Float32Array(n * 4 * 3);
	const aPaint = new Float32Array(n * 4 * 4);
	attributes.aMass = {
		array: aMass,
		itemSize: 3
	};
	attributes.aPaint = {
		array: aPaint,
		itemSize: 4
	};
	if (n === 0) return {
		positions,
		normals,
		uvs,
		colors,
		indices,
		attributes
	};
	const centres = leaves.map((leaf) => add(leaf.position, scale(leaf.direction, leaf.size * LEAF_CENTRE)));
	const meanSize = leaves.reduce((s, leaf) => s + leaf.size, 0) / n;
	const { masses, assign } = clusterLeafMasses(centres, grouping.count, meanSize * .5, grouping.layering);
	const crown = massCrown(masses);
	const massRandom = masses.map((_, m) => seedRandom(seed, `mass/${m}`));
	const leafSways = leaves.map((leaf) => leafSway(branchSway.get(leaf.branch) ?? NO_SWAY, leaf.attach));
	const massSway = masses.map((_, m) => {
		const own = leafSways.filter((_, l) => assign[l] === m);
		return {
			base: own.reduce((sum, sway) => sum + sway.base, 0) / Math.max(own.length, 1),
			gain: 0,
			flutter: true
		};
	});
	const random = createRandom(seed).fork("masses");
	const cornerUvs = [
		0,
		0,
		1,
		0,
		1,
		1,
		0,
		1
	];
	leaves.forEach((leaf, l) => {
		const r = random.fork(leaf.id);
		const m = assign[l];
		const mass = masses[m];
		const unit = [
			0,
			1,
			2
		].map((a) => (centres[l][a] - mass.centre[a]) / mass.radii[a]);
		let d = normalize(add(dot(unit, unit) > 1e-8 ? normalize(unit) : [
			0,
			1,
			0
		], jitter(r, .6, -.6, .6, .6)));
		if (d[1] < UNDERSIDE && r.next() < .6) d = normalize([
			d[0],
			-d[1] * .5,
			d[2]
		]);
		const radius = 1 - DEPTH$1 * pow(r.next(), .6);
		const p = [
			0,
			1,
			2
		].map((a) => mass.centre[a] + d[a] * mass.radii[a] * radius);
		const outward = massNormal(mass, p);
		const plane = normalize(add(scale(outward, OUTWARD), scale(jitter(r, 1, -.6, 1, 1), 1 - OUTWARD * .6)));
		let tip = add(add(outward, [
			0,
			.6,
			0
		]), jitter(r, .8, -.4, .4, .8));
		tip = sub(tip, scale(plane, dot(tip, plane)));
		tip = dot(tip, tip) > 1e-8 ? normalize(tip) : normalize(cross(plane, [
			1,
			0,
			0
		]));
		const side = cross(tip, plane);
		const s = leaf.size;
		const base = sub(p, scale(tip, s * .35));
		const corners = [
			sub(base, scale(side, s / 2)),
			add(base, scale(side, s / 2)),
			add(add(base, scale(side, s / 2)), scale(tip, s)),
			add(sub(base, scale(side, s / 2)), scale(tip, s))
		];
		const depthLight = clamp01(massDistance(mass, p));
		const season = leafSeasonAttribute(seed, variation, leaf.id);
		const part = {
			level,
			attach: leaf.attach,
			random: seedRandom(seed, leaf.id),
			origin: base,
			season: {
				...season,
				shift: season.shift + clamp01((depthLight - .4) / DEPTH$1) * SHELL_SEASON + massRandom[m] * MASS_SEASON
			},
			...leafPartGrowth(growth[l], base),
			sway: massSway[m]
		};
		corners.forEach((q, c) => {
			const v = l * 4 + c;
			const along = cornerUvs[c * 2 + 1];
			positions.set(q, v * 3);
			normals.set(plane, v * 3);
			uvs.set([cornerUvs[c * 2], along], v * 2);
			colors.set(leaf.tint, v * 3);
			writePart(attributes, v, part, along);
			aMass.set(massNormal(mass, q), v * 3);
			aPaint.set([
				q[1],
				clamp01(occlusionAt(q, masses, m, crown) + (1 - depthLight) * .6),
				depthLight * .6 + along * CARD_TIP,
				massRandom[m]
			], v * 4);
		});
		const v0 = l * 4;
		indices.set([
			v0,
			v0 + 1,
			v0 + 2,
			v0,
			v0 + 2,
			v0 + 3
		], l * 6);
	});
	let bottom = Infinity;
	let top = -Infinity;
	for (let v = 0; v < n * 4; v++) [bottom, top] = [Math.min(bottom, aPaint[v * 4]), Math.max(top, aPaint[v * 4])];
	for (let v = 0; v < n * 4; v++) aPaint[v * 4] = (aPaint[v * 4] - bottom) / Math.max(top - bottom, 1e-6);
	return {
		positions,
		normals,
		uvs,
		colors,
		indices,
		attributes
	};
}
// src/generator/leaves.ts
var DEG$2 = Math.PI / 180;
/** Leaf card width as a fraction of its length. */
var LEAF_WIDTH = .5;
/**
* Places leaves on the outermost branches (the trunk if there are no branch levels).
* Each leaf draws from `random.fork(leafId)`, so leaves never shift the branches and
* one leaf never shifts another. The colour tint shared by the whole tree comes from
* `random.fork('tint')`. The shape ('card' here, 'clump'/'needle'/'puff' in `leaf-shapes.ts`) only affects the mesh.
*/
function placeLeaves(definition, branches, random) {
	const { leaves } = definition;
	if (leaves.count === 0) return [];
	const outermost = definition.branches.length;
	const half = definition.variation.color / 2;
	const tintRandom = random.fork("tint");
	const treeTint = [
		0,
		1,
		2
	].map(() => tintRandom.range(-half, half));
	const tilt = Math.min(leaves.angle, 180) * DEG$2;
	const out = [];
	for (const branch of branches) {
		if (branch.level !== outermost) continue;
		const frames = branchFrames(branch);
		for (let i = 0; i < leaves.count; i++) {
			const id = `${branch.path}/${i}`;
			const r = random.fork(id);
			const t = leaves.start + (1 - leaves.start) * (i + r.range(.1, .9)) / leaves.count;
			const at = sampleBranch(branch, frames, t);
			const azimuth = r.range(0, Math.PI * 2);
			const across = add(scale(at.normal, cos(azimuth)), scale(at.binormal, sin(azimuth)));
			const direction = normalize(add(scale(at.tangent, cos(tilt)), scale(across, sin(tilt))));
			const side0 = cross(direction, [
				0,
				1,
				0
			]);
			const side = dot(side0, side0) > 1e-6 ? normalize(side0) : perpendicular(direction);
			const roll = r.range(-.4, .4);
			const normal = normalize(add(scale(cross(side, direction), cos(roll)), scale(side, sin(roll))));
			const size = leaves.size * (1 + r.range(-leaves.sizeVariation, leaves.sizeVariation));
			const brightness = r.range(-half, half);
			const tint = treeTint.map((c) => 1 + c + brightness);
			out.push({
				id,
				branch: branch.path,
				index: i,
				attach: t,
				position: at.position,
				direction,
				normal,
				size,
				tint
			});
		}
	}
	return out;
}
/** One diamond-shaped card per leaf (4 vertices, 2 triangles); vertex colours carry the leaf's tint. */
function leafGeometry(leaves, level, seed, variation = { season: 0 }, growth = [], branchSway = /* @__PURE__ */ new Map()) {
	const positions = new Float32Array(leaves.length * 4 * 3);
	const normals = new Float32Array(leaves.length * 4 * 3);
	const uvs = new Float32Array(leaves.length * 4 * 2);
	const colors = new Float32Array(leaves.length * 4 * 3);
	const indices = new Uint32Array(leaves.length * 6);
	const attributes = createLeafAttributes(leaves.length * 4);
	leaves.forEach((leaf, l) => {
		const side = cross(leaf.direction, leaf.normal);
		const halfWidth = leaf.size * LEAF_WIDTH / 2;
		const mid = add(leaf.position, scale(leaf.direction, leaf.size * .4));
		const corners = [
			leaf.position,
			add(mid, scale(side, halfWidth)),
			add(leaf.position, scale(leaf.direction, leaf.size)),
			add(mid, scale(side, -halfWidth))
		];
		const cornerUvs = [
			.5,
			0,
			1,
			.4,
			.5,
			1,
			0,
			.4
		];
		const part = {
			level,
			attach: leaf.attach,
			random: seedRandom(seed, leaf.id),
			origin: leaf.position,
			season: leafSeasonAttribute(seed, variation, leaf.id),
			...leafPartGrowth(growth[l], leaf.position),
			sway: leafSway(branchSway.get(leaf.branch) ?? NO_SWAY, leaf.attach)
		};
		for (let c = 0; c < 4; c++) {
			const v = l * 4 + c;
			positions.set(corners[c], v * 3);
			normals.set(leaf.normal, v * 3);
			uvs.set([cornerUvs[c * 2], cornerUvs[c * 2 + 1]], v * 2);
			colors.set(leaf.tint, v * 3);
			writePart(attributes, v, part, cornerUvs[c * 2 + 1]);
		}
		const v0 = l * 4;
		indices.set([
			v0,
			v0 + 1,
			v0 + 2,
			v0,
			v0 + 2,
			v0 + 3
		], l * 6);
	});
	return {
		positions,
		normals,
		uvs,
		colors,
		indices,
		attributes
	};
}
// src/generator/leaf-shapes.ts
var GOLDEN = (1 + Math.sqrt(5)) / 2;
/** Low-poly foliage ball: an icosahedron of diameter 1, from the attachment point out along the leaf. */
function clumpTemplate() {
	const normals = [
		[
			-1,
			GOLDEN,
			0
		],
		[
			1,
			GOLDEN,
			0
		],
		[
			-1,
			-GOLDEN,
			0
		],
		[
			1,
			-GOLDEN,
			0
		],
		[
			0,
			-1,
			GOLDEN
		],
		[
			0,
			1,
			GOLDEN
		],
		[
			0,
			-1,
			-GOLDEN
		],
		[
			0,
			1,
			-GOLDEN
		],
		[
			GOLDEN,
			0,
			-1
		],
		[
			GOLDEN,
			0,
			1
		],
		[
			-GOLDEN,
			0,
			-1
		],
		[
			-GOLDEN,
			0,
			1
		]
	].map((v) => normalize(v));
	const centre = [
		0,
		0,
		.5
	];
	return {
		positions: normals.map((n) => add(centre, scale(n, .5))),
		normals,
		triangles: [
			[
				0,
				11,
				5
			],
			[
				0,
				5,
				1
			],
			[
				0,
				1,
				7
			],
			[
				0,
				7,
				10
			],
			[
				0,
				10,
				11
			],
			[
				1,
				5,
				9
			],
			[
				5,
				11,
				4
			],
			[
				11,
				10,
				2
			],
			[
				10,
				7,
				6
			],
			[
				7,
				1,
				8
			],
			[
				3,
				9,
				4
			],
			[
				3,
				4,
				2
			],
			[
				3,
				2,
				6
			],
			[
				3,
				6,
				8
			],
			[
				3,
				8,
				9
			],
			[
				4,
				9,
				5
			],
			[
				2,
				4,
				11
			],
			[
				6,
				2,
				10
			],
			[
				8,
				6,
				7
			],
			[
				9,
				8,
				1
			]
		]
	};
}
/**
* Stylized foliage puff: an icosphere (the clump's icosahedron with every triangle split in
* four, new vertices pushed onto the sphere), diameter 1, from the attachment point outward.
* Smooth radial normals, so toon shading makes it read as a soft round ball.
*/
function puffTemplate() {
	const ico = clumpTemplate();
	const centre = [
		0,
		0,
		.5
	];
	const normals = [...ico.normals];
	const midpoints = /* @__PURE__ */ new Map();
	const midpoint = (a, b) => {
		const key = a < b ? `${a}-${b}` : `${b}-${a}`;
		let index = midpoints.get(key);
		if (index === void 0) {
			index = normals.push(normalize(add(normals[a], normals[b]))) - 1;
			midpoints.set(key, index);
		}
		return index;
	};
	const triangles = ico.triangles.flatMap(([a, b, c]) => {
		const [ab, bc, ca] = [
			midpoint(a, b),
			midpoint(b, c),
			midpoint(c, a)
		];
		return [
			[
				a,
				ab,
				ca
			],
			[
				b,
				bc,
				ab
			],
			[
				c,
				ca,
				bc
			],
			[
				ab,
				bc,
				ca
			]
		];
	});
	return {
		positions: normals.map((n) => add(centre, scale(n, .5))),
		normals,
		triangles
	};
}
/** Needle tuft: a slim five-sided spindle from the attachment point (z = 0) to the tip (z = 1). */
var NEEDLE_SIDES = 5;
var NEEDLE_RADIUS = .28;
var NEEDLE_WAIST = .25;
function needleTemplate() {
	const positions = [[
		0,
		0,
		0
	], [
		0,
		0,
		1
	]];
	const normals = [[
		0,
		0,
		-1
	], [
		0,
		0,
		1
	]];
	const triangles = [];
	for (let s = 0; s < NEEDLE_SIDES; s++) {
		const angle = s / NEEDLE_SIDES * Math.PI * 2;
		const radial = [
			cos(angle),
			sin(angle),
			0
		];
		positions.push([
			radial[0] * NEEDLE_RADIUS,
			radial[1] * NEEDLE_RADIUS,
			NEEDLE_WAIST
		]);
		normals.push(radial);
		const a = 2 + s;
		const b = 2 + (s + 1) % NEEDLE_SIDES;
		triangles.push([
			a,
			b,
			1
		], [
			b,
			a,
			0
		]);
	}
	return {
		positions,
		normals,
		triangles
	};
}
var TEMPLATES = {
	clump: orient(clumpTemplate()),
	needle: orient(needleTemplate()),
	puff: orient(puffTemplate())
};
/**
* The leaf mesh for a Definition's `leaves` (its shape: cards, solids or Leaf Masses), for the placed
* `leaves` with their Growth windows and Wind sway.
*/
function shapedLeafGeometry(leaves, definition, level, seed, variation, growth, branchSway) {
	const { shape } = definition;
	if (shape === "card") return leafGeometry(leaves, level, seed, variation, growth, branchSway);
	if (shape === "mass") return massLeafGeometry(leaves, {
		count: definition.masses ?? 8,
		layering: definition.massLayering ?? 1
	}, level, seed, variation, growth, branchSway);
	return solidLeafGeometry(leaves, shape, level, seed, variation, growth, branchSway);
}
/** Fixes each triangle's winding so its front face points along its vertex normals (CCW = front). */
function orient(template) {
	const { positions: p, normals: n } = template;
	const triangles = template.triangles.map(([a, b, c]) => {
		return dot(cross(sub(p[b], p[a]), sub(p[c], p[a])), add(add(n[a], n[b]), n[c])) >= 0 ? [
			a,
			b,
			c
		] : [
			a,
			c,
			b
		];
	});
	return {
		...template,
		triangles
	};
}
/**
* Leaf geometry for the solid shapes ('clump', 'needle', 'puff'): one small closed mesh per leaf,
* placed in the leaf's frame (across, normal, direction) and scaled by its size. Like cards,
* every vertex carries the leaf's tint as its colour and the leaf's part attributes.
*/
function solidLeafGeometry(leaves, shape, level, seed, variation = { season: 0 }, growth = [], branchSway = /* @__PURE__ */ new Map()) {
	return solidGeometry(TEMPLATES[shape], leaves, (leaf, l) => ({
		level,
		attach: leaf.attach,
		random: seedRandom(seed, leaf.id),
		origin: leaf.position,
		season: leafSeasonAttribute(seed, variation, leaf.id),
		...leafPartGrowth(growth[l], leaf.position),
		sway: leafSway(branchSway.get(leaf.branch) ?? NO_SWAY, leaf.attach)
	}));
}
/**
* One small closed mesh per placement: the template in the placement's frame
* (across, normal, direction), scaled by its size, every vertex carrying the placement's tint
* as its colour and its part attributes (`part`).
*/
function solidGeometry(template, placements, part) {
	const n = template.positions.length;
	const positions = new Float32Array(placements.length * n * 3);
	const normals = new Float32Array(placements.length * n * 3);
	const uvs = new Float32Array(placements.length * n * 2);
	const colors = new Float32Array(placements.length * n * 3);
	const indices = new Uint32Array(placements.length * template.triangles.length * 3);
	const parts = placements.map((placement, l) => part(placement, l));
	const attributes = (parts.some((info) => info.twig) ? createLeafAttributes : createAttributes)(placements.length * n);
	placements.forEach((placement, l) => {
		const side = cross(placement.normal, placement.direction);
		const toWorld = ([x, y, z]) => add(add(scale(side, x), scale(placement.normal, y)), scale(placement.direction, z));
		const info = parts[l];
		for (let c = 0; c < n; c++) {
			const v = l * n + c;
			const local = template.positions[c];
			positions.set(add(placement.position, scale(toWorld(local), placement.size)), v * 3);
			normals.set(normalize(toWorld(template.normals[c])), v * 3);
			const along = Math.min(Math.max(local[2], 0), 1);
			uvs.set([local[0] + .5, along], v * 2);
			colors.set(placement.tint, v * 3);
			writePart(attributes, v, info, along);
		}
		template.triangles.forEach((triangle, t) => {
			indices.set(triangle.map((i) => l * n + i), (l * template.triangles.length + t) * 3);
		});
	});
	return {
		positions,
		normals,
		uvs,
		colors,
		indices,
		attributes
	};
}
// src/generator/fruit.ts
var DEG$1 = Math.PI / 180;
/** Angle between twig and Fruit when it does not hang (`hang` 0), degrees. */
var FRUIT_TILT = 60;
/** Fruit sits on the outer part of its twig: from this fraction of the twig length to its tip. */
var FRUIT_START = .3;
/** Fruit starts to grow no earlier than this Growth (it shows for the last part of Growth) ... */
var FRUIT_GROWTH_START = .7;
/** ... plus up to this much per Fruit (from the Seed). */
var FRUIT_GROWTH_JITTER = .05;
/**
* Places Fruit on the outermost branches (the trunk if there are no branch levels), `fruit.count`
* per branch (a fraction = a chance of one more). `random` is the Generator's `fork('fruit')`: each Fruit draws from its own
* `random.fork(fruitId)`, so Fruit never shifts the branches or leaves (ADR 0006).
*/
function placeFruit(definition, branches, random) {
	const { fruit } = definition;
	if (!fruit || fruit.count === 0) return [];
	const outermost = definition.branches.length;
	const half = definition.variation.color / 2;
	const tintRandom = random.fork("tint");
	const treeTint = [
		0,
		1,
		2
	].map(() => tintRandom.range(-half, half));
	const tilt = FRUIT_TILT * DEG$1;
	const down = [
		0,
		-1,
		0
	];
	const whole = Math.floor(fruit.count);
	const chance = fruit.count - whole;
	const out = [];
	for (const branch of branches) {
		if (branch.level !== outermost) continue;
		const count = whole + (chance > 0 && random.fork(`${branch.path}/chance`).next() < chance ? 1 : 0);
		if (count === 0) continue;
		const frames = branchFrames(branch);
		for (let i = 0; i < count; i++) {
			const id = `${branch.path}/${i}`;
			const r = random.fork(id);
			const t = FRUIT_START + .7 * (i + r.range(.1, .9)) / count;
			const at = sampleBranch(branch, frames, t);
			const azimuth = r.range(0, Math.PI * 2);
			const across = add(scale(at.normal, cos(azimuth)), scale(at.binormal, sin(azimuth)));
			const hanging = lerp(normalize(add(scale(at.tangent, cos(tilt)), scale(across, sin(tilt)))), down, fruit.hang);
			const direction = length(hanging) > .001 ? normalize(hanging) : across;
			const side0 = cross(direction, [
				0,
				1,
				0
			]);
			const normal = dot(side0, side0) > 1e-6 ? normalize(cross(normalize(side0), direction)) : perpendicular(direction);
			const size = fruit.size * (1 + r.range(-fruit.sizeVariation, fruit.sizeVariation));
			const brightness = r.range(-half, half);
			const tint = treeTint.map((c) => 1 + c + brightness);
			out.push({
				id,
				branch: branch.path,
				index: i,
				attach: t,
				position: at.position,
				direction,
				normal,
				size,
				tint
			});
		}
	}
	return out;
}
/**
* When each Fruit grows: only in the last part of Growth (from about {@link FRUIT_GROWTH_START},
* never before its twig is fully grown), so a sapling bears none. Computed apart from the other
* parts' timing, so Fruit never shifts the Growth of wood or leaves.
*/
function fruitGrowth(seed, fruit, twigGrowth) {
	return fruit.map((f) => {
		const from = FRUIT_GROWTH_START + seedRandom(seed, `growth/fruit/${f.id}`) * FRUIT_GROWTH_JITTER;
		return {
			start: Math.min(Math.max(from, twigGrowth.get(f.branch)?.end ?? 0), 1),
			end: 1
		};
	});
}
/**
* Fruit geometry: one small solid per Fruit from its Fruit Type's template, hanging from its
* attachment point. Vertex colours carry the Seed's tint; `aSeason` = (timing shift, fruit rank, 0);
* it sways with its twig at the attachment point (no leaf flutter).
*/
function fruitGeometry(fruit, { type, sides }, level, seed, variation, growth, branchSway) {
	if (fruit.length === 0) return emptyGeometry();
	return solidGeometry(fruitTemplate(type, sides), fruit, (f, i) => {
		const twig = branchSway.get(f.branch) ?? NO_SWAY;
		return {
			level,
			attach: f.attach,
			random: seedRandom(seed, `fruit/${f.id}`),
			origin: f.position,
			season: fruitSeasonAttribute(seed, variation, f.id),
			growth: growth[i] ?? {
				start: 0,
				end: 0
			},
			sway: {
				base: twig.base + twig.gain * f.attach,
				gain: 0,
				flutter: false
			}
		};
	});
}
/** Empty geometry buffers (a tree without Fruit). */
function emptyGeometry() {
	return {
		positions: /* @__PURE__ */ new Float32Array(0),
		normals: /* @__PURE__ */ new Float32Array(0),
		uvs: /* @__PURE__ */ new Float32Array(0),
		colors: /* @__PURE__ */ new Float32Array(0),
		indices: /* @__PURE__ */ new Uint32Array(0),
		attributes: createAttributes(0)
	};
}
/** A solid of revolution around z: rings of `sides` vertices at (z, radius), closed by a point at each end. */
function lathe(profile, sides, ends, twist = 0) {
	const positions = [[
		0,
		0,
		ends[0]
	], [
		0,
		0,
		ends[1]
	]];
	const normals = [[
		0,
		0,
		-1
	], [
		0,
		0,
		1
	]];
	const triangles = [];
	profile.forEach(([z, r], ring) => {
		for (let s = 0; s < sides; s++) {
			const angle = (s + ring * twist) / sides * Math.PI * 2;
			const radial = [
				cos(angle),
				sin(angle),
				0
			];
			positions.push([
				radial[0] * r,
				radial[1] * r,
				z
			]);
			normals.push(radial);
		}
	});
	const at = (ring, s) => 2 + ring * sides + s % sides;
	for (let s = 0; s < sides; s++) {
		triangles.push([
			0,
			at(0, s),
			at(0, s + 1)
		]);
		for (let ring = 0; ring < profile.length - 1; ring++) triangles.push([
			at(ring, s),
			at(ring + 1, s),
			at(ring + 1, s + 1)
		], [
			at(ring, s),
			at(ring + 1, s + 1),
			at(ring, s + 1)
		]);
		triangles.push([
			1,
			at(profile.length - 1, s + 1),
			at(profile.length - 1, s)
		]);
	}
	return orient({
		positions,
		normals,
		triangles
	});
}
/** Chestnut husk: a ball (icosphere, diameter 0.8) with a spike at each of the icosahedron's 12 corners. */
function nutTemplate() {
	const ico = clumpTemplate();
	const centre = [
		0,
		0,
		.5
	];
	const directions = ico.positions.map((p) => normalize([
		p[0],
		p[1],
		p[2] - .5
	]));
	const midpoints = /* @__PURE__ */ new Map();
	const midpoint = (a, b) => {
		const key = a < b ? `${a}-${b}` : `${b}-${a}`;
		let index = midpoints.get(key);
		if (index === void 0) {
			index = directions.push(normalize(add(directions[a], directions[b]))) - 1;
			midpoints.set(key, index);
		}
		return index;
	};
	const triangles = ico.triangles.flatMap(([a, b, c]) => {
		const [ab, bc, ca] = [
			midpoint(a, b),
			midpoint(b, c),
			midpoint(c, a)
		];
		return [
			[
				a,
				ab,
				ca
			],
			[
				b,
				bc,
				ab
			],
			[
				c,
				ca,
				bc
			],
			[
				ab,
				bc,
				ca
			]
		];
	});
	return orient({
		positions: directions.map((d, i) => add(centre, scale(d, i < 12 ? .5 : .36))),
		normals: directions,
		triangles
	});
}
/** Each Fruit Type's smooth profile (z, radius) along its axis, and its end points. */
var PROFILES = {
	round: {
		rings: [
			[.04, .22],
			[.2, .44],
			[.45, .5],
			[.7, .45],
			[.9, .28]
		],
		ends: [.1, 1]
	},
	pear: {
		rings: [
			[.08, .1],
			[.25, .18],
			[.45, .3],
			[.65, .4],
			[.82, .38],
			[.95, .2]
		],
		ends: [0, 1]
	},
	cone: {
		rings: [
			[.08, .2],
			[.22, .32],
			[.38, .36],
			[.54, .34],
			[.7, .28],
			[.86, .18]
		],
		ends: [0, 1],
		twist: .5
	},
	berry: {
		rings: [
			[.15, .36],
			[.5, .5],
			[.85, .36]
		],
		ends: [0, 1]
	}
};
/** Coarse profiles (low detail): two rings (berry one), a few flat facets. */
var COARSE = {
	round: [[.28, .48], [.72, .42]],
	pear: [[.3, .2], [.75, .4]],
	cone: [[.25, .32], [.65, .28]],
	berry: [[.5, .5]]
};
/** The default templates: each Fruit Type's own sides (Definitions without `fruit.sides`). */
var DEFAULT_SIDES = {
	round: 8,
	pear: 8,
	cone: 7,
	berry: 6
};
var templates = /* @__PURE__ */ new Map();
/** The template of a Fruit Type drawn with `sides` faces around (absent = the Type's own detail), cached. */
function fruitTemplate(type, sides) {
	const key = `${type}/${sides ?? ""}`;
	let template = templates.get(key);
	if (!template) {
		const coarse = sides !== void 0 && sides <= 5;
		if (type === "nut") template = coarse ? coarseNutTemplate() : nutTemplate();
		else {
			const { rings, ends, twist } = PROFILES[type];
			template = lathe(coarse ? COARSE[type] : rings, sides ?? DEFAULT_SIDES[type], ends, twist);
		}
		templates.set(key, template);
	}
	return template;
}
/** Low-detail chestnut husk: an icosahedron (its corners are the spikes). */
function coarseNutTemplate() {
	const ico = clumpTemplate();
	const directions = ico.positions.map((p) => normalize([
		p[0],
		p[1],
		p[2] - .5
	]));
	return orient({
		positions: directions.map((d) => add([
			0,
			0,
			.5
		], scale(d, .45))),
		normals: directions,
		triangles: ico.triangles
	});
}
// src/generator/growth.ts
/** Delay of a branch after its parent is grown, per unit of `attach` (lower branches sprout first). */
var BRANCH_STAGGER = .6;
/** Time a branch takes from sprouting to full size. */
var BRANCH_DURATION = 1;
var LEAF_DELAY = .3;
var LEAF_STAGGER = .5;
var LEAF_DURATION = .6;
/**
* When each part grows, as Growth windows (0..1) parallel to the skeleton arrays.
*
* Order: the trunk is there from Growth 0 (it only scales with the whole tree); a branch sprouts
* once its parent is fully grown, lower branches first and a Tip Branch at once. So a branch always
* sprouts from a fully-grown parent and never floats. Leaves don't wait for their twig: they unfold from
* Leaf Start and ride on their twig while it sprouts (see {@link leafWindow}, ADR 0020).
*
* Seed (within `variation.growth` = v): each branch's start is delayed by up to v/2 of its own window
* (its end stays put, so the order above holds), and the whole timeline is warped by `t^k`,
* k in 1 ± v (a monotone map that keeps 0 and 1). Together a window moves by less than v.
*/
function growthTiming(definition, seed, branches, leaves) {
	const raw = /* @__PURE__ */ new Map();
	const branchWindows = branches.map((branch) => {
		let window = {
			start: 0,
			end: 0
		};
		if (branch.parent !== null) {
			const start = raw.get(branch.parent).end + (branch.tip ? 0 : branch.attach) * BRANCH_STAGGER;
			window = {
				start,
				end: start + BRANCH_DURATION
			};
		}
		raw.set(branch.path, window);
		return window;
	});
	const leafWindows = leaves.map((leaf) => {
		const start = raw.get(leaf.branch).end + LEAF_DELAY + leaf.attach * LEAF_STAGGER;
		return {
			start,
			end: start + LEAF_DURATION
		};
	});
	const total = Math.max(0, ...branchWindows.map((w) => w.end), ...leafWindows.map((w) => w.end));
	const v = definition.variation.growth;
	const k = 1 + (2 * seedRandom(seed, "growth") - 1) * v;
	const warp = (t) => total > 0 ? pow(Math.min(1, t / total), k) : 0;
	const finish = (w, key) => {
		const delay = seedRandom(seed, `growth/${key}`) * (v / 2) * (w.end - w.start);
		return {
			start: warp(w.start + delay),
			end: warp(w.end)
		};
	};
	return {
		branches: branchWindows.map((w, i) => finish(w, branches[i].path)),
		leaves: leaves.map((leaf) => leafWindow(definition, seed, leaf))
	};
}
/**
* When one leaf unfolds (its own window; its size is also its twig's sprout progress, see `growPositions`):
* from `s = Leaf Start + stagger` to Growth 1. The stagger is up to `variation.growth` of the remaining
* range (1 - Leaf Start): half from the leaf's Seed, half from where it sits on its twig (`attach`, so
* leaves near the twig base come a little earlier). Used by every Detail Level, so they all agree.
*/
function leafWindow(definition, seed, leaf) {
	const leafStart = definition.leaves.growthStart ?? .1;
	const share = (seedRandom(seed, `growth/${leaf.id}`) + Math.min(Math.max(leaf.attach, 0), 1)) / 2;
	return {
		start: Math.min(leafStart + (1 - leafStart) * definition.variation.growth * share, 1),
		end: 1
	};
}
/**
* How each leaf grows, for its mesh: its own window (`leafWindows`, parallel to `leaves`) and the sprout
* of the twig it rides on (the window in `branchWindows`, parallel to `branches`, and the twig's base point).
*/
function leafGrowth(leaves, leafWindows, branches, branchWindows) {
	const twigs = new Map(branches.map((branch, i) => [branch.path, {
		window: branchWindows[i],
		origin: branch.points[0].position
	}]));
	return leaves.map((leaf, l) => {
		const twig = twigs.get(leaf.branch);
		return {
			leaf: leafWindows[l],
			twig: twig.window,
			twigOrigin: twig.origin
		};
	});
}
// src/generator/mesh.ts
/**
* Sweeps a ring of `sides` vertices along a branch's points, using parallel-transport
* frames so branches in any direction get even rings, and caps the tip. A Stem (`stem` given)
* sinks its base ring below the ground and widens by its Root Flare; its skeleton is never changed.
*/
function sweepBranch(branch, sides, random, season = {
	shift: 0,
	coverageRank: 0,
	blossomRank: 0
}, growth = {
	start: 0,
	end: 0
}, sway, stem) {
	const pts = branch.points;
	const rings = stem && stem.flare > 0 ? flaredRings(branch, stem) : plainRings(branch);
	const ringSize = sides + 1;
	const vertexCount = rings.length * ringSize + 1;
	const positions = new Float32Array(vertexCount * 3);
	const normals = new Float32Array(vertexCount * 3);
	const uvs = new Float32Array(vertexCount * 2);
	const indices = [];
	const attributes = createAttributes(vertexCount);
	const part = {
		level: branch.level,
		attach: branch.attach,
		random,
		origin: pts[0].position,
		season,
		growth,
		sway
	};
	let v = 0;
	rings.forEach(({ position, radius, tangent, normal, binormal, along, slope }, r) => {
		for (let s = 0; s <= sides; s++) {
			const angle = s % sides / sides * Math.PI * 2;
			const radial = add(scale(normal, cos(angle)), scale(binormal, sin(angle)));
			const vertex = add(position, scale(radial, radius));
			if (stem && r === 0) vertex[1] -= BASE_SINK * pts[0].radius;
			positions.set(vertex, v * 3);
			normals.set(normalize(add(radial, scale(tangent, slope))), v * 3);
			uvs.set([s / sides, along], v * 2);
			writePart(attributes, v, part, along, radius);
			v++;
		}
	});
	for (let r = 0; r < rings.length - 1; r++) for (let s = 0; s < sides; s++) {
		const a = r * ringSize + s;
		const b = a + 1;
		const c = a + ringSize;
		const d = c + 1;
		indices.push(a, b, c, b, d, c);
	}
	const tip = v;
	positions.set(pts[pts.length - 1].position, tip * 3);
	normals.set(rings[rings.length - 1].tangent, tip * 3);
	uvs.set([.5, 1], tip * 2);
	writePart(attributes, tip, part, 1);
	const lastRing = (rings.length - 1) * ringSize;
	for (let s = 0; s < sides; s++) indices.push(lastRing + s, lastRing + s + 1, tip);
	return {
		positions,
		normals,
		uvs,
		indices: Uint32Array.from(indices),
		attributes
	};
}
/** A ring at every skeleton point. Radius change per unit length tilts the normals of a tapered branch towards its tip. */
function plainRings(branch) {
	const pts = branch.points;
	const frames = branchFrames(branch);
	const slope = (pts[0].radius - pts[pts.length - 1].radius) / Math.max(pathLength(branch), 1e-6);
	return pts.map(({ position, radius }, r) => ({
		position,
		radius,
		...frames[r],
		along: r / (pts.length - 1),
		slope
	}));
}
/**
* A Stem's rings with its Root Flare: `sections` extra rings in the bottom {@link FLARE_ZONE} of its
* length, closer together towards the base, and every ring in that zone widened by a multiplier that
* eases from 1 at the top of the zone to 1 + {@link FLARE_WIDTH} × flare at the base (quadratic, so
* the flare leaves the trunk without a crease). Normals follow the flared surface.
*/
function flaredRings(branch, { flare, sections }) {
	const pts = branch.points;
	const total = Math.max(pathLength(branch), 1e-6);
	const zone = FLARE_ZONE * total;
	const slope = (pts[0].radius - pts[pts.length - 1].radius) / total;
	const extra = Array.from({ length: sections }, (_, k) => zone * ((k + 1) / sections) * ((k + 1) / sections));
	const points = [];
	let walked = 0;
	for (let i = 0; i < pts.length; i++) {
		const a = pts[i];
		points.push({
			...a,
			along: i / (pts.length - 1),
			distance: walked
		});
		if (i === pts.length - 1) break;
		const b = pts[i + 1];
		const segment = length(sub(b.position, a.position));
		const gap = 1e-6 * total;
		for (const d of extra) if (d > walked + gap && d < walked + segment - gap) {
			const f = (d - walked) / segment;
			points.push({
				position: lerp(a.position, b.position, f),
				radius: a.radius + (b.radius - a.radius) * f,
				along: (i + f) / (pts.length - 1),
				distance: d
			});
		}
		walked += segment;
	}
	const frames = branchFrames({
		...branch,
		points
	});
	const width = FLARE_WIDTH * flare;
	return points.map(({ position, radius, along, distance }, r) => {
		const u = Math.max(1 - distance / zone, 0);
		const multiplier = 1 + width * u * u;
		return {
			position,
			radius: radius * multiplier,
			...frames[r],
			along,
			slope: slope * multiplier + radius * 2 * width * u / zone
		};
	});
}
/** Concatenates geometry buffers into one (indices are offset). */
function mergeBuffers(parts) {
	const vertexCount = parts.reduce((n, p) => n + p.positions.length / 3, 0);
	const indexCount = parts.reduce((n, p) => n + p.indices.length, 0);
	const out = {
		positions: new Float32Array(vertexCount * 3),
		normals: new Float32Array(vertexCount * 3),
		uvs: new Float32Array(vertexCount * 2),
		indices: new Uint32Array(indexCount),
		attributes: createAttributes(vertexCount)
	};
	let v = 0;
	let i = 0;
	for (const part of parts) {
		out.positions.set(part.positions, v * 3);
		out.normals.set(part.normals, v * 3);
		out.uvs.set(part.uvs, v * 2);
		for (const [name, attribute] of Object.entries(out.attributes)) attribute.array.set(part.attributes[name].array, v * attribute.itemSize);
		for (let k = 0; k < part.indices.length; k++) out.indices[i + k] = part.indices[k] + v;
		v += part.positions.length / 3;
		i += part.indices.length;
	}
	return out;
}
// src/generator/occlusion.ts
/**
* Structural Occlusion (GLOSSARY): how open each vertex is to the sky, from the tree's own shape.
* 0 = fully occluded, 1 = open. A deterministic mix (a product) of two terms, both measured on the fully
* grown tree with every leaf on it (so it is the same in every Season and at every Growth):
*
* - crown depth: how deep the vertex sits inside the Crown Volume (`1 - crownDistance`, 0 at the shell);
* - leaf cover above: the leaf area above the vertex, from a coarse voxel grid of leaf area, summed
*   upwards (as a leaf area index) and turned into openness, which falls from 1 towards FLOOR as it grows.
*
* No randomness and no ray tracing; only + - * / and sqrt, so the same numbers on every machine.
* The Definition's `strength` is not used here: the material mixes it in (`aoNode`).
*/
/** Grid cells along the largest extent of the leaves. */
var CELLS = 12;
/** Empty cells around the leaves, so the grid's edge (and the horizontal blur's spill) reads as open sky. */
var PAD = 2;
/** How fast the cover above darkens: openness `FLOOR + (1 - FLOOR) / (1 + COVER × leaf area per ground area above)`. */
var COVER = .3;
/** The openness under an endless canopy: light still bounces in from the sides and the ground. */
var FLOOR = .3;
/** How much darker the very centre of the Crown Volume is than its shell (before the cover above). */
var DEPTH = .4;
/**
* Adds `aOcclusion` (1 float per vertex) to each of `parts` (wood, leaves, Fruit). A tree without leaves
* has no crown to hide under: every vertex is open (1).
*/
function bakeOcclusion(parts, leaves, crown) {
	const cover = leaves.indices.length > 0 ? coverAbove(leaves) : null;
	for (const part of parts) {
		const p = part.positions;
		const array = new Float32Array(p.length / 3);
		if (cover) {
			const point = [
				0,
				0,
				0
			];
			for (let v = 0; v < array.length; v++) {
				point[0] = p[v * 3];
				point[1] = p[v * 3 + 1];
				point[2] = p[v * 3 + 2];
				const depth = Math.max(0, 1 - crownDistance(crown, point));
				array[v] = (1 - DEPTH * depth) * (FLOOR + .7 / (1 + COVER * cover(point)));
			}
		} else array.fill(1);
		part.attributes.aOcclusion = {
			array,
			itemSize: 1
		};
	}
}
/**
* The leaf area above a point per unit of ground area (a leaf area index, 0 above the crown), as a
* function. Leaf triangles are binned by centroid into a grid of cubes, blurred a little sideways (the
* sky is a hemisphere, not a point overhead), summed from the top down and sampled trilinearly.
*/
function coverAbove(leaves) {
	const p = leaves.positions;
	const min = [
		Infinity,
		Infinity,
		Infinity
	];
	const max = [
		-Infinity,
		-Infinity,
		-Infinity
	];
	for (let o = 0; o < p.length; o += 3) for (let i = 0; i < 3; i++) {
		min[i] = Math.min(min[i], p[o + i]);
		max[i] = Math.max(max[i], p[o + i]);
	}
	const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-6) / CELLS;
	const origin = min.map((m) => m - PAD * size);
	const [nx, ny, nz] = [
		0,
		1,
		2
	].map((i) => Math.ceil((max[i] - min[i]) / size) + 1 + 4);
	const at = (x, y, z) => (y * nz + z) * nx + x;
	const cell = (value, i, n) => Math.min(n - 1, Math.max(0, Math.floor((value - origin[i]) / size)));
	let area = new Float64Array(nx * ny * nz);
	const idx = leaves.indices;
	for (let t = 0; t < idx.length; t += 3) {
		const a = idx[t] * 3;
		const b = idx[t + 1] * 3;
		const c = idx[t + 2] * 3;
		const u = [
			p[b] - p[a],
			p[b + 1] - p[a + 1],
			p[b + 2] - p[a + 2]
		];
		const w = [
			p[c] - p[a],
			p[c + 1] - p[a + 1],
			p[c + 2] - p[a + 2]
		];
		const cx = u[1] * w[2] - u[2] * w[1];
		const cy = u[2] * w[0] - u[0] * w[2];
		const cz = u[0] * w[1] - u[1] * w[0];
		const triangle = Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
		const centre = [
			0,
			1,
			2
		].map((i) => (p[a + i] + p[b + i] + p[c + i]) / 3);
		area[at(cell(centre[0], 0, nx), cell(centre[1], 1, ny), cell(centre[2], 2, nz))] += triangle / (size * size);
	}
	for (const [dx, dz] of [[1, 0], [0, 1]]) {
		const blurred = new Float64Array(area.length);
		for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
			const here = area[at(x, y, z)];
			const before = x - dx >= 0 && z - dz >= 0 ? area[at(x - dx, y, z - dz)] : 0;
			const after = x + dx < nx && z + dz < nz ? area[at(x + dx, y, z + dz)] : 0;
			blurred[at(x, y, z)] = (before + 2 * here + after) / 4;
		}
		area = blurred;
	}
	const above = new Float64Array(area.length);
	for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
		let sum = 0;
		for (let y = ny - 1; y >= 0; y--) {
			const own = area[at(x, y, z)];
			above[at(x, y, z)] = sum + own / 2;
			sum += own;
		}
	}
	return (q) => {
		const f = [
			0,
			1,
			2
		].map((i) => (q[i] - origin[i]) / size - .5);
		const n = [
			nx,
			ny,
			nz
		];
		const lo = [];
		const t = [];
		for (let i = 0; i < 3; i++) {
			const g = Math.min(n[i] - 1, Math.max(0, f[i]));
			lo[i] = Math.min(n[i] - 2, Math.floor(g));
			t[i] = g - lo[i];
		}
		let value = 0;
		for (let k = 0; k < 8; k++) {
			const x = lo[0] + (k & 1);
			const y = lo[1] + (k >> 1 & 1);
			const z = lo[2] + (k >> 2 & 1);
			const weight = (k & 1 ? t[0] : 1 - t[0]) * (k >> 1 & 1 ? t[1] : 1 - t[1]) * (k >> 2 & 1 ? t[2] : 1 - t[2]);
			value += weight * above[at(x, y, z)];
		}
		return value;
	};
}
// src/generator/roots.ts
var DEG = Math.PI / 180;
/** Seed range of each Root's place around its Stem: ± this fraction of the gap between Roots. */
var ROOT_JITTER = .25;
/** Where a Root starts: this fraction of the trunk radius out from the Stem's centre, inside the Root Flare. */
var ROOT_START_OUT = .5;
/** ... and this many of the Root's own radii above the ground (it sits on the ground there), so its top blends into the flare. */
var ROOT_START_UP = 1;
/** How far `bend` = 1 turns a Root sideways per section (at most), radians. */
var ROOT_BEND_TURN = .5;
/** A Root tapers as (1 − t)^this along its length (t = 0 base .. 1 tip): below 1 it stays thick longer, then comes to a point. */
var ROOT_TAPER = .6;
/** A Root's tip ends at least this many of its base radii below the ground (it curves down to get there). */
var ROOT_TIP_DEPTH = 1;
/** Sides around a Root while `roots.sides` is absent: about two thirds of the trunk's. */
var rootSides = (definition) => definition.roots?.sides ?? Math.max(3, Math.round(definition.trunk.sides * 2 / 3));
/**
* The part of the circle around a Stem its Roots are spread evenly over: azimuths `from` .. `from` +
* `width` radians, measured from the horizontal unit vector `out` ([x, z]) round towards +z. A single
* Stem's Roots go all the way round, starting at the Seed's `turn`. Of several Stems (standing in a
* ring round the origin), each one's Roots cover only the half-circle facing `out`, away from the ring
* centre, so they don't pile up between the Stems.
*/
function rootArc(definition, stem, turn) {
	const [x, , z] = stem.points[0].position;
	const away = hypot3(x, 0, z);
	if ((definition.trunk.stems ?? 1) <= 1 || away === 0) return {
		out: [1, 0],
		from: turn,
		width: Math.PI * 2
	};
	return {
		out: [x / away, z / away],
		from: -Math.PI / 2,
		width: Math.PI
	};
}
/** The horizontal unit vector ([x, z]) at `azimuth` in `arc`. */
function toward(arc, azimuth) {
	const [c, s] = [cos(azimuth), sin(azimuth)];
	const [ox, oz] = arc.out;
	return [ox * c - oz * s, oz * c + ox * s];
}
/**
* Grows the Roots (ADR 0007) of every Stem in `stems` (the Stems left after the Sculpt pass, as
* they are after it: a deleted Stem has none, a moved one keeps them at its base, a scaled one
* scales them with its length). Stem `<p>`'s Roots are `<p>/r0`, `<p>/r1`, ...; Root i draws only
* from `random.fork('roots/<p>/<i>')` and the Stem's turn from `random.fork('roots/<p>')`, so Roots
* never change the wood, leaves or Fruit, and one Stem's Sculpts never change another's Roots.
*/
function growRoots(definition, stems, random) {
	const roots = definition.roots;
	if (!roots) return [];
	return stems.flatMap((stem) => {
		const arc = rootArc(definition, stem, random.fork(`roots/${stem.path}`).range(0, Math.PI * 2));
		return Array.from({ length: roots.count }, (_, i) => {
			const r = random.fork(`roots/${stem.path}/${i}`);
			const azimuth = arc.from + (i + .5 + r.range(-.25, ROOT_JITTER)) / roots.count * arc.width;
			return growRoot(`${stem.path}/r${i}`, stem, roots, arc, azimuth, r);
		});
	});
}
/**
* One Root: from just inside the Stem's Root Flare, slightly above the Stem's base (the ground), it runs out towards
* `azimuth` (in `arc`) and down at `angle`, turns sideways by up to `bend` per section, and tapers to a point.
* If the dive alone would not take its tip below the ground, it curves down (more towards the tip) until it does.
*/
function growRoot(path, stem, roots, arc, azimuth, r) {
	const base = stem.points[0];
	const sections = roots.sections ?? 4;
	const length = pathLength(stem) * roots.length * (1 + r.range(-roots.lengthVariation, roots.lengthVariation));
	const radius = base.radius * roots.radius;
	const step = length / sections;
	const pitch = roots.angle * DEG;
	const [outX, outZ] = toward(arc, azimuth);
	let heading = azimuth;
	let position = [
		base.position[0] + outX * base.radius * ROOT_START_OUT,
		base.position[1] + radius * ROOT_START_UP,
		base.position[2] + outZ * base.radius * ROOT_START_OUT
	];
	const positions = [position];
	for (let s = 0; s < sections; s++) {
		const [x, z] = toward(arc, heading);
		position = [
			position[0] + step * cos(pitch) * x,
			position[1] - step * sin(pitch),
			position[2] + step * cos(pitch) * z
		];
		positions.push(position);
		heading += r.range(-1, 1) * roots.bend * ROOT_BEND_TURN;
	}
	const drop = Math.max(0, positions[sections][1] + ROOT_TIP_DEPTH * radius);
	const points = positions.map(([x, y, z], s) => {
		const t = s / sections;
		return {
			position: [
				x,
				y - drop * t * t,
				z
			],
			radius: radius * pow(1 - t, ROOT_TAPER)
		};
	});
	const direction = [
		cos(pitch) * outX,
		-sin(pitch),
		cos(pitch) * outZ
	];
	return {
		path,
		parent: stem.path,
		level: 0,
		attach: 0,
		direction,
		points
	};
}
// src/generator/sculpt.ts
/**
* The Sculpt pass (ADR 0003): hand edits stored in the Definition, applied after the procedural
* skeleton is grown and before leaves, Growth timing, Wind weights and meshes are derived from it.
* So a sculpted part still grows, changes with the Season and sways like any other.
*
* A Sculpt only applies on the Seed it was made on; every other Seed ignores it. Sculpts apply in
* Definition order. A Sculpt whose path does not exist (any more) for this Seed is skipped.
*/
function sculptsFor(definition, seed) {
	return definition.sculpts.filter((s) => s.seed === seed);
}
/** True if `path` is `root` or grows from it (its descendants). */
var inSubtree = (path, root) => path === root || path.startsWith(`${root}.`);
/**
* Applies the branch Sculpts to the skeleton branches (returns a new array, paths unchanged):
* - `delete` drops the branch and everything growing from it;
* - `move` rotates (Euler XYZ, radians, three.js convention, in tree space) and scales the branch
*   and everything growing from it about the branch base. `scale` scales lengths; radii stay.
*/
function sculptBranches(branches, sculpts) {
	let out = branches;
	for (const sculpt of sculpts) if (sculpt.action === "delete") out = out.filter((b) => !inSubtree(b.path, sculpt.path));
	else if (sculpt.action === "move") {
		const root = out.find((b) => b.path === sculpt.path);
		if (!root) continue;
		const base = root.points[0].position;
		const rotate = eulerXYZ(sculpt.rotation);
		const move = (p) => add(base, rotate(scale(sub(p, base), sculpt.scale)));
		out = out.map((b) => inSubtree(b.path, sculpt.path) ? {
			...b,
			direction: rotate(b.direction),
			points: b.points.map((p) => ({
				position: move(p.position),
				radius: p.radius
			}))
		} : b);
	}
	return out;
}
/**
* Applies the `leaves` Sculpts (painting): each sets the coverage (0..1) of a branch and everything
* growing from it; a later Sculpt on a sub-branch overrides it there. A leaf is kept while its own
* stable random number (from the Seed and leaf id) is below its coverage, so painting more coverage
* only ever adds leaves. Season coverage then applies on top of the kept leaves as usual.
*/
function sculptLeaves(leaves, sculpts, seed) {
	const painted = sculpts.filter((s) => s.action === "leaves");
	if (painted.length === 0) return leaves;
	return leaves.filter((leaf) => {
		let coverage = 1;
		for (const s of painted) if (inSubtree(leaf.branch, s.path)) coverage = s.coverage;
		return seedRandom(seed, `sculpt/${leaf.id}`) < coverage;
	});
}
/** The rotation of a three.js `Euler(x, y, z, 'XYZ')` (matrix Rx * Ry * Rz) as a function on vectors. */
function eulerXYZ([x, y, z]) {
	const [a, b, c, d, e, f] = [
		cos(x),
		sin(x),
		cos(y),
		sin(y),
		cos(z),
		sin(z)
	];
	const [ae, af, be, bf] = [
		a * e,
		a * f,
		b * e,
		b * f
	];
	const m = [
		c * e,
		-c * f,
		d,
		af + be * d,
		ae - bf * d,
		-b * c,
		bf - ae * d,
		be + af * d,
		a * c
	];
	return ([vx, vy, vz]) => [
		m[0] * vx + m[1] * vy + m[2] * vz,
		m[3] * vx + m[4] * vy + m[5] * vz,
		m[6] * vx + m[7] * vy + m[8] * vz
	];
}
// src/generator/index.ts
/**
* The Generator: a pure function from a (parsed) Tree Definition and a Seed to tree data.
* No three.js, no GPU, no globals; runs in Node. Same input, same output, on every machine.
*
* Each part of the tree draws from its own `random.fork(<part>)` stream so that adding
* a new part never shifts the numbers of an existing one.
*/
function generateTree(definition, seed) {
	const random = createRandom(seed);
	const sculpts = sculptsFor(definition, seed);
	const branches = sculptBranches(growStemsAndBranches(definition, random), sculpts);
	const sidesOf = (level) => level === 0 ? definition.trunk.sides : definition.branches[level - 1].sides;
	const leaves = sculptLeaves(placeLeaves(definition, branches, random.fork("leaves")), sculpts, seed);
	const fruit = placeFruit(definition, branches, random.fork("fruit"));
	const roots = growRoots(definition, branches.filter((b) => b.parent === null), random);
	const partGrowth = growthTiming(definition, seed, branches, leaves);
	const growth = {
		...partGrowth,
		fruit: fruitGrowth(seed, fruit, new Map(branches.map((b, i) => [b.path, partGrowth.branches[i]]))),
		roots: roots.map(() => ({
			start: 0,
			end: 0
		}))
	};
	const stemSweep = {
		flare: definition.trunk.flare ?? 0,
		sections: definition.trunk.flareSections ?? 3
	};
	const sway = branchSway(branches, definition.branches.length);
	const woodSeason = woodSeasonAttribute(seed, definition.variation);
	const wood = mergeBuffers([...branches.map((b, i) => sweepBranch(b, sidesOf(b.level), seedRandom(seed, b.path), woodSeason, growth.branches[i], sway.get(b.path), b.parent === null ? stemSweep : void 0)), ...roots.map((root, i) => sweepBranch(root, rootSides(definition), seedRandom(seed, root.path), woodSeason, growth.roots[i]))]);
	const leafBuffers = shapedLeafGeometry(leaves, definition.leaves, definition.branches.length + 1, seed, definition.variation, leafGrowth(leaves, growth.leaves, branches, growth.branches), sway);
	const fruitBuffers = fruitGeometry(fruit, definition.fruit ?? { type: "round" }, definition.branches.length + 2, seed, definition.variation, growth.fruit, sway);
	const skeleton = {
		branches,
		leaves,
		fruit,
		roots
	};
	writeTrunkSway(wood, trunkHeight(skeleton));
	writeTrunkSway(leafBuffers, trunkHeight(skeleton));
	writeTrunkSway(fruitBuffers, trunkHeight(skeleton));
	const crown = crownVolume(leafBuffers.positions, branches);
	if (definition.materials.occlusion) bakeOcclusion([
		wood,
		leafBuffers,
		fruitBuffers
	], leafBuffers, crown);
	return {
		seed,
		skeleton,
		wood,
		leaves: leafBuffers,
		fruit: fruitBuffers,
		growth,
		crown
	};
}
/**
* Height of the tallest (possibly Sculpted) Stem: the scale of a tree's Wind sway. For an upright
* trunk that is its tip. A Sculpt may delete every Stem (an empty tree, nothing sways); it is then 1.
*/
function trunkHeight(skeleton) {
	const stems = skeleton.branches.filter((b) => b.parent === null);
	if (stems.length === 0) return 1;
	return Math.max(...stems.flatMap((stem) => stem.points.map((p) => p.position[1])));
}
/** Stable 32-bit hash (hex) of the generated geometry buffers, for determinism checks. */
function hashGeometry(geometry) {
	return hex(hashBuffers(geometry));
}
/** Stable hash of a tree's generated geometry (wood, leaves and, if any, Fruit). */
function hashTreeData(data) {
	const h = hashBuffers(data.leaves, hashBuffers(data.wood));
	return hex(data.fruit.positions.length > 0 ? hashBuffers(data.fruit, h) : h);
}
function hashBuffers(geometry, h) {
	const arrays = [
		geometry.positions,
		geometry.normals,
		geometry.uvs,
		geometry.colors,
		geometry.indices
	];
	for (const name of Object.keys(geometry.attributes).sort()) arrays.push(geometry.attributes[name].array);
	for (const array of arrays) if (array) h = hashBytes(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), h);
	return h;
}
var hex = (h) => h.toString(16).padStart(8, "0");
// src/styles/material-features.ts
/**
* Suggested Material Features for each built-in Style (like `SUGGESTED_TREE_EFFECTS`). Nothing uses
* them by default; pass one to {@link withMaterialFeatures} to opt a Definition in.
*
* Tuned against the e2e screenshots (e2e/material-features.spec.ts). Structural Occlusion only darkens
* ambient light, so it is set high; translucency stays low enough that a crown against the sun keeps its shape.
*/
var SUGGESTED_MATERIAL_FEATURES = {
	"low-poly": {
		crownNormals: .5,
		occlusion: { strength: .8 }
	},
	stylized: {
		crownNormals: 1,
		translucency: {
			strength: .3,
			edge: .8,
			ambient: .2
		},
		occlusion: { strength: .9 }
	},
	realistic: {
		crownNormals: .6,
		translucency: {
			strength: .45,
			edge: .7,
			ambient: .25
		},
		occlusion: { strength: .9 }
	},
	painterly: {
		crownNormals: .3,
		translucency: {
			strength: .3,
			edge: .8,
			ambient: .15
		},
		occlusion: { strength: .35 }
	},
	whimsical: {
		crownNormals: 1,
		occlusion: { strength: .7 }
	},
	"stylized-painterly": {
		crownNormals: .3,
		translucency: {
			strength: .3,
			edge: .8,
			ambient: .15
		},
		occlusion: { strength: .35 }
	},
	enchanted: {
		crownNormals: .4,
		translucency: {
			strength: .6,
			edge: .8,
			ambient: .2
		},
		occlusion: { strength: .8 }
	}
};
/**
* The Material Features a Tree Definition has (`materials.leaf.crownNormals`, `materials.leaf.translucency`,
* `materials.occlusion`), in the shape {@link withMaterialFeatures} takes. A feature that is absent is left
* out; the values are the Definition's own (not copies).
*/
function materialFeaturesOf(definition) {
	const { crownNormals, translucency } = definition.materials.leaf;
	const { occlusion } = definition.materials;
	return {
		...crownNormals === void 0 ? {} : { crownNormals },
		...translucency === void 0 ? {} : { translucency },
		...occlusion === void 0 ? {} : { occlusion }
	};
}
/**
* Returns a new Tree Definition whose Material Features are exactly `features`: each feature given is
* set, each feature left out is switched off (`{}` switches them all off). Everything else is kept. The
* input is not changed. Throws a TreeDefinitionError for an out-of-range value.
*
* ```ts
* const tree = createTree(withMaterialFeatures(stylized.broadleaf, SUGGESTED_MATERIAL_FEATURES.stylized));
* ```
*/
function withMaterialFeatures(definition, features) {
	const parsed = parseDefinition(definition);
	const leaf = { ...parsed.materials.leaf };
	delete leaf.crownNormals;
	delete leaf.translucency;
	const materials = { ...parsed.materials };
	delete materials.occlusion;
	const { crownNormals, translucency, occlusion } = features;
	return parseDefinition({
		...parsed,
		materials: {
			...materials,
			leaf: {
				...leaf,
				...crownNormals === void 0 ? {} : { crownNormals },
				...translucency === void 0 ? {} : { translucency: { ...translucency } }
			},
			...occlusion === void 0 ? {} : { occlusion: { ...occlusion } }
		}
	});
}
// src/styles/names.ts
/** Every built-in Style: its display label and the shading its Definitions use (one shading per Style). */
var STYLES = {
	"low-poly": {
		label: "Low-poly",
		shading: "flat"
	},
	stylized: {
		label: "Stylized",
		shading: "toon"
	},
	realistic: {
		label: "Realistic",
		shading: "standard"
	},
	painterly: {
		label: "Painterly",
		shading: "painted"
	},
	whimsical: {
		label: "Whimsical",
		shading: "whimsical"
	},
	enchanted: {
		label: "Enchanted",
		shading: "enchanted"
	},
	"stylized-painterly": {
		label: "Stylized Painterly",
		shading: "stylized-painted"
	}
};
/** Names of all built-in Styles. */
var STYLE_NAMES = Object.keys(STYLES);
/** Display label of a built-in Style, e.g. 'Low-poly'. */
function styleLabel(name) {
	return STYLES[name].label;
}
/** The shading a built-in Style draws with. */
function styleShading(name) {
	return STYLES[name].shading;
}
/** The built-in Style a Definition was drawn in, recognised by its `materials.shading`. */
function styleOfShading(shading) {
	return STYLE_NAMES.find((name) => STYLES[name].shading === shading);
}



  // === [4/5] apply-BtyRImeV.js ===
// src/styles/realistic/textures.ts
/**
* The realistic Style's texture files, as relative URLs (resolved against the texture base path).
* All made by scripts/generate-textures.mjs. `bark`/`barkNormal` are the furrowed pair, `leaf` the
* broad card and `needles` the needle card (the generic broadleaf / conifer use these).
*/
var TEXTURES = {
	bark: "realistic/bark.png",
	barkNormal: "realistic/bark-normal.png",
	leaf: "realistic/leaf.png",
	needles: "realistic/needles.png"
};
/** The alpha-cut leaf card texture for each Leaf Type. */
var LEAF_TEXTURES$2 = {
	broad: TEXTURES.leaf,
	lobed: "realistic/leaf-lobed.png",
	palmate: "realistic/leaf-palmate.png",
	compound: "realistic/leaf-compound.png",
	needle: TEXTURES.needles,
	scale: "realistic/scale.png"
};
/** The colour + normal map pair for each Bark Type. */
var BARK_TEXTURES$1 = {
	furrowed: {
		map: TEXTURES.bark,
		normalMap: TEXTURES.barkNormal
	},
	smooth: {
		map: "realistic/bark-smooth.png",
		normalMap: "realistic/bark-smooth-normal.png"
	},
	papery: {
		map: "realistic/bark-papery.png",
		normalMap: "realistic/bark-papery-normal.png"
	},
	fibrous: {
		map: "realistic/bark-fibrous.png",
		normalMap: "realistic/bark-fibrous-normal.png"
	},
	plated: {
		map: "realistic/bark-plated.png",
		normalMap: "realistic/bark-plated-normal.png"
	}
};
// src/styles/painterly/height.ts
/**
* Real heights (metres, see {@link treeHeight}) of the lowest and the tallest Species in the catalogue
* (juniper and redwood, with their Tip Branches), drawn in Painterly before scaling. A test keeps them in step with the Species.
*/
var CATALOGUE_HEIGHTS = {
	min: 5.45,
	max: 16.22
};
/**
* Where the catalogue's real heights land. Inside 2-4 m by the Seed's variation of a tree's height
* (up to about ±7 % around the mean), so every Seed of every Species stays within 2-4 m.
*/
var PAINTERLY_HEIGHTS = {
	min: 2.2,
	max: 3.8
};
/** Seeds whose mean height is a tree's height. */
var SEEDS = [
	1,
	2,
	3
];
/** Heights already measured, by Definition (JSON): `Style.apply` runs again on every React render. */
var measured = /* @__PURE__ */ new Map();
var MEASURED_MAX = 64;
/** Mean height (metres) of the fully grown tree (top of its wood, leaves and Fruit) over a few Seeds. */
function treeHeight(definition) {
	const key = JSON.stringify(definition);
	const known = measured.get(key);
	if (known !== void 0) return known;
	const height = measureHeight(definition);
	if (measured.size >= MEASURED_MAX) measured.delete(measured.keys().next().value);
	measured.set(key, height);
	return height;
}
function measureHeight(definition) {
	let sum = 0;
	for (const seed of SEEDS) {
		const data = generateTree(definition, seed);
		let top = 0;
		for (const { positions } of [
			data.wood,
			data.leaves,
			data.fruit
		]) for (let i = 1; i < positions.length; i += 3) top = Math.max(top, positions[i]);
		sum += top;
	}
	return sum / SEEDS.length;
}
/**
* The Painterly height for a real height: linear from the catalogue's range into the Painterly range, clamped.
* Monotonic for any height (a taller tree never ends lower), so it is applied to every real-sized tree,
* however tall; trees already sized for Painterly are recognised by their `styleScale`, not by their height.
*/
function painterlyHeight(height) {
	const t = Math.min(1, Math.max(0, (height - CATALOGUE_HEIGHTS.min) / (CATALOGUE_HEIGHTS.max - CATALOGUE_HEIGHTS.min)));
	return PAINTERLY_HEIGHTS.min + t * (PAINTERLY_HEIGHTS.max - PAINTERLY_HEIGHTS.min);
}
/** Scales a tree uniformly by `factor`: every length in metres; every other length is a fraction of one. Pure. */
function scaleDefinition(definition, factor) {
	const { trunk, leaves, fruit, materials } = definition;
	const { groundTint } = materials.bark;
	return parseDefinition({
		...definition,
		trunk: {
			...trunk,
			length: trunk.length * factor,
			radius: trunk.radius * factor
		},
		leaves: {
			...leaves,
			size: leaves.size * factor
		},
		...fruit && { fruit: {
			...fruit,
			size: fruit.size * factor
		} },
		materials: {
			...materials,
			bark: {
				...materials.bark,
				...groundTint && { groundTint: {
					...groundTint,
					height: groundTint.height * factor
				} }
			}
		}
	});
}
/**
* Scales a real-sized tree to its Painterly height and records the scale in `styleScale`. A tree that
* already has a `styleScale` is Painterly-sized (scaled before, or one of Painterly's own Definitions,
* possibly drawn in another Style since) and is kept as is: Painterly never shrinks a tree twice.
*/
function compressHeight(definition) {
	if (definition.styleScale !== void 0) return definition;
	const height = treeHeight(definition);
	const factor = painterlyHeight(height) / height;
	return {
		...scaleDefinition(definition, factor),
		styleScale: factor
	};
}
// src/styles/fantasy.ts
/** When an evergreen holds its colours: the Stylized evergreen's timing. */
var EVERGREEN_TIMING = {
	full: .2,
	fall: .55,
	bare: .75
};
/**
* The Season moments a palette is timed to, from the leaf coverage track: `full` when the leaves are
* first fully out, `fall` when they start to drop, `bare` when the coverage reaches its lowest. A track
* whose coverage never falls is an evergreen's.
*/
function leafTiming(coverage) {
	const values = coverage.map((k) => k.value);
	const max = Math.max(...values);
	const full = coverage.findIndex((k) => k.value === max);
	let fall = full;
	while (fall + 1 < coverage.length && coverage[fall + 1].value === max) fall++;
	const after = coverage.slice(fall + 1);
	if (!after.length) return {
		...EVERGREEN_TIMING,
		evergreen: true
	};
	const min = Math.min(...after.map((k) => k.value));
	const bare = after.find((k) => k.value === min);
	return {
		full: coverage[full].t,
		fall: coverage[fall].t,
		bare: bare.t,
		evergreen: false
	};
}
/** A palette's leaf colour keyframes: spring at Season 0, summer while full, autumn as the leaves fall. */
function leafColorOf(palette, { full, fall, bare }) {
	const turned = fall + (bare - fall) * .4;
	const hold = Math.max(turned, .97);
	return [
		{
			t: 0,
			value: palette.spring
		},
		{
			t: full,
			value: palette.summer
		},
		{
			t: fall,
			value: palette.summer
		},
		{
			t: turned,
			value: palette.autumn
		},
		{
			t: hold,
			value: palette.autumn
		},
		{
			t: 1,
			value: palette.spring
		}
	];
}
/**
* The Season Profile of `season` in a Fantasy Style: its Leaf Palettes and leaf colours replaced by the
* recipe's, timed to its own leaf coverage; coverage, blossom and Fruit are kept.
*/
function fantasySeason(recipe, season) {
	const timing = leafTiming(season.leafCoverage);
	const leafPalettes = recipe.palettes(timing.evergreen).map((palette) => ({
		leafColor: leafColorOf(palette, timing),
		accent: palette.accent
	}));
	return {
		...season,
		leafColor: leafPalettes[0].leafColor,
		leafPalettes
	};
}
/**
* Writes a Fantasy Style's recipe onto a Definition drawn in its look: the Twist per depth for the tree's
* Form, the bark colour, the Season leaf colours and Leaf Palettes, and the Inner Glow (dropped when the
* Style has none, so switching Enchanted -> Whimsical leaves no glow behind). Every other field is kept. Pure.
*/
function applyFantasy(recipe, definition, form) {
	const materials = { ...definition.materials };
	delete materials.innerGlow;
	return {
		...applyTwist(recipe.twist, definition, form),
		materials: {
			...materials,
			bark: {
				...definition.materials.bark,
				color: recipe.barkColor
			},
			...recipe.innerGlow && { innerGlow: { ...recipe.innerGlow } }
		},
		season: fantasySeason(recipe, definition.season)
	};
}
/**
* Writes only a Twist recipe onto a Definition: the Twist per depth for the tree's Form on the trunk and
* every branch level (overwriting the source's Twist). Every other field is kept. Pure. Used by the Fantasy
* Styles and by Stylized Painterly, which takes Enchanted's Twist but keeps its own colours.
*/
function applyTwist(recipe, definition, form) {
	const twist = recipe[form];
	return {
		...definition,
		trunk: {
			...definition.trunk,
			...twist.trunk
		},
		branches: definition.branches.map((level, i) => ({
			...level,
			...i === 0 ? twist.level1 : twist.deeper
		}))
	};
}
// src/styles/whimsical/recipe.ts
var corkscrew = {
	twistStyle: "corkscrew",
	spin: "random"
};
var trunk$1 = (twist, twistCurve) => ({
	...corkscrew,
	twist,
	twists: 2,
	twistCurve
});
var level$1 = (twist, twists, twistCurve) => ({
	...corkscrew,
	twist,
	twists,
	twistCurve,
	followTwist: true
});
/** Bubblegum pink, mint, lemon, lilac and tangerine: pastel in spring, saturated in summer, warmer in autumn. */
var CANDY = [
	{
		spring: "#ffc8e1",
		summer: "#ff5fa8",
		autumn: "#ff6a5c",
		accent: "#ff4f9a"
	},
	{
		spring: "#c9f6e2",
		summer: "#3fd6a0",
		autumn: "#b9d64a",
		accent: "#21c08a"
	},
	{
		spring: "#fff5b8",
		summer: "#ffd93b",
		autumn: "#ffa12e",
		accent: "#ffc01a"
	},
	{
		spring: "#e8d8ff",
		summer: "#a77bf0",
		autumn: "#e06cbf",
		accent: "#9460ee"
	},
	{
		spring: "#ffd9ba",
		summer: "#ff9330",
		autumn: "#ff4a1c",
		accent: "#ff7417"
	}
];
/**
* Whimsical: every tree corkscrews as one (Spin Random on the trunk, Follow Twist on every level, a
* strong Twist Curve); conifers milder, so a fir still reads as a fir. Pale cream bark (the `whimsical`
* shading winds a stripe in the Leaf Palette's accent around it) and five candy Leaf Palettes, the same
* for evergreens.
*/
var WHIMSICAL = {
	twist: {
		broadleaf: {
			trunk: trunk$1(.45, .35),
			level1: level$1(.6, 2, .5),
			deeper: level$1(.5, 1, .3)
		},
		conifer: {
			trunk: trunk$1(.25, .1),
			level1: level$1(.6, 2, .2),
			deeper: level$1(.5, 1, .3)
		}
	},
	barkColor: "#f7ecd6",
	palettes: () => CANDY
};
// src/styles/enchanted/recipe.ts
var snake = {
	twistStyle: "snake",
	spin: "random",
	twistCurve: 0
};
var trunk = (twist) => ({
	...snake,
	twist,
	twists: 3
});
var level = (twist, twists) => ({
	...snake,
	twist,
	twists,
	followTwist: false
});
/** Three close variants (teal, cyan, blue-violet) that turn magenta / violet in autumn. */
var DECIDUOUS = [
	{
		spring: "#8ff0dc",
		summer: "#1fd0b4",
		autumn: "#e33fc8",
		accent: "#5cf7e0"
	},
	{
		spring: "#93e6fa",
		summer: "#20bde0",
		autumn: "#b23ff0",
		accent: "#62e3ff"
	},
	{
		spring: "#a9d8ff",
		summer: "#3aa6e8",
		autumn: "#d24ae6",
		accent: "#8ab8ff"
	}
];
/** Evergreens stay teal all year: the same variants, their autumn a deeper shade of their summer. */
var EVERGREEN = [
	{
		spring: "#5fe6cc",
		summer: "#1fd0b4",
		autumn: "#18b49c",
		accent: "#5cf7e0"
	},
	{
		spring: "#62d8f0",
		summer: "#20bde0",
		autumn: "#19a2c4",
		accent: "#62e3ff"
	},
	{
		spring: "#3ee0c8",
		summer: "#16c2b0",
		autumn: "#12a898",
		accent: "#4ff0d8"
	}
];
/**
* Enchanted: every tree snakes with many Twists (Spin Random, no Twist Curve, no Follow Twist), the trunk
* milder for conifers so a fir still reads as a fir. Deep indigo bark, teal Leaf Palettes (magenta in
* autumn for a source that drops its leaves) and an Inner Glow in the leaves and bark veins.
*/
var ENCHANTED = {
	twist: {
		broadleaf: {
			trunk: trunk(.5),
			level1: level(.8, 4),
			deeper: level(.6, 3)
		},
		conifer: {
			trunk: trunk(.3),
			level1: level(.8, 4),
			deeper: level(.6, 3)
		}
	},
	barkColor: "#2c2458",
	palettes: (evergreen) => evergreen ? EVERGREEN : DECIDUOUS,
	innerGlow: {
		leaf: 1,
		veins: 1
	}
};
// src/styles/enchanted/textures.ts
/**
* The enchanted Style's texture files, as relative URLs (resolved against the texture base path), made by
* scripts/generate-textures.mjs: a glowing leaf card per Leaf Type (grey = brightness: bright veins and edge,
* dark centre; alpha = the cut-out) and one bark texture for every Bark Type (grey grain; alpha = the vein
* mask the `enchanted` shading's Inner Glow shines through).
*/
var LEAF_TEXTURES$1 = {
	broad: "enchanted/leaf-broad.png",
	lobed: "enchanted/leaf-lobed.png",
	palmate: "enchanted/leaf-palmate.png",
	compound: "enchanted/leaf-compound.png",
	needle: "enchanted/leaf-needle.png",
	scale: "enchanted/leaf-scale.png"
};
/** The bark texture: grey grain, its alpha the vein mask. */
var BARK_TEXTURE = "enchanted/bark-veins.png";
// src/styles/painterly/textures.ts
/**
* The painterly Style's texture files, as relative URLs (resolved against the texture base path), made by
* scripts/generate-textures.mjs: a painted leaf-spray card per Leaf Type (grey = paint value, alpha = the
* cut-out, stem at the bottom middle) and painted bark per Bark Type (real colours, no normal maps).
*/
var LEAF_TEXTURES = {
	broad: "painterly/spray-broad.png",
	lobed: "painterly/spray-lobed.png",
	palmate: "painterly/spray-palmate.png",
	compound: "painterly/spray-compound.png",
	needle: "painterly/spray-needle.png",
	scale: "painterly/spray-scale.png"
};
/** The painted bark texture for each Bark Type. */
var BARK_TEXTURES = {
	furrowed: "painterly/bark-furrowed.png",
	smooth: "painterly/bark-smooth.png",
	papery: "painterly/bark-papery.png",
	fibrous: "painterly/bark-fibrous.png",
	plated: "painterly/bark-plated.png"
};
// src/styles/stylized-painterly/recipe.ts
/** Stylized Painterly's Twist per Form and depth: the Enchanted one. */
var STYLIZED_PAINTERLY_TWIST = ENCHANTED.twist;
// src/styles/apply.ts
var isNeedleLike = (type) => type === "needle" || type === "scale";
/** The Form of a tree drawn with this Leaf Type: needle and scale foliage is a conifer's. */
var formOfLeafType = (type) => isNeedleLike(type) ? "conifer" : "broadleaf";
var untexturedLeaf = {
	roughness: 1,
	map: null,
	alphaTest: .5
};
var untexturedBark = () => ({
	roughness: 1,
	map: null,
	normalMap: null
});
/** Smooth painted bark per Bark Type (real colours, no normal map): Painterly and Stylized Painterly. */
var paintedBark = (type) => ({
	roughness: 1,
	map: BARK_TEXTURES[type],
	normalMap: null
});
/**
* Leaf Masses of painted spray cards (ADR 0014), a spray texture per Leaf Type. One card per leaf:
* many more leaves than the puffs, but 2 triangles each (puffs have 80). Needle / scale crowns get
* more masses, wide and flat and stacked in layers (#113), like the Painterly conifer. Shared by
* Painterly and Stylized Painterly: both draw with the `painted` shading, by which a Definition's
* Style is recognised (`fromDefinition`), so their leaf looks must be the same.
*/
var paintedLeaf = (type) => {
	const material = {
		roughness: 1,
		map: LEAF_TEXTURES[type],
		alphaTest: .5
	};
	return isNeedleLike(type) ? {
		shape: "mass",
		perDensity: 170,
		sizeScale: 1.15,
		material,
		masses: {
			masses: 12,
			massLayering: 1.8
		}
	} : {
		shape: "mass",
		perDensity: 150,
		sizeScale: 1.43,
		material
	};
};
var LOOKS = {
	"low-poly": {
		trunk: {
			sides: 5,
			sections: 4,
			flareSections: 2
		},
		branches: [{
			sides: 4,
			sections: 2
		}, {
			sides: 3,
			sections: 1
		}],
		bark: untexturedBark,
		fruitSides: 4,
		roots: {
			sides: 3,
			sections: 2
		},
		leaf: (type) => isNeedleLike(type) ? {
			shape: "needle",
			perDensity: 14,
			sizeScale: 1.86,
			material: untexturedLeaf
		} : {
			shape: "clump",
			perDensity: 4,
			sizeScale: 2.86,
			material: untexturedLeaf
		}
	},
	stylized: {
		trunk: {
			sides: 10,
			sections: 8,
			flareSections: 3
		},
		branches: [
			{
				sides: 6,
				sections: 3
			},
			{
				sides: 4,
				sections: 1
			},
			{
				sides: 3,
				sections: 1
			}
		],
		bark: untexturedBark,
		fruitSides: 6,
		roots: {
			sides: 6,
			sections: 4
		},
		leaf: (type) => isNeedleLike(type) ? {
			shape: "puff",
			perDensity: 8,
			sizeScale: 1.7,
			material: untexturedLeaf
		} : {
			shape: "puff",
			perDensity: 4,
			sizeScale: 3.14,
			material: untexturedLeaf
		}
	},
	realistic: {
		trunk: {
			sides: 12,
			sections: 10,
			flareSections: 3
		},
		branches: [
			{
				sides: 8,
				sections: 6
			},
			{
				sides: 5,
				sections: 4
			},
			{
				sides: 3,
				sections: 2
			}
		],
		bark: (type) => ({
			roughness: .95,
			...BARK_TEXTURES$1[type]
		}),
		fruitSides: 9,
		roots: {
			sides: 8,
			sections: 6
		},
		leaf: (type) => isNeedleLike(type) ? {
			shape: "card",
			perDensity: 120,
			sizeScale: 1.7,
			material: {
				roughness: .7,
				map: LEAF_TEXTURES$2[type],
				alphaTest: .4
			}
		} : {
			shape: "card",
			perDensity: 80,
			sizeScale: 2.2,
			material: {
				roughness: .65,
				map: LEAF_TEXTURES$2[type],
				alphaTest: .4
			}
		}
	},
	painterly: {
		trunk: {
			sides: 10,
			sections: 6,
			flareSections: 3
		},
		branches: [
			{
				sides: 6,
				sections: 3
			},
			{
				sides: 4,
				sections: 1
			},
			{
				sides: 3,
				sections: 1
			}
		],
		bark: paintedBark,
		fruitSides: 6,
		roots: {
			sides: 6,
			sections: 3
		},
		leaf: paintedLeaf
	},
	whimsical: {
		trunk: {
			sides: 10,
			sections: 8,
			flareSections: 3
		},
		branches: [
			{
				sides: 5,
				sections: 3
			},
			{
				sides: 4,
				sections: 1
			},
			{
				sides: 3,
				sections: 1
			}
		],
		bark: untexturedBark,
		fruitSides: 6,
		roots: {
			sides: 6,
			sections: 4
		},
		fantasy: WHIMSICAL,
		leaf: (type) => isNeedleLike(type) ? {
			shape: "puff",
			perDensity: 6,
			sizeScale: 2,
			material: untexturedLeaf
		} : {
			shape: "puff",
			perDensity: 2,
			sizeScale: 5,
			material: untexturedLeaf
		}
	},
	enchanted: {
		trunk: {
			sides: 10,
			sections: 8,
			flareSections: 3
		},
		branches: [
			{
				sides: 5,
				sections: 3
			},
			{
				sides: 4,
				sections: 1
			},
			{
				sides: 3,
				sections: 1
			}
		],
		bark: () => ({
			roughness: .85,
			map: BARK_TEXTURE,
			normalMap: null
		}),
		fruitSides: 6,
		roots: {
			sides: 6,
			sections: 4
		},
		fantasy: ENCHANTED,
		leaf: (type) => {
			const material = {
				roughness: .8,
				map: LEAF_TEXTURES$1[type],
				alphaTest: .4
			};
			return isNeedleLike(type) ? {
				shape: "card",
				perDensity: 40,
				sizeScale: 1.9,
				material
			} : {
				shape: "card",
				perDensity: 24,
				sizeScale: 2.4,
				material
			};
		}
	},
	"stylized-painterly": {
		trunk: {
			sides: 10,
			sections: 6,
			flareSections: 3
		},
		branches: [
			{
				sides: 5,
				sections: 3
			},
			{
				sides: 4,
				sections: 1
			},
			{
				sides: 3,
				sections: 1
			}
		],
		bark: paintedBark,
		fruitSides: 6,
		roots: {
			sides: 6,
			sections: 3
		},
		twist: STYLIZED_PAINTERLY_TWIST,
		leaf: paintedLeaf
	}
};
/** `{ [key]: value }` for an optional block that is present, `{}` when it is absent (to spread). */
function present(key, value) {
	return value === void 0 ? {} : { [key]: value };
}
function fromSpecies(species) {
	const { id, name, trunk, branches, season, wind, variation, fruit, roots, foliage, bark } = species;
	return {
		base: {
			schemaVersion: 3,
			name,
			species: id,
			trunk,
			branches,
			season,
			wind,
			variation,
			sculpts: [],
			...present("fruit", fruit),
			...present("roots", roots)
		},
		foliage,
		bark,
		features: {}
	};
}
function fromDefinition(input) {
	const definition = parseDefinition(input);
	const { leaves, materials, ...base } = definition;
	const leafType = leaves.type ?? (leaves.shape === "needle" || /needle/.test(materials.leaf.map ?? "") ? "needle" : "broad");
	const source = LOOKS[styleOfShading(materials.shading)].leaf(leafType);
	return {
		base,
		foliage: {
			type: leafType,
			density: leaves.count / source.perDensity,
			size: leaves.size / source.sizeScale,
			sizeVariation: leaves.sizeVariation,
			start: leaves.start,
			angle: leaves.angle
		},
		bark: {
			type: materials.bark.type ?? "furrowed",
			color: materials.bark.color,
			...present("groundTint", materials.bark.groundTint)
		},
		features: materialFeaturesOf(definition),
		...present("innerGlow", materials.innerGlow),
		...present("leafStart", leaves.growthStart)
	};
}
function draw(name, { base, foliage, bark, features, innerGlow, leafStart }) {
	const look = LOOKS[name];
	const leaf = look.leaf(foliage.type);
	const fruit = base.fruit;
	const roots = base.roots;
	return parseDefinition({
		...base,
		...present("fruit", fruit && {
			...fruit,
			sides: look.fruitSides
		}),
		...present("roots", roots && {
			...roots,
			...look.roots
		}),
		trunk: {
			...base.trunk,
			...look.trunk
		},
		branches: base.branches.map((level, i) => ({
			...level,
			...look.branches[Math.min(i, look.branches.length - 1)]
		})),
		leaves: {
			type: foliage.type,
			count: Math.round(foliage.density * leaf.perDensity),
			shape: leaf.shape,
			size: foliage.size * leaf.sizeScale,
			sizeVariation: foliage.sizeVariation,
			start: foliage.start,
			angle: foliage.angle,
			...leaf.masses,
			...present("growthStart", leafStart)
		},
		materials: {
			shading: styleShading(name),
			bark: {
				type: bark.type,
				color: bark.color,
				...look.bark(bark.type),
				...present("groundTint", bark.groundTint)
			},
			leaf: {
				...leaf.material,
				...present("crownNormals", features.crownNormals),
				...present("translucency", features.translucency)
			},
			...present("occlusion", features.occlusion),
			...present("innerGlow", innerGlow)
		}
	});
}
/**
* Applies a built-in Style's look to a Species or a Tree Definition (see `TreeStyle.apply`).
* Pure: never mutates its inputs.
*/
function applyStyle(name, source, overrides) {
	const isDefinition = "schemaVersion" in source;
	const neutral = isDefinition ? fromDefinition(source) : fromSpecies(source);
	let definition = draw(name, neutral);
	const { fantasy, twist } = LOOKS[name];
	const form = isDefinition ? formOfLeafType(neutral.foliage.type) : source.form;
	if (fantasy) definition = parseDefinition(applyFantasy(fantasy, definition, form));
	if (twist) definition = parseDefinition(applyTwist(twist, definition, form));
	if (name === "painterly" && !(isDefinition && source.materials?.shading === "painted")) definition = compressHeight(definition);
	return overrides ? extendDefinition(definition, overrides) : definition;
}



  // === [5/5] forest-DJsfMD4G.js (lightDefinition & generateLightTree) ===
var MIN_SIDES = 3;
/** Fewest sections along a part of the Light level. */
var MIN_SECTIONS = 1;
/** Most the leaves of the Light level grow, as a multiple of their size, to fill the crown of a dropped branch level. */
var MAX_LEAF_GROWTH = 2.5;
/** The share of the Full tree's Fruit the Light level keeps (each Fruit by its own stable random number). */
var LIGHT_FRUIT_SHARE = .5;
var halfSides = (sides) => Math.max(MIN_SIDES, Math.round(sides / 2));
var halfSections = (sections) => Math.max(MIN_SECTIONS, Math.round(sections / 2));
/**
* The Light Definition (ADR 0010): the Definition a Forest's Light Detail Level is generated from.
* Fixed reductions of `definition`:
* - about half the sides and sections of the trunk and every branch level (at least 3 sides, 1 section),
*   half the sides of the Roots and half the extra rings of the Root Flare;
* - the deepest branch level dropped (when there are at least two and it has branches), and the leaves
*   then grow on the level above, larger by the square root of the dropped level's `count` (at most
*   {@link MAX_LEAF_GROWTH} times) to keep the crown filled;
* - with a single branch level kept: half the leaves per branch, larger to keep the same leaf area;
* - coarse Fruit: half the sides, at most {@link COARSE_SIDES} (at least 3).
*
* Then `override` is merged on top (like {@link extendDefinition}: objects deeply, arrays replace) and the
* result is validated. Pure and deterministic; never mutates `definition`.
*/
function lightDefinition(definition, override = {}) {
	const { trunk, branches, leaves, fruit, roots } = definition;
	const deepest = branches[branches.length - 1];
	const drop = branches.length >= 2 && deepest.count > 0;
	const halved = drop ? leaves.count : Math.max(1, Math.round(leaves.count / 2));
	const growth = drop ? Math.min(Math.sqrt(deepest.count), MAX_LEAF_GROWTH) : leaves.count > 0 ? Math.sqrt(leaves.count / halved) : 1;
	const derived = {
		...definition,
		trunk: {
			...trunk,
			sides: halfSides(trunk.sides),
			sections: halfSections(trunk.sections),
			...trunk.flare ? { flareSections: halfSections(trunk.flareSections ?? 3) } : {}
		},
		branches: (drop ? branches.slice(0, -1) : branches).map((level) => ({
			...level,
			sides: halfSides(level.sides),
			sections: halfSections(level.sections)
		})),
		leaves: leaves.count > 0 ? {
			...leaves,
			count: halved,
			size: leaves.size * growth
		} : leaves,
		...fruit ? { fruit: {
			...fruit,
			sides: Math.min(halfSides(fruit.sides ?? 10), 5)
		} } : {},
		...roots ? { roots: {
			...roots,
			sides: halfSides(rootSides(definition))
		} } : {}
	};
	return extendDefinition(derived, override);
}
/**
* The Light Detail Level of a Variant (ADR 0010): the tree of `definition` and `seed`, generated from its
* {@link lightDefinition} (with `override`) so that it keeps every surviving branch in place:
*
* - the skeleton grows with the Full Definition's sections (branch paths fork their randomness, ADR 0003,
*   so every branch the Light level keeps lies exactly where it does in the Full tree); the wood mesh then
*   sweeps only every other skeleton point (the Light sections; a twisted Stem or branch keeps the Sections its Twist needs, ADR 0015) with the Light sides;
* - leaves grow on the outermost Light branches, and only where the Full tree has leaves on that branch
*   or the branches growing from it (Sculpts deleting branches or painting leaves carry over);
* - about half the Full tree's Fruit (each kept or not by its own stable random number) hangs where it
*   hangs in Full, drawn coarse (a Fruit that is already coarse cannot get fewer faces otherwise).
*
* Growth, Wind and Season attributes are those of the Full tree: a surviving branch (and its Fruit) grows,
* sways and changes with the Season exactly as in Full; a Light leaf grows with the same leaf timing as a
* Full one (`leafWindow`: from Leaf Start, riding on the nearest Full twig, see {@link lightLeafGrowth}). Leaves and Fruit keep the Full `aLevel`. With `materials.occlusion` the meshes carry
* `aOcclusion` like Full, so the Light meshes can share the Variant's materials. Pure and deterministic.
*/
function generateLightTree(definition, seed, override) {
	const light = lightDefinition(definition, override);
	const random = createRandom(seed);
	const fullSculpts = sculptsFor(definition, seed);
	const fullBranches = sculptBranches(growStemsAndBranches(definition, random), fullSculpts);
	const fullLeaves = sculptLeaves(placeLeaves(definition, fullBranches, random.fork("leaves")), fullSculpts, seed);
	const fullTiming = growthTiming(definition, seed, fullBranches, fullLeaves);
	const fullGrowth = new Map(fullBranches.map((b, i) => [b.path, fullTiming.branches[i]]));
	const fullFruit = placeFruit(definition, fullBranches, random.fork("fruit"));
	const fullFruitGrowth = fruitGrowth(seed, fullFruit, fullGrowth);
	const kept = fullFruit.map((f) => seedRandom(seed, `light/fruit/${f.id}`) < LIGHT_FRUIT_SHARE);
	const fruit = fullFruit.filter((_, i) => kept[i]);
	const leafy = /* @__PURE__ */ new Set();
	for (const leaf of fullLeaves) {
		const parts = leaf.branch.split(".");
		for (let n = 1; n <= parts.length; n++) leafy.add(parts.slice(0, n).join("."));
	}
	const shape = {
		...light,
		trunk: {
			...light.trunk,
			sections: definition.trunk.sections
		},
		branches: light.branches.map((level, i) => ({
			...level,
			sections: definition.branches[i]?.sections ?? level.sections
		}))
	};
	const sculpts = sculptsFor(shape, seed);
	const branches = sculptBranches(growStemsAndBranches(shape, random), sculpts);
	const leaves = sculptLeaves(placeLeaves(light, branches, random.fork("leaves")), sculpts, seed).filter((leaf) => leafy.has(leaf.branch));
	const roots = growRoots(light, branches.filter((b) => b.parent === null), random);
	const own = growthTiming(light, seed, branches, []);
	const growth = {
		branches: branches.map((b, i) => fullGrowth.get(b.path) ?? own.branches[i]),
		leaves: leaves.map((leaf) => leafWindow(light, seed, leaf)),
		fruit: fullFruitGrowth.filter((_, i) => kept[i]),
		roots: roots.map(() => ({
			start: 0,
			end: 0
		}))
	};
	const sway = new Map([...branchSway(branches, light.branches.length), ...branchSway(fullBranches, definition.branches.length)]);
	const sidesOf = (level) => level === 0 ? light.trunk.sides : light.branches[level - 1].sides;
	const sectionsOf = (level) => {
		const part = level === 0 ? light.trunk : light.branches[level - 1];
		return twistedSections(part.sections, part);
	};
	const stemSweep = {
		flare: light.trunk.flare ?? 0,
		sections: light.trunk.flareSections ?? 3
	};
	const woodSeason = woodSeasonAttribute(seed, definition.variation);
	const wood = mergeBuffers([...branches.map((b, i) => sweepBranch(coarsen(b, sectionsOf(b.level)), sidesOf(b.level), seedRandom(seed, b.path), woodSeason, growth.branches[i], sway.get(b.path), b.parent === null ? stemSweep : void 0)), ...roots.map((root, i) => sweepBranch(root, rootSides(light), seedRandom(seed, root.path), woodSeason, growth.roots[i]))]);
	const leafLevel = definition.branches.length + 1;
	const leafBuffers = shapedLeafGeometry(leaves, light.leaves, leafLevel, seed, definition.variation, lightLeafGrowth(leaves, growth.leaves, branches, growth.branches, fullBranches, fullGrowth, fullLeaves), sway);
	const fruitBuffers = light.fruit ? fruitGeometry(fruit, light.fruit, definition.branches.length + 2, seed, definition.variation, growth.fruit, sway) : emptyGeometry();
	const skeleton = {
		branches,
		leaves,
		fruit,
		roots
	};
	const height = trunkHeight(skeleton);
	for (const buffers of [
		wood,
		leafBuffers,
		fruitBuffers
	]) writeTrunkSway(buffers, height);
	const crown = crownVolume(leafBuffers.positions, branches);
	if (definition.materials.occlusion) bakeOcclusion([
		wood,
		leafBuffers,
		fruitBuffers
	], leafBuffers, crown);
	return {
		seed,
		skeleton,
		wood,
		leaves: leafBuffers,
		fruit: fruitBuffers,
		growth,
		crown
	};
}
/**
* How each Light leaf grows: with the same leaf timing as a Full one. A Light leaf on a branch that carries
* Full leaves itself rides on that branch (as in Full). When the Light level dropped the twigs the Full
* leaves sit on, a Light leaf instead rides on the sprout of the leafy Full twig growing nearest to it from
* its branch (by `attach`): it shows and grows when the Full leaves there do (not earlier, with its
* shallower branch). It pivots at its own attachment point, so it stays exactly on its branch, which is
* fully grown before any of its twigs sprouts.
*/
function lightLeafGrowth(leaves, leafWindows, branches, branchWindows, fullBranches, fullGrowth, fullLeaves) {
	const own = leafGrowth(leaves, leafWindows, branches, branchWindows);
	const carriesLeaves = new Set(fullLeaves.map((leaf) => leaf.branch));
	const twigsOf = /* @__PURE__ */ new Map();
	for (const branch of fullBranches) {
		if (branch.parent === null || !carriesLeaves.has(branch.path)) continue;
		twigsOf.set(branch.parent, [...twigsOf.get(branch.parent) ?? [], branch]);
	}
	return leaves.map((leaf, l) => {
		const twigs = twigsOf.get(leaf.branch);
		if (carriesLeaves.has(leaf.branch) || !twigs) return own[l];
		const twig = twigs.reduce((best, b) => Math.abs(b.attach - leaf.attach) < Math.abs(best.attach - leaf.attach) ? b : best);
		return {
			leaf: leafWindows[l],
			twig: fullGrowth.get(twig.path),
			twigOrigin: leaf.position
		};
	});
}
/** The branch with only `sections` + 1 of its skeleton points (evenly picked, both ends kept) to sweep. */
function coarsen(branch, sections) {
	const n = branch.points.length - 1;
	if (sections >= n) return branch;
	return {
		...branch,
		points: Array.from({ length: sections + 1 }, (_, k) => branch.points[Math.round(k * n / sections)])
	};
}
// src/materials/ground-tint.ts
/**
* Ground Tint (GLOSSARY): how far the bark blends towards `tint.color` at tree-space height `y`
* (on the grown tree): `strength` at and below the ground, easing (smoothstep) to 0 at `height`.
*/


  // === All 29 original species JSON definitions ===
  const SPECIES = {"almond":{"id":"almond","name":"Almond","form":"broadleaf","trunk":{"length":2.6,"radius":0.2,"taper":0.4,"lengthVariation":0.12,"bend":0.22,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.05,"angleProfile":[{"t":0.45,"value":1.1},{"t":1.0,"value":0.85}],"count":5,"start":0.45,"end":0.95,"angle":32,"length":1.1,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.2,"count":3,"start":0.3,"end":1,"angle":38,"length":0.5,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.25,"count":3,"start":0.3,"end":1,"angle":35,"length":0.45,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.4,"sizeVariation":0.25,"start":0.1,"angle":50},"bark":{"type":"furrowed","color":"#7a6e64"},"fruit":{"type":"nut","count":0.4,"size":0.3,"sizeVariation":0.15,"hang":0.5},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#62844a"},{"t":0.56,"value":"#62844a"},{"t":0.62,"value":"#b8a03a"},{"t":0.72,"value":"#9a7030"},{"t":1,"value":"#9a7030"}],"leafCoverage":[{"t":0,"value":0},{"t":0.06,"value":0},{"t":0.17,"value":1},{"t":0.62,"value":1},{"t":0.74,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.005,"value":0},{"t":0.05,"value":1},{"t":0.082,"value":0.9},{"t":0.13,"value":0}],"blossomColor":"#f8dbe4","fruit":[{"t":0.14,"value":0},{"t":0.3,"value":1},{"t":0.56,"value":1},{"t":0.64,"value":0}],"fruitColor":[{"t":0.24,"value":"#8aa64a"},{"t":0.4,"value":"#9a9a52"},{"t":0.5,"value":"#a07850"}]},"wind":{"trunk":0.06,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"apple":{"id":"apple","name":"Apple","form":"broadleaf","trunk":{"length":2,"radius":0.26,"taper":0.45,"lengthVariation":0.12,"bend":0.28,"flare":0.4},"branches":[{"angleVariation":0.25,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.25,"gravity":0.2,"lengthProfile":[{"t":0.55,"value":1.0},{"t":1.0,"value":0.7}],"angleProfile":[{"t":0.55,"value":1.1},{"t":1.0,"value":0.65}],"count":5,"start":0.55,"end":0.98,"angle":62,"length":1.45,"radius":0.62},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.25,"gravity":0.2,"count":3,"start":0.3,"end":1,"angle":48,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.1,"count":3,"start":0.35,"end":1,"angle":45,"length":0.5,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.45,"sizeVariation":0.25,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#8c8070"},"fruit":{"type":"round","count":0.45,"size":0.34,"sizeVariation":0.15,"hang":0.95},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#3d6a2c"},{"t":0.5800000000000001,"value":"#3d6a2c"},{"t":0.64,"value":"#a39a3a"},{"t":0.74,"value":"#9a6a2e"},{"t":1,"value":"#9a6a2e"}],"leafCoverage":[{"t":0,"value":0},{"t":0.04,"value":0},{"t":0.16,"value":1},{"t":0.64,"value":1},{"t":0.76,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.04,"value":0},{"t":0.09,"value":1},{"t":0.126,"value":0.9},{"t":0.18,"value":0}],"blossomColor":"#f8dfe6","fruit":[{"t":0.2,"value":0},{"t":0.36,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.3,"value":"#8db33a"},{"t":0.42,"value":"#a7a83a"},{"t":0.55,"value":"#c22f22"}]},"wind":{"trunk":0.05,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"ash":{"id":"ash","name":"Ash","form":"broadleaf","trunk":{"length":7,"radius":0.36,"taper":0.32,"lengthVariation":0.1,"bend":0.1,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.42,"bend":0.12,"gravity":0.18,"lengthProfile":[{"t":0.48,"value":1.0},{"t":0.75,"value":0.9},{"t":1.0,"value":0.5}],"angleProfile":[{"t":0.48,"value":1.2},{"t":1.0,"value":0.7}],"count":8,"start":0.48,"end":0.96,"angle":42,"length":0.5,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.2,"count":3,"start":0.3,"end":1,"angle":38,"length":0.6,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":0.15,"count":2,"start":0.4,"end":1,"angle":35,"length":0.5,"radius":0.6}],"foliage":{"type":"compound","density":0.4,"size":0.65,"sizeVariation":0.25,"start":0.15,"angle":45},"bark":{"type":"furrowed","color":"#a19d93"},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#5a8a3a"},{"t":0.5,"value":"#5a8a3a"},{"t":0.58,"value":"#c7b648"},{"t":0.6799999999999999,"value":"#9c7a46"},{"t":0.97,"value":"#9c7a46"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.58,"value":1},{"t":0.7,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a"},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"baobab":{"id":"baobab","name":"Baobab","scientificName":"Adansonia grandidieri","description":"The giant baobab of Madagascar, with a smooth, column-like trunk crowned by a flat tuft of branches. It stores water in its swollen trunk to survive the dry season.","form":"broadleaf","trunk":{"length":9.5,"radius":1.05,"taper":0.68,"lengthVariation":0.12,"bend":0.03,"flare":0.45},"branches":[{"angleVariation":0.2,"spiral":137.5,"lengthVariation":0.25,"taper":0.35,"bend":0.3,"gravity":0.4,"angleProfile":[{"t":0.9,"value":1.1},{"t":1.0,"value":0.7}],"count":8,"start":0.9,"end":1,"angle":68,"length":0.34,"radius":0.42},{"angleVariation":0.2,"spiral":137.5,"lengthVariation":0.2,"taper":0.4,"bend":0.3,"gravity":0.35,"count":3,"start":0.45,"end":1,"angle":42,"length":0.45,"radius":0.45}],"foliage":{"type":"palmate","density":0.3,"size":0.9,"sizeVariation":0.25,"start":0.55,"angle":45},"bark":{"type":"smooth","color":"#b08670"},"fruit":{"type":"pear","count":0.25,"size":0.2,"sizeVariation":0.2,"hang":1},"roots":{"count":5,"length":0.18,"lengthVariation":0.3,"radius":0.32,"angle":13,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#94ad4c"},{"t":0.15,"value":"#5e8a36"},{"t":0.6,"value":"#5e8a36"},{"t":0.7,"value":"#a68f3e"},{"t":0.8,"value":"#8a6a34"},{"t":1,"value":"#94ad4c"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.7,"value":1},{"t":0.84,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0.08,"value":0},{"t":0.13,"value":0.3},{"t":0.2,"value":0.3},{"t":0.26,"value":0}],"blossomColor":"#f4eedc","fruit":[{"t":0.26,"value":0},{"t":0.4,"value":1},{"t":0.9,"value":1},{"t":0.97,"value":0}],"fruitColor":[{"t":0.4,"value":"#6f7d3c"},{"t":0.75,"value":"#8c7458"}]},"wind":{"trunk":0.02,"branches":0.25,"leaves":0.75,"frequency":0.8},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"beech":{"id":"beech","name":"Beech","form":"broadleaf","trunk":{"length":3.6,"radius":0.48,"taper":0.42,"lengthVariation":0.1,"bend":0.05,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.08,"gravity":0.12,"lengthProfile":[{"t":0.32,"value":0.95},{"t":0.6,"value":1.0},{"t":0.85,"value":0.8},{"t":1.0,"value":0.4}],"angleProfile":[{"t":0.32,"value":1.25},{"t":1.0,"value":0.5}],"count":9,"start":0.32,"end":0.95,"angle":62,"length":0.8,"radius":0.55},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.08,"gravity":0.05,"count":5,"start":0.25,"end":1,"angle":45,"length":0.5,"radius":0.6}],"foliage":{"type":"broad","density":0.6,"size":0.5,"sizeVariation":0.2,"start":0.05,"angle":55},"bark":{"type":"smooth","color":"#a6a8a2"},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#b2d35c"},{"t":0.2,"value":"#3c6a2a"},{"t":0.52,"value":"#3c6a2a"},{"t":0.6,"value":"#b8762e"},{"t":0.7,"value":"#8e4e26"},{"t":0.97,"value":"#8e4e26"},{"t":1,"value":"#b2d35c"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.68,"value":1},{"t":0.85,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a"},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"birch":{"id":"birch","name":"Birch","form":"broadleaf","trunk":{"length":8,"radius":0.2,"taper":0.3,"lengthVariation":0.12,"bend":0.1,"flare":0.15},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.12,"gravity":-0.1,"lengthProfile":[{"t":0.4,"value":1.0},{"t":0.7,"value":0.9},{"t":1.0,"value":0.35}],"angleProfile":[{"t":0.4,"value":1.4},{"t":1.0,"value":0.6}],"count":12,"start":0.4,"end":0.98,"angle":38,"length":0.32,"radius":0.5},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.1,"gravity":-1,"count":4,"start":0.3,"end":1,"angle":30,"length":0.8,"radius":0.6}],"foliage":{"type":"broad","density":0.35,"size":0.45,"sizeVariation":0.25,"start":0.1,"angle":40},"bark":{"type":"papery","color":"#efece4"},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#b4d468"},{"t":0.2,"value":"#6a9a38"},{"t":0.52,"value":"#6a9a38"},{"t":0.6,"value":"#e6c83a"},{"t":0.7,"value":"#d4a628"},{"t":0.97,"value":"#d4a628"},{"t":1,"value":"#b4d468"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.6,"value":1},{"t":0.74,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a"},"wind":{"trunk":0.12,"branches":0.45,"leaves":0.9,"frequency":1.2},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"cedar":{"id":"cedar","name":"Cedar","form":"conifer","trunk":{"length":7,"radius":0.3,"taper":0.2,"lengthVariation":0.12,"bend":0.06,"stems":2,"spread":8,"flare":0.15},"branches":[{"angleVariation":0.1,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.06,"gravity":0.06,"lengthProfile":[{"t":0.18,"value":1.0},{"t":0.6,"value":0.85},{"t":0.92,"value":0.45},{"t":1.0,"value":0.35}],"angleProfile":[{"t":0.18,"value":1.05},{"t":1.0,"value":0.85}],"count":9,"start":0.2,"end":0.97,"angle":88,"length":0.5,"radius":0.4},{"angleVariation":0.15,"spiral":180,"lengthVariation":0.15,"taper":0.3,"bend":0.04,"gravity":0.05,"count":4,"start":0.2,"end":1,"angle":62,"length":0.4,"radius":0.5}],"foliage":{"type":"scale","density":0.17,"size":1.0,"sizeVariation":0.2,"start":0,"angle":55},"bark":{"type":"fibrous","color":"#a88070"},"fruit":{"type":"cone","count":0.15,"size":0.13,"sizeVariation":0.2,"hang":0},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#5c8f42"},{"t":0.25,"value":"#4a7a60"},{"t":0.55,"value":"#4a7a60"},{"t":0.75,"value":"#4a6a35"},{"t":0.92,"value":"#4a6a35"},{"t":1,"value":"#5c8f42"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#8fa04a"},{"t":0.55,"value":"#8a5a34"}]},"wind":{"trunk":0.08,"branches":0.35,"leaves":0.45,"frequency":0.8},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"cherry":{"id":"cherry","name":"Cherry","form":"broadleaf","trunk":{"length":5,"radius":0.26,"taper":0.35,"lengthVariation":0.12,"bend":0.1,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.12,"gravity":0.08,"lengthProfile":[{"t":0.38,"value":0.95},{"t":0.65,"value":1.0},{"t":1.0,"value":0.45}],"angleProfile":[{"t":0.38,"value":1.1},{"t":1.0,"value":0.7}],"count":7,"start":0.38,"end":0.94,"angle":48,"length":0.55,"radius":0.55},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.1,"count":3,"start":0.3,"end":1,"angle":40,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":-0.1,"count":2,"start":0.35,"end":1,"angle":38,"length":0.5,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.45,"sizeVariation":0.25,"start":0.05,"angle":45},"bark":{"type":"smooth","color":"#a07a6a"},"fruit":{"type":"round","count":0.7,"size":0.18,"sizeVariation":0.15,"hang":1},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#3f6e2c"},{"t":0.54,"value":"#3f6e2c"},{"t":0.6,"value":"#c8642a"},{"t":0.7,"value":"#a8332a"},{"t":1,"value":"#a8332a"}],"leafCoverage":[{"t":0,"value":0},{"t":0.03,"value":0},{"t":0.15,"value":1},{"t":0.6,"value":1},{"t":0.72,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.01,"value":0},{"t":0.06,"value":1},{"t":0.096,"value":0.9},{"t":0.15,"value":0}],"blossomColor":"#f7c9d6","fruit":[{"t":0.16,"value":0},{"t":0.26,"value":1},{"t":0.44,"value":1},{"t":0.52,"value":0}],"fruitColor":[{"t":0.2,"value":"#86b13c"},{"t":0.3,"value":"#d0262e"},{"t":0.38,"value":"#7a0d1c"}]},"wind":{"trunk":0.06,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"chestnut":{"id":"chestnut","name":"Chestnut","form":"broadleaf","trunk":{"length":4.4,"radius":0.6,"taper":0.38,"lengthVariation":0.12,"bend":0.22,"flare":0.8},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.18,"lengthProfile":[{"t":0.45,"value":1.0},{"t":0.75,"value":1.0},{"t":1.0,"value":0.55}],"angleProfile":[{"t":0.45,"value":1.2},{"t":1.0,"value":0.55}],"count":7,"start":0.45,"end":0.95,"angle":55,"length":0.9,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.18,"gravity":0.2,"count":3,"start":0.3,"end":1,"angle":45,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.2,"count":2,"start":0.4,"end":1,"angle":40,"length":0.5,"radius":0.6}],"foliage":{"type":"broad","density":0.6,"size":0.72,"sizeVariation":0.2,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#8e8272"},"fruit":{"type":"nut","count":0.3,"size":0.14,"sizeVariation":0.2,"hang":0.25},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#33602a"},{"t":0.52,"value":"#33602a"},{"t":0.6,"value":"#bf9c38"},{"t":0.7,"value":"#8c6a2c"},{"t":0.97,"value":"#8c6a2c"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.62,"value":1},{"t":0.78,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0.18,"value":0},{"t":0.24,"value":0.35},{"t":0.3,"value":0}],"blossomColor":"#e8dc8a","fruit":[{"t":0.25,"value":0},{"t":0.42,"value":1},{"t":0.64,"value":1},{"t":0.72,"value":0}],"fruitColor":[{"t":0.38,"value":"#9ab83a"},{"t":0.6,"value":"#8a6a2a"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"douglas-fir":{"id":"douglas-fir","name":"Douglas Fir","form":"conifer","trunk":{"length":10,"radius":0.3,"taper":0.15,"lengthVariation":0.12,"bend":0.04,"flare":0.15},"branches":[{"angleVariation":0.1,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.06,"gravity":0.02,"lengthProfile":[{"t":0.12,"value":1.0},{"t":0.3,"value":0.9},{"t":0.97,"value":0.06},{"t":1.0,"value":0.05}],"angleProfile":[{"t":0.12,"value":1.08},{"t":0.7,"value":0.85},{"t":1.0,"value":0.4}],"count":20,"start":0.1,"end":0.93,"angle":84,"length":0.36,"radius":0.3},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.08,"gravity":-0.05,"count":3,"start":0.3,"end":1,"angle":42,"length":0.5,"radius":0.5}],"foliage":{"type":"needle","density":0.18,"size":1.0,"sizeVariation":0.2,"start":0,"angle":40},"bark":{"type":"furrowed","color":"#9a7e68"},"fruit":{"type":"cone","count":0.15,"size":0.2,"sizeVariation":0.2,"hang":0.9},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#5b8a45"},{"t":0.25,"value":"#3d6e3a"},{"t":0.55,"value":"#3d6e3a"},{"t":0.75,"value":"#315a30"},{"t":0.92,"value":"#315a30"},{"t":1,"value":"#5b8a45"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#8a9a45"},{"t":0.55,"value":"#8a6238"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.4,"frequency":0.8},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"elm":{"id":"elm","name":"Elm","form":"broadleaf","trunk":{"length":3,"radius":0.42,"taper":0.4,"lengthVariation":0.1,"bend":0.06,"flare":0.4},"branches":[{"angleVariation":0.12,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.08,"gravity":0,"lengthProfile":[{"t":0.82,"value":1.0},{"t":1.0,"value":0.85}],"count":5,"start":0.82,"end":1,"angle":28,"length":2.4,"radius":0.7},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":-0.25,"count":3,"start":0.4,"end":1,"angle":40,"length":0.4,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":-0.7,"count":3,"start":0.3,"end":1,"angle":40,"length":0.6,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.5,"sizeVariation":0.25,"start":0.1,"angle":50},"bark":{"type":"furrowed","color":"#918878"},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#3e6a2c"},{"t":0.52,"value":"#3e6a2c"},{"t":0.6,"value":"#c6a838"},{"t":0.7,"value":"#a98232"},{"t":0.97,"value":"#a98232"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.62,"value":1},{"t":0.78,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a"},"wind":{"trunk":0.08,"branches":0.35,"leaves":0.7,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"hemlock":{"id":"hemlock","name":"Hemlock","form":"conifer","trunk":{"length":8,"radius":0.26,"taper":0.12,"lengthVariation":0.12,"bend":0.05,"gravity":-0.45,"flare":0.15},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.1,"gravity":-0.18,"lengthProfile":[{"t":0.08,"value":0.9},{"t":0.25,"value":1.0},{"t":0.93,"value":0.15},{"t":1.0,"value":0.1}],"angleProfile":[{"t":0.08,"value":1.05},{"t":0.7,"value":0.95},{"t":1.0,"value":0.65}],"count":20,"start":0.08,"end":0.93,"angle":86,"length":0.38,"radius":0.28},{"angleVariation":0.15,"spiral":180,"lengthVariation":0.15,"taper":0.3,"bend":0.12,"gravity":-0.4,"count":3,"start":0.25,"end":1,"angle":55,"length":0.45,"radius":0.5}],"foliage":{"type":"needle","density":0.18,"size":0.9,"sizeVariation":0.2,"start":0,"angle":30},"bark":{"type":"furrowed","color":"#93796a"},"fruit":{"type":"cone","count":0.2,"size":0.1,"sizeVariation":0.2,"hang":0.9},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#6b9a4a"},{"t":0.25,"value":"#55863e"},{"t":0.55,"value":"#55863e"},{"t":0.75,"value":"#3a6334"},{"t":0.92,"value":"#3a6334"},{"t":1,"value":"#6b9a4a"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#8aa048"},{"t":0.55,"value":"#7d5a36"}]},"wind":{"trunk":0.1,"branches":0.4,"leaves":0.5,"frequency":0.8},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"hickory":{"id":"hickory","name":"Hickory","form":"broadleaf","trunk":{"length":7,"radius":0.36,"taper":0.32,"lengthVariation":0.1,"bend":0.1,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.12,"gravity":0.12,"lengthProfile":[{"t":0.42,"value":0.9},{"t":0.6,"value":1.0},{"t":0.85,"value":0.9},{"t":1.0,"value":0.6}],"count":11,"start":0.42,"end":0.97,"angle":30,"length":0.3,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.15,"count":4,"start":0.3,"end":1,"angle":38,"length":0.6,"radius":0.6}],"foliage":{"type":"compound","density":0.5,"size":0.55,"sizeVariation":0.25,"start":0.15,"angle":50},"bark":{"type":"fibrous","color":"#958b7c"},"fruit":{"type":"nut","count":0.3,"size":0.1,"sizeVariation":0.2,"hang":0.3},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#456f2c"},{"t":0.52,"value":"#456f2c"},{"t":0.6,"value":"#d8ae32"},{"t":0.7,"value":"#b07e2a"},{"t":0.97,"value":"#b07e2a"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.62,"value":1},{"t":0.78,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a","fruit":[{"t":0.25,"value":0},{"t":0.4,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.35,"value":"#7d9a3a"},{"t":0.55,"value":"#8a5a2b"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"juniper":{"id":"juniper","name":"Juniper","form":"conifer","trunk":{"length":3.4,"radius":0.15,"taper":0.4,"lengthVariation":0.15,"bend":0.25,"stems":3,"spread":22,"flare":0.15},"branches":[{"angleVariation":0.2,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.2,"gravity":0.05,"lengthProfile":[{"t":0.2,"value":1.0},{"t":0.7,"value":0.85},{"t":1.0,"value":0.45}],"count":6,"start":0.2,"end":0.95,"angle":48,"length":0.45,"radius":0.5},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.15,"gravity":0.1,"count":3,"start":0.25,"end":1,"angle":45,"length":0.5,"radius":0.5}],"foliage":{"type":"scale","density":0.18,"size":0.7,"sizeVariation":0.25,"start":0.1,"angle":45},"bark":{"type":"fibrous","color":"#9a8a7a"},"fruit":{"type":"berry","count":0.35,"size":0.1,"sizeVariation":0.2,"hang":0.3},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#6a8f62"},{"t":0.25,"value":"#4f7558"},{"t":0.55,"value":"#4f7558"},{"t":0.75,"value":"#4a654e"},{"t":0.92,"value":"#4a654e"},{"t":1,"value":"#6a8f62"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#7f9a5a"},{"t":0.6,"value":"#4f5f8f"}]},"wind":{"trunk":0.05,"branches":0.3,"leaves":0.4,"frequency":0.9},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"mahogany":{"id":"mahogany","name":"Mahogany","form":"broadleaf","trunk":{"length":8,"radius":0.46,"taper":0.34,"lengthVariation":0.1,"bend":0.06,"flare":0.8},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.42,"bend":0.1,"gravity":0.12,"lengthProfile":[{"t":0.66,"value":1.0},{"t":1.0,"value":0.55}],"angleProfile":[{"t":0.66,"value":1.05},{"t":1.0,"value":0.6}],"count":6,"start":0.66,"end":0.97,"angle":62,"length":0.5,"radius":0.62},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.18,"count":3,"start":0.3,"end":1,"angle":48,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":0.15,"count":2,"start":0.4,"end":1,"angle":40,"length":0.5,"radius":0.6}],"foliage":{"type":"compound","density":0.5,"size":0.7,"sizeVariation":0.2,"start":0.15,"angle":50},"bark":{"type":"plated","color":"#9a7462"},"fruit":{"type":"pear","count":0.3,"size":0.18,"sizeVariation":0.15,"hang":0},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#8a5a32"},{"t":0.12,"value":"#2f5a26"},{"t":0.8,"value":"#2f5a26"},{"t":0.88,"value":"#5a6a2a"},{"t":1,"value":"#8a5a32"}],"leafCoverage":[{"t":0,"value":0.85},{"t":0.1,"value":1},{"t":0.8,"value":1},{"t":0.92,"value":0.7},{"t":1,"value":0.85}],"blossom":[{"t":0,"value":0}],"blossomColor":"#e8e2b0","fruit":[{"t":0.2,"value":0},{"t":0.35,"value":1},{"t":0.85,"value":1},{"t":0.95,"value":0}],"fruitColor":[{"t":0.35,"value":"#6a7a3a"},{"t":0.75,"value":"#6a4a30"}]},"wind":{"trunk":0.05,"branches":0.25,"leaves":0.5,"frequency":0.8},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"maple":{"id":"maple","name":"Maple","form":"broadleaf","trunk":{"length":4.2,"radius":0.38,"taper":0.32,"lengthVariation":0.1,"bend":0.08,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.1,"gravity":0.1,"lengthProfile":[{"t":0.42,"value":0.85},{"t":0.6,"value":1.0},{"t":0.85,"value":0.8},{"t":1.0,"value":0.4}],"angleProfile":[{"t":0.42,"value":1.3},{"t":1.0,"value":0.55}],"count":9,"start":0.42,"end":0.96,"angle":48,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":0.2,"count":5,"start":0.25,"end":1,"angle":42,"length":0.55,"radius":0.6}],"foliage":{"type":"palmate","density":0.55,"size":0.55,"sizeVariation":0.2,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#958c80"},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#3f6e2a"},{"t":0.52,"value":"#3f6e2a"},{"t":0.6,"value":"#e8641c"},{"t":0.7,"value":"#d02a1c"},{"t":0.97,"value":"#d02a1c"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.62,"value":1},{"t":0.78,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0.3},{"t":0.06,"value":0}],"blossomColor":"#c9b84a"},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.7,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"oak":{"id":"oak","name":"Oak","form":"broadleaf","trunk":{"length":4.2,"radius":0.55,"taper":0.4,"lengthVariation":0.12,"bend":0.22,"flare":0.8},"branches":[{"angleVariation":0.25,"spiral":137.5,"lengthVariation":0.25,"taper":0.45,"bend":0.25,"gravity":0.06,"lengthProfile":[{"t":0.45,"value":1.0},{"t":0.75,"value":0.9},{"t":1.0,"value":0.6}],"angleProfile":[{"t":0.45,"value":1.15},{"t":1.0,"value":0.6}],"count":5,"start":0.45,"end":0.95,"angle":60,"length":0.85,"radius":0.62},{"angleVariation":0.3,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.25,"gravity":0.1,"count":3,"start":0.3,"end":1,"angle":48,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.15,"count":3,"start":0.35,"end":1,"angle":42,"length":0.5,"radius":0.6}],"foliage":{"type":"lobed","density":0.45,"size":0.6,"sizeVariation":0.25,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#8f7f6c"},"fruit":{"type":"nut","count":0.3,"size":0.09,"sizeVariation":0.2,"hang":0.3},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#3d6b2a"},{"t":0.52,"value":"#3d6b2a"},{"t":0.6,"value":"#b08a2e"},{"t":0.7,"value":"#8a5a25"},{"t":0.97,"value":"#8a5a25"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.62,"value":1},{"t":0.78,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a","fruit":[{"t":0.25,"value":0},{"t":0.4,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.35,"value":"#7d9a3a"},{"t":0.55,"value":"#8a5a2b"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"olive":{"id":"olive","name":"Olive","form":"broadleaf","trunk":{"length":2.6,"radius":0.22,"taper":0.45,"lengthVariation":0.12,"bend":0.35,"stems":3,"spread":20,"gravity":0.1,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.3,"gravity":0.12,"angleProfile":[{"t":0.4,"value":1.1},{"t":1.0,"value":0.6}],"count":3,"start":0.4,"end":0.95,"angle":55,"length":0.9,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.3,"gravity":0.25,"count":2,"start":0.3,"end":1,"angle":45,"length":0.55,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.2,"gravity":0.3,"count":2,"start":0.35,"end":1,"angle":45,"length":0.5,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.45,"sizeVariation":0.25,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#c2bdb0"},"fruit":{"type":"round","count":0.6,"size":0.16,"sizeVariation":0.15,"hang":0.9},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#71845a"},{"t":1,"value":"#71845a"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0},{"t":0.08,"value":0},{"t":0.13,"value":0.35},{"t":0.154,"value":0.315},{"t":0.19,"value":0}],"blossomColor":"#f1ecc8","fruit":[{"t":0.24,"value":0},{"t":0.4,"value":1},{"t":0.66,"value":1},{"t":0.74,"value":0}],"fruitColor":[{"t":0.4,"value":"#7f9a3a"},{"t":0.55,"value":"#6a4a3a"},{"t":0.64,"value":"#3a2232"}]},"wind":{"trunk":0.04,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"peach":{"id":"peach","name":"Peach","form":"broadleaf","trunk":{"length":1.6,"radius":0.2,"taper":0.45,"lengthVariation":0.12,"bend":0.2,"flare":0.4},"branches":[{"angleVariation":0.12,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.02,"angleProfile":[{"t":0.6,"value":1.0},{"t":1.0,"value":0.95}],"count":4,"start":0.6,"end":1,"angle":55,"length":1.6,"radius":0.65},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.15,"count":3,"start":0.3,"end":1,"angle":45,"length":0.45,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.15,"count":3,"start":0.3,"end":1,"angle":40,"length":0.45,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.42,"sizeVariation":0.25,"start":0.1,"angle":55},"bark":{"type":"smooth","color":"#957569"},"fruit":{"type":"round","count":0.6,"size":0.32,"sizeVariation":0.15,"hang":0.9},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#5a8a30"},{"t":0.54,"value":"#5a8a30"},{"t":0.6,"value":"#c9a83a"},{"t":0.7,"value":"#b07a2a"},{"t":1,"value":"#b07a2a"}],"leafCoverage":[{"t":0,"value":0},{"t":0.05,"value":0},{"t":0.16,"value":1},{"t":0.6,"value":1},{"t":0.72,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.01,"value":0},{"t":0.06,"value":1},{"t":0.092,"value":0.9},{"t":0.14,"value":0}],"blossomColor":"#f39ab8","fruit":[{"t":0.16,"value":0},{"t":0.3,"value":1},{"t":0.5,"value":1},{"t":0.58,"value":0}],"fruitColor":[{"t":0.22,"value":"#9bb84a"},{"t":0.34,"value":"#f0b048"},{"t":0.44,"value":"#e66a3e"}]},"wind":{"trunk":0.06,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"pear":{"id":"pear","name":"Pear","form":"broadleaf","trunk":{"length":6,"radius":0.26,"taper":0.35,"lengthVariation":0.12,"bend":0.1,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.1,"gravity":0.12,"lengthProfile":[{"t":0.3,"value":0.9},{"t":0.55,"value":1.0},{"t":1.0,"value":0.35}],"count":8,"start":0.3,"end":0.96,"angle":28,"length":0.44,"radius":0.5},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.1,"gravity":0.15,"count":5,"start":0.3,"end":1,"angle":35,"length":0.45,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.45,"sizeVariation":0.25,"start":0.05,"angle":45},"bark":{"type":"plated","color":"#7d7468"},"fruit":{"type":"pear","count":0.4,"size":0.36,"sizeVariation":0.15,"hang":1},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#3a682c"},{"t":0.56,"value":"#3a682c"},{"t":0.62,"value":"#b8402a"},{"t":0.72,"value":"#8a2a24"},{"t":1,"value":"#8a2a24"}],"leafCoverage":[{"t":0,"value":0},{"t":0.04,"value":0},{"t":0.16,"value":1},{"t":0.62,"value":1},{"t":0.74,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.02,"value":0},{"t":0.07,"value":1},{"t":0.10600000000000001,"value":0.9},{"t":0.16,"value":0}],"blossomColor":"#fbf8f2","fruit":[{"t":0.18,"value":0},{"t":0.34,"value":1},{"t":0.6,"value":1},{"t":0.68,"value":0}],"fruitColor":[{"t":0.3,"value":"#8fb23e"},{"t":0.45,"value":"#b9c04a"},{"t":0.56,"value":"#d9b44a"}]},"wind":{"trunk":0.06,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"pine":{"id":"pine","name":"Pine","form":"conifer","trunk":{"length":9,"radius":0.3,"taper":0.35,"lengthVariation":0.12,"bend":0.12,"flare":0.15},"branches":[{"angleVariation":0.2,"spiral":137.5,"lengthVariation":0.15,"taper":0.35,"bend":0.18,"gravity":0.05,"lengthProfile":[{"t":0.58,"value":0.8},{"t":0.8,"value":1.0},{"t":1.0,"value":0.85}],"angleProfile":[{"t":0.58,"value":1.25},{"t":1.0,"value":0.9}],"count":11,"start":0.58,"end":0.98,"angle":72,"length":0.3,"radius":0.45},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.35,"bend":0.15,"gravity":0.25,"count":4,"start":0.3,"end":1,"angle":45,"length":0.42,"radius":0.5}],"foliage":{"type":"needle","density":0.3,"size":1.0,"sizeVariation":0.2,"start":0.4,"angle":40},"bark":{"type":"plated","color":"#b08a70"},"fruit":{"type":"cone","count":0.25,"size":0.16,"sizeVariation":0.2,"hang":0.2},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#5a8a40"},{"t":0.25,"value":"#41703a"},{"t":0.55,"value":"#41703a"},{"t":0.75,"value":"#355f33"},{"t":0.92,"value":"#355f33"},{"t":1,"value":"#5a8a40"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#6f8a3a"},{"t":0.55,"value":"#8a6235"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.4,"frequency":0.8},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"plum":{"id":"plum","name":"Plum","form":"broadleaf","trunk":{"length":2.8,"radius":0.22,"taper":0.4,"lengthVariation":0.12,"bend":0.2,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.22,"gravity":0.08,"lengthProfile":[{"t":0.45,"value":0.9},{"t":0.7,"value":1.0},{"t":1.0,"value":0.7}],"angleProfile":[{"t":0.45,"value":1.3},{"t":1.0,"value":0.8}],"count":5,"start":0.45,"end":0.98,"angle":36,"length":0.9,"radius":0.55},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.25,"gravity":0.1,"count":3,"start":0.25,"end":1,"angle":45,"length":0.45,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.25,"gravity":0.05,"count":3,"start":0.3,"end":1,"angle":48,"length":0.45,"radius":0.6}],"foliage":{"type":"broad","density":0.45,"size":0.38,"sizeVariation":0.25,"start":0.05,"angle":45},"bark":{"type":"furrowed","color":"#8a766c"},"fruit":{"type":"round","count":0.45,"size":0.26,"sizeVariation":0.15,"hang":1},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a9c95e"},{"t":0.2,"value":"#365f2a"},{"t":0.54,"value":"#365f2a"},{"t":0.6,"value":"#9a7a30"},{"t":0.7,"value":"#7a4a2a"},{"t":1,"value":"#7a4a2a"}],"leafCoverage":[{"t":0,"value":0},{"t":0.03,"value":0},{"t":0.15,"value":1},{"t":0.6,"value":1},{"t":0.72,"value":0}],"blossom":[{"t":0,"value":0},{"t":0.01,"value":0},{"t":0.06,"value":1},{"t":0.092,"value":0.9},{"t":0.14,"value":0}],"blossomColor":"#fbf6f0","fruit":[{"t":0.16,"value":0},{"t":0.32,"value":1},{"t":0.56,"value":1},{"t":0.64,"value":0}],"fruitColor":[{"t":0.26,"value":"#8db33a"},{"t":0.38,"value":"#8a3a5a"},{"t":0.48,"value":"#4a2160"}]},"wind":{"trunk":0.06,"branches":0.32,"leaves":0.65,"frequency":1},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"red-oak":{"id":"red-oak","name":"Red Oak","form":"broadleaf","trunk":{"length":7.2,"radius":0.4,"taper":0.32,"lengthVariation":0.1,"bend":0.06,"flare":0.8},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.4,"bend":0.1,"gravity":0.12,"lengthProfile":[{"t":0.5,"value":0.85},{"t":0.7,"value":1.0},{"t":1.0,"value":0.45}],"angleProfile":[{"t":0.5,"value":1.3},{"t":1.0,"value":0.6}],"count":7,"start":0.5,"end":0.96,"angle":52,"length":0.5,"radius":0.55},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.15,"count":3,"start":0.3,"end":1,"angle":42,"length":0.6,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.2,"count":2,"start":0.4,"end":1,"angle":38,"length":0.55,"radius":0.6}],"foliage":{"type":"lobed","density":0.5,"size":0.62,"sizeVariation":0.25,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#86807a"},"fruit":{"type":"nut","count":0.3,"size":0.09,"sizeVariation":0.2,"hang":0.3},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#355f2a"},{"t":0.52,"value":"#355f2a"},{"t":0.6,"value":"#b8402a"},{"t":0.7,"value":"#8e2418"},{"t":0.97,"value":"#8e2418"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.66,"value":1},{"t":0.8,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a","fruit":[{"t":0.25,"value":0},{"t":0.4,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.35,"value":"#7d9a3a"},{"t":0.55,"value":"#8a5a2b"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"redwood":{"id":"redwood","name":"Redwood","form":"conifer","trunk":{"length":15,"radius":0.45,"taper":0.12,"lengthVariation":0.1,"bend":0.02,"flare":0.8},"branches":[{"angleVariation":0.12,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.06,"gravity":-0.2,"lengthProfile":[{"t":0.28,"value":1.0},{"t":0.75,"value":0.85},{"t":0.97,"value":0.3},{"t":1.0,"value":0.2}],"angleProfile":[{"t":0.28,"value":1.05},{"t":0.8,"value":0.95},{"t":1.0,"value":0.5}],"count":21,"start":0.28,"end":0.985,"angle":92,"length":0.13,"radius":0.25},{"angleVariation":0.15,"spiral":180,"lengthVariation":0.15,"taper":0.3,"bend":0.08,"gravity":-0.4,"count":3,"start":0.2,"end":1,"angle":50,"length":0.5,"radius":0.5}],"foliage":{"type":"needle","density":0.18,"size":0.95,"sizeVariation":0.2,"start":0,"angle":45},"bark":{"type":"fibrous","color":"#b87a62"},"fruit":{"type":"cone","count":0.12,"size":0.12,"sizeVariation":0.2,"hang":0.6},"roots":{"count":7,"length":0.12,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#4f7d3e"},{"t":0.25,"value":"#365f33"},{"t":0.55,"value":"#365f33"},{"t":0.75,"value":"#2e522d"},{"t":0.92,"value":"#2e522d"},{"t":1,"value":"#4f7d3e"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#7d9440"},{"t":0.55,"value":"#7a4f30"}]},"wind":{"trunk":0.05,"branches":0.25,"leaves":0.35,"frequency":0.7},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"sequoia":{"id":"sequoia","name":"Sequoia","form":"conifer","trunk":{"length":10,"radius":0.9,"taper":0.15,"lengthVariation":0.1,"bend":0.02,"flare":0.8},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.1,"gravity":0.18,"lengthProfile":[{"t":0.38,"value":0.75},{"t":0.55,"value":1.0},{"t":0.85,"value":0.8},{"t":1.0,"value":0.45}],"angleProfile":[{"t":0.38,"value":1.2},{"t":1.0,"value":0.55}],"count":16,"start":0.38,"end":0.98,"angle":70,"length":0.26,"radius":0.2},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.1,"gravity":0.2,"count":4,"start":0.3,"end":1,"angle":40,"length":0.4,"radius":0.5}],"foliage":{"type":"scale","density":0.18,"size":1.0,"sizeVariation":0.2,"start":0.1,"angle":40},"bark":{"type":"fibrous","color":"#d4955e"},"fruit":{"type":"cone","count":0.15,"size":0.15,"sizeVariation":0.2,"hang":0.4},"roots":{"count":7,"length":0.12,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#6a9450"},{"t":0.25,"value":"#4b7a42"},{"t":0.55,"value":"#4b7a42"},{"t":0.75,"value":"#3f6a3a"},{"t":0.92,"value":"#3f6a3a"},{"t":1,"value":"#6a9450"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#7f9a45"},{"t":0.55,"value":"#7a5232"}]},"wind":{"trunk":0.04,"branches":0.25,"leaves":0.35,"frequency":0.7},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"spruce":{"id":"spruce","name":"Spruce","form":"conifer","trunk":{"length":8,"radius":0.24,"taper":0.1,"lengthVariation":0.12,"bend":0.02,"flare":0.15},"branches":[{"angleVariation":0.06,"spiral":137.5,"lengthVariation":0.15,"taper":0.3,"bend":0.04,"gravity":-0.08,"lengthProfile":[{"t":0.04,"value":1.0},{"t":0.93,"value":0.1},{"t":1.0,"value":0.08}],"angleProfile":[{"t":0.04,"value":1.05},{"t":0.7,"value":0.9},{"t":1.0,"value":0.45}],"count":20,"start":0.04,"end":0.93,"angle":90,"length":0.32,"radius":0.3},{"angleVariation":0.15,"spiral":120,"lengthVariation":0.15,"taper":0.3,"bend":0.05,"gravity":-0.25,"count":3,"start":0.3,"end":1,"angle":45,"length":0.45,"radius":0.5}],"foliage":{"type":"needle","density":0.18,"size":0.92,"sizeVariation":0.2,"start":0,"angle":35},"bark":{"type":"plated","color":"#928070"},"fruit":{"type":"cone","count":0.12,"size":0.24,"sizeVariation":0.2,"hang":1},"roots":{"count":3,"length":0.1,"lengthVariation":0.3,"radius":0.22,"angle":20,"bend":0.25},"season":{"leafColor":[{"t":0,"value":"#3f7048"},{"t":0.25,"value":"#2a5638"},{"t":0.55,"value":"#2a5638"},{"t":0.75,"value":"#22462e"},{"t":0.92,"value":"#22462e"},{"t":1,"value":"#3f7048"}],"leafCoverage":[{"t":0,"value":1}],"blossom":[{"t":0,"value":0}],"blossomColor":"#c9b46a","fruit":[{"t":0,"value":1}],"fruitColor":[{"t":0.15,"value":"#7a8f3a"},{"t":0.55,"value":"#7a5434"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.35,"frequency":0.8},"variation":{"color":0.08,"growth":0.1,"season":0.05}},"teak":{"id":"teak","name":"Teak","form":"broadleaf","trunk":{"length":7.5,"radius":0.4,"taper":0.36,"lengthVariation":0.1,"bend":0.08,"flare":0.8},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.42,"bend":0.12,"gravity":0.1,"lengthProfile":[{"t":0.62,"value":1.0},{"t":1.0,"value":0.55}],"count":7,"start":0.62,"end":0.96,"angle":50,"length":0.4,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.15,"count":4,"start":0.35,"end":1,"angle":45,"length":0.6,"radius":0.6}],"foliage":{"type":"broad","density":0.3,"size":1.25,"sizeVariation":0.25,"start":0.3,"angle":60},"bark":{"type":"fibrous","color":"#a39886"},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#8fb04a"},{"t":0.15,"value":"#4c7a2e"},{"t":0.6,"value":"#4c7a2e"},{"t":0.7,"value":"#8a6e3a"},{"t":0.85,"value":"#7a5a32"},{"t":1,"value":"#8fb04a"}],"leafCoverage":[{"t":0,"value":0.4},{"t":0.1,"value":1},{"t":0.7,"value":1},{"t":0.86,"value":0},{"t":0.95,"value":0},{"t":1,"value":0.4}],"blossom":[{"t":0.4,"value":0},{"t":0.46,"value":0.25},{"t":0.54,"value":0.25},{"t":0.6,"value":0}],"blossomColor":"#f2efe2"},"wind":{"trunk":0.06,"branches":0.3,"leaves":0.8,"frequency":0.8},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"walnut":{"id":"walnut","name":"Walnut","form":"broadleaf","trunk":{"length":3.6,"radius":0.48,"taper":0.35,"lengthVariation":0.12,"bend":0.14,"flare":0.4},"branches":[{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.18,"lengthProfile":[{"t":0.55,"value":1.0},{"t":0.75,"value":0.95},{"t":1.0,"value":0.55}],"angleProfile":[{"t":0.55,"value":1.1},{"t":1.0,"value":0.6}],"count":5,"start":0.55,"end":0.95,"angle":62,"length":0.95,"radius":0.62},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.2,"count":3,"start":0.3,"end":1,"angle":48,"length":0.5,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.15,"count":3,"start":0.35,"end":1,"angle":40,"length":0.45,"radius":0.6}],"foliage":{"type":"compound","density":0.35,"size":0.85,"sizeVariation":0.25,"start":0.25,"angle":55},"bark":{"type":"furrowed","color":"#8a8278"},"fruit":{"type":"nut","count":0.3,"size":0.12,"sizeVariation":0.15,"hang":0.4},"roots":{"count":5,"length":0.2,"lengthVariation":0.3,"radius":0.3,"angle":14,"bend":0.3},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#66873a"},{"t":0.5,"value":"#66873a"},{"t":0.58,"value":"#c4ac48"},{"t":0.6799999999999999,"value":"#8e7a40"},{"t":0.97,"value":"#8e7a40"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.6,"value":1},{"t":0.72,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a","fruit":[{"t":0.25,"value":0},{"t":0.4,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.35,"value":"#7a9a3a"},{"t":0.6,"value":"#5a4a2a"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}},"white-oak":{"id":"white-oak","name":"White Oak","form":"broadleaf","trunk":{"length":2.8,"radius":0.55,"taper":0.35,"lengthVariation":0.12,"bend":0.18,"flare":0.8},"branches":[{"angleVariation":0.1,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.12,"gravity":0.12,"lengthProfile":[{"t":0.6,"value":1.0},{"t":1.0,"value":0.8}],"angleProfile":[{"t":0.6,"value":1.05},{"t":1.0,"value":0.8}],"count":5,"start":0.6,"end":0.98,"angle":84,"length":1.7,"radius":0.62},{"angleVariation":0.15,"spiral":180,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.3,"count":3,"start":0.3,"end":1,"angle":55,"length":0.45,"radius":0.6},{"angleVariation":0.15,"spiral":137.5,"lengthVariation":0.15,"taper":0.45,"bend":0.15,"gravity":0.3,"count":3,"start":0.35,"end":1,"angle":45,"length":0.5,"radius":0.6}],"foliage":{"type":"lobed","density":0.45,"size":0.6,"sizeVariation":0.25,"start":0.05,"angle":50},"bark":{"type":"furrowed","color":"#a8a196"},"fruit":{"type":"nut","count":0.3,"size":0.09,"sizeVariation":0.2,"hang":0.3},"roots":{"count":7,"length":0.3,"lengthVariation":0.3,"radius":0.4,"angle":10,"bend":0.35},"season":{"leafColor":[{"t":0,"value":"#a5c45a"},{"t":0.2,"value":"#5e8048"},{"t":0.52,"value":"#5e8048"},{"t":0.6,"value":"#9a6a3a"},{"t":0.7,"value":"#7a5232"},{"t":0.97,"value":"#7a5232"},{"t":1,"value":"#a5c45a"}],"leafCoverage":[{"t":0,"value":0.3},{"t":0.1,"value":1},{"t":0.72,"value":1},{"t":0.9,"value":0},{"t":0.96,"value":0},{"t":1,"value":0.3}],"blossom":[{"t":0,"value":0}],"blossomColor":"#d8d48a","fruit":[{"t":0.25,"value":0},{"t":0.4,"value":1},{"t":0.62,"value":1},{"t":0.7,"value":0}],"fruitColor":[{"t":0.35,"value":"#7d9a3a"},{"t":0.55,"value":"#8a5a2b"}]},"wind":{"trunk":0.08,"branches":0.3,"leaves":0.6,"frequency":0.9},"variation":{"color":0.1,"growth":0.1,"season":0.05}}};
  const SPECIES_NAMES = Object.keys(SPECIES);
  const SPECIES_ZH = {"almond":{"zh":"扁桃树","desc":"地中海小型落叶乔木，早春先花后叶，开淡粉色花朵。"},"apple":{"zh":"苹果树","desc":"常见果园阔叶树，树冠圆润舒展，春季绽放粉白花簇，秋季挂果。"},"ash":{"zh":"欧洲白蜡树","desc":"高大轻盈的欧洲林地阔叶树，羽状复叶疏朗透光。"},"baobab":{"zh":"猴面包树","desc":"马达加斯加标志性巨木，粗壮光滑的柱状树干顶端簇生扁平枝冠。"},"beech":{"zh":"欧洲山毛榉","desc":"银灰光滑树皮与致密穹顶树冠，秋季叶片转为古铜色。"},"birch":{"zh":"垂枝桦","desc":"细长优雅的先锋树种，具纸质白树皮与轻垂细枝。"},"cedar":{"zh":"黎巴嫩雪松","desc":"雄伟常绿针叶树，枝叶呈宽阔平顶分层结构。"},"cherry":{"zh":"欧洲甜樱桃","desc":"春日如云的白色花海，初夏结出深红樱桃，秋叶橙红。"},"chestnut":{"zh":"欧洲甜栗","desc":"长寿阔叶乔木，树皮深裂常呈螺旋纹理，秋结带刺栗果。"},"douglas-fir":{"zh":"花旗松","desc":"北美西部高耸针叶树，树冠狭长呈圆锥形。"},"elm":{"zh":"美洲榆","desc":"经典花瓶状高大树冠，秋叶金黄，曾广植于城市林荫道。"},"hemlock":{"zh":"加拿大铁杉","desc":"耐荫常绿针叶树，短扁针叶配以优雅微垂的树梢。"},"hickory":{"zh":"粗皮山核桃","desc":"高大北美阔叶树，树皮呈长条状剥落，秋叶金黄。"},"juniper":{"zh":"刺柏","desc":"低矮常多干的常绿针叶树，具鳞叶与蓝黑色浆果状球果。"},"mahogany":{"zh":"大叶桃花心木","desc":"热带硬木乔木，树干高直，树冠宽广。"},"maple":{"zh":"糖枫","desc":"掌状叶致密圆冠，以绚烂红橙秋色与枫糖浆闻名。"},"oak":{"zh":"英国橡树","desc":"经典林地阔叶巨树，树干粗犷、主枝宽展，结橡果。"},"olive":{"zh":"油橄榄","desc":"地中海常绿乔木，银绿叶片配以苍劲扭曲树干，寿逾数百年。"},"peach":{"zh":"桃树","desc":"小型果树，早春盛放艳粉桃花，夏季结绒毛鲜桃。"},"pear":{"zh":"西洋梨树","desc":"直立圆润树冠，春开白花，夏末秋初结金黄梨果。"},"pine":{"zh":"欧洲赤松","desc":"常绿针叶树，上部树皮橙红剥落，成熟后呈平顶伞冠。"},"plum":{"zh":"欧洲李树","desc":"小型果园乔木，早春满树白花，夏末结深紫李果。"},"red-oak":{"zh":"北美红橡","desc":"生长迅速的北美橡树，尖裂叶片在秋季呈现炽烈火红。"},"redwood":{"zh":"北美红杉","desc":"地球最高树种，树干纤细笔直，树皮厚实呈红褐色纤维状。"},"sequoia":{"zh":"巨杉","desc":"地球体积最庞大的巨木，树干巍峨，可存活三千年以上。"},"spruce":{"zh":"挪威云杉","desc":"经典圣诞树轮廓，尖塔形常绿树冠配以下垂小枝。"},"teak":{"zh":"柚木","desc":"南亚与东南亚热带硬木，宽大叶片，木质金黄耐久。"},"walnut":{"zh":"核桃树","desc":"宽展阔叶乔木，具芳香羽状复叶与绿色外果皮核桃。"},"white-oak":{"zh":"北美白橡","desc":"宏伟北美阔叶树，浅灰鳞片状树皮，秋叶呈紫红色。"}};

  global.CasmoTreeCore = {
    generateTree,
    generateLightTree,
    lightDefinition,
    applyStyle,
    extendDefinition,
    parseDefinition,
    evaluateSeason,
    leafSeason,
    fruitSeason,
    partSeasonAt,
    wrapSeason,
    hexToLinear,
    srgbToLinear,
    rootSides,
    SEASON_PROFILES,
    SPECIES,
    SPECIES_NAMES,
    SPECIES_ZH,
    SUPPORTED_STYLES: ['painterly', 'stylized'],
  };
})(typeof window !== 'undefined' ? window : globalThis);
