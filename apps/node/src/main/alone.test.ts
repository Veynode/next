import { dlopen } from "bun:ffi";
import { expect, test } from "bun:test";
import { resolve } from "node:path";

const main = resolve(import.meta.dir, "../main.ts");

test.if(process.platform === "darwin")(
  "a program answers to macOS for itself, and keeps its number, words and pipes",
  async () => {
    const command = ["/bin/sh", "-c", 'echo "$$ $1 $GIVEN"; cat <&3', "sh", "--a word"];
    const child = Bun.spawn([process.execPath, main, "alone", "--", ...command], {
      env: { ...process.env, GIVEN: "ü" },
      stdio: ["ignore", "pipe", "inherit", "pipe"],
    });
    const reader = (child.stdout as ReadableStream<Uint8Array>).getReader();
    const read = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await read()).toBe(`${child.pid} --a word ü\n`);
    const { symbols } = dlopen("/usr/lib/libSystem.B.dylib", {
      responsibility_get_pid_responsible_for_pid: { args: ["i32"], returns: "i32" },
    });
    expect(symbols.responsibility_get_pid_responsible_for_pid(child.pid)).toBe(child.pid);
    const to = Bun.file((child.stdio as unknown as number[])[3]!).writer();
    void to.write("through the pipe");
    await to.flush();
    expect(await read()).toBe("through the pipe");
    child.kill();
    expect(await child.exited).not.toBe(0);
  },
);
