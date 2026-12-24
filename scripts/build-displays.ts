/**
 * Builds the program that says which displays a Mac has. `bring-programs.ts` puts it beside the node, whose
 * `src/bench/displays.ts` starts it. It needs no permission of macOS.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const SOURCE = String.raw`
/* displays: prints those there are as JSON, the main one first. */
#import <AppKit/AppKit.h>

int main(void) {
  @autoreleasepool {
    NSMutableArray *all = [NSMutableArray array];
    for (NSScreen *screen in NSScreen.screens)
      [all addObject:@{@"id" : [screen.deviceDescription[@"NSScreenNumber"] stringValue], @"name" : screen.localizedName}];
    NSData *line = [NSJSONSerialization dataWithJSONObject:all options:0 error:nil];
    fwrite(line.bytes, 1, line.length, stdout);
    fputc('\n', stdout);
  }
  return 0;
}
`;

export async function buildDisplays(program: string, identity = "-"): Promise<void> {
  const source = `${program}.m`;
  mkdirSync(dirname(program), { recursive: true });
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Werror -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework AppKit -o ${program} ${source}`;
  rmSync(source);
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${program}`.quiet();
}
