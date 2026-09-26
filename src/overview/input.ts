import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";

export async function readOverviewInput(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const before = await file.stat();
    if (!before.isFile() || before.size > 16777216)
      throw new Error(
        "Overview input must be a regular file of at most 16 MiB",
      );
    const buffer = Buffer.alloc(before.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const result = await file.read(buffer, length, buffer.length - length);
      if (result.bytesRead === 0) break;
      length += result.bytesRead;
    }
    const after = await file.stat();
    if (
      length !== before.size ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs
    )
      throw new Error("Overview input changed during import");
    const content = buffer.subarray(0, length);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(content);
    return {
      value: text.trim() ? (JSON.parse(text) as unknown) : null,
      sha256: createHash("sha256").update(content).digest("hex"),
      modifiedAt: before.mtimeMs,
    };
  } finally {
    await file.close();
  }
}
