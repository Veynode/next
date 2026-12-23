/**
 * Builds the program that says which displays a Mac has, and which window is in front, and where: a phone that controls
 * the computer shows only that one. `bring-programs.ts` puts it beside the node, whose `src/bench/phone-window.ts` starts it. It needs no
 * permission of macOS: it moves nothing, and reads no title.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const SOURCE = String.raw`
/*
 * front-window
 *
 * Prints a line of JSON when something of this changes, for as long as its standard input is open: the main display, the
 * area of it that windows can have, the window in front with its frame, whether it is in full screen, and the place of the menus that are open over it.
 * In points from the top left corner of the main display.
 *
 * With "displays" it prints those there are instead, the main one first, and ends.
 */
#import <AppKit/AppKit.h>
#import <string.h>

static const NSTimeInterval LOOK = 0.25;
/* Since macOS 27 the window of a menu has so much around it that is empty, for its shadow. */
static const CGFloat SHADOW = 70;
/* Smaller ones are no windows to a person. */
static const CGFloat LEAST = 60;

static NSDictionary *said(CGRect rect) {
  return @{@"x" : @(rect.origin.x), @"y" : @(rect.origin.y), @"width" : @(rect.size.width),
           @"height" : @(rect.size.height)};
}

static NSDictionary *look(void) {
  NSScreen *screen = NSScreen.screens.firstObject;
  if (!screen) return nil;
  NSRect all = screen.frame, area = screen.visibleFrame;
  area.origin.y = NSMaxY(all) - NSMaxY(area);
  NSMutableDictionary *now = [@{@"screen" : said(all), @"area" : said(area)} mutableCopy];

  pid_t app = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
  NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
      kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
  CGRect front = CGRectNull, menus = CGRectNull;
  int number = 0;
  /* From the front to the back. */
  for (NSDictionary *window in windows) {
    CGRect frame;
    if ([window[(id)kCGWindowOwnerPID] intValue] != app || [window[(id)kCGWindowAlpha] doubleValue] == 0) continue;
    if (!CGRectMakeWithDictionaryRepresentation((CFDictionaryRef)window[(id)kCGWindowBounds], &frame)) continue;
    int layer = [window[(id)kCGWindowLayer] intValue];
    if (layer == CGWindowLevelForKey(kCGPopUpMenuWindowLevelKey)) {
      if (@available(macOS 27.0, *))
        if (MIN(frame.size.width, frame.size.height) > 2 * SHADOW) frame = CGRectInset(frame, SHADOW, SHADOW);
      menus = CGRectUnion(menus, frame);
    }
    if (layer != 0 || number || frame.size.width < LEAST || frame.size.height < LEAST) continue;
    number = [window[(id)kCGWindowNumber] intValue];
    front = frame;
  }
  if (!number) return now;
  now[@"window"] = @(number);
  now[@"app"] = @(app);
  now[@"frame"] = said(front);
  /* Such a window covers a display, with the menu bar's place as well. */
  CGDirectDisplayID displays[16];
  uint32_t count = 0;
  if (CGGetActiveDisplayList(16, displays, &count) == kCGErrorSuccess)
    for (uint32_t i = 0; i < count; i++)
      if (CGRectEqualToRect(CGDisplayBounds(displays[i]), front)) now[@"isFull"] = @YES;
  if (!CGRectIsNull(menus)) now[@"menu"] = said(menus);
  return now;
}

static void say(id what) {
  NSData *line = [NSJSONSerialization dataWithJSONObject:what options:0 error:nil];
  fwrite(line.bytes, 1, line.length, stdout);
  fputc('\n', stdout);
  fflush(stdout);
}

static NSArray *displays(void) {
  NSMutableArray *all = [NSMutableArray array];
  for (NSScreen *screen in NSScreen.screens)
    [all addObject:@{@"id" : [screen.deviceDescription[@"NSScreenNumber"] stringValue], @"name" : screen.localizedName}];
  return all;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    [NSApplication.sharedApplication setActivationPolicy:NSApplicationActivationPolicyProhibited];
    if (argc > 1 && !strcmp(argv[1], "displays")) {
      say(displays());
      return 0;
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
      char ignored[64];
      while (read(STDIN_FILENO, ignored, sizeof ignored) > 0) {}
      exit(0);
    });
    __block NSDictionary *last;
    [NSTimer scheduledTimerWithTimeInterval:LOOK repeats:YES block:^(NSTimer *timer) {
      NSDictionary *now = look();
      if (!now || [now isEqual:last]) return;
      last = now;
      say(now);
    }];
    [NSApp run];
  }
  return 0;
}
`;

export async function buildFrontWindow(program: string, identity = "-"): Promise<void> {
  const source = `${program}.m`;
  mkdirSync(dirname(program), { recursive: true });
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Werror -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework AppKit -o ${program} ${source}`;
  rmSync(source);
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${program}`.quiet();
}
