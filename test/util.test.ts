import { test } from "node:test";
import * as assert from "node:assert/strict";
import { flattenValues, getProperty, linkpathOf, shuffled, step, matchesQuery, DoublePress } from "../src/util";

test("flattenValues handles every frontmatter shape", () => {
	assert.deepEqual(flattenValues("Foo"), ["Foo"]);
	assert.deepEqual(flattenValues("[[Foo]]"), ["[[Foo]]"]);
	assert.deepEqual(flattenValues([["Foo"]]), ["Foo"]); // unquoted `field: [[Foo]]`
	assert.deepEqual(flattenValues([[["A"]], "[[B]]"]), ["A", "[[B]]"]);
	assert.deepEqual(flattenValues([null, "", " x "]), ["x"]);
	assert.deepEqual(flattenValues(undefined), []);
});

test("getProperty ignores case", () => {
	assert.equal(getProperty({ Branch: "x" }, "branch"), "x");
	assert.equal(getProperty({ branch: "y" }, "branch"), "y");
	assert.equal(getProperty({}, "branch"), undefined);
	assert.equal(getProperty(undefined, "branch"), undefined);
});

test("linkpathOf", () => {
	assert.equal(linkpathOf("[[Foo]]"), "Foo");
	assert.equal(linkpathOf('"[[Foo]]"'), "Foo");
	assert.equal(linkpathOf("[[Atlas/Branches/Foo|Alias]]"), "Atlas/Branches/Foo");
	assert.equal(linkpathOf("![[Foo#^abc]]"), "Foo");
	assert.equal(linkpathOf("[x](Atlas/Foo%20Bar.md)"), "Atlas/Foo Bar");
	assert.equal(linkpathOf("Foo"), "Foo");
});

test("step wraps or clamps", () => {
	assert.equal(step(4, 1, 5, true), 0);
	assert.equal(step(0, -1, 5, true), 4);
	assert.equal(step(4, 1, 5, false), 4);
	assert.equal(step(0, -1, 5, false), 0);
	assert.equal(step(0, 1, 0, true), -1);
});

test("shuffled keeps every element and leaves the input alone", () => {
	const a = [1, 2, 3, 4, 5];
	assert.deepEqual([...shuffled(a)].sort(), a);
	assert.deepEqual(a, [1, 2, 3, 4, 5]);
});

test("matchesQuery needs every word, in any order and case", () => {
	assert.ok(matchesQuery("Atlas/Leaves/Discount rate.md\n#finance", "RATE #fin"));
	assert.ok(matchesQuery("anything", "  "));
	assert.ok(!matchesQuery("Discount rate", "discount bond"));
});

test("DoublePress needs two presses close together, and a third starts over", () => {
	const d = new DoublePress(500);
	assert.deepEqual([0, 300, 400, 1000, 1200].map((t) => d.press(t)), [false, true, false, false, true]);
	d.press(2000);
	d.reset();
	assert.equal(d.press(2100), false);
});
