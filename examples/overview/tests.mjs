import assert from "node:assert/strict";
import { test } from "node:test";

test("owned passing fixture", () => assert.equal(2 + 2, 4));
test("owned failing fixture", () => assert.equal(2 + 2, 5));
test.skip("owned unexecuted fixture", () => assert.fail("Must remain skipped"));
