/**
 * Builds the program that knows the apps of a Mac, makes pictures of windows small, and hears both Command keys. `bring-programs.ts` puts it beside the
 * node, whose `src/bench/apps.ts`, `src/bench/windows.ts` and `src/mcp/front-window.ts` start it. It needs no permission of macOS: of the keyboard it
 * hears only which of ⌘ ⇧ ⌃ ⌥ are held, and nothing that is typed.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const SOURCE = String.raw`
/*
 * mac-apps list: prints the apps there are as JSON, those that are open first.
 * mac-apps icon <path of an app> <pixels>: prints its icon as a PNG.
 * mac-apps shrink <png> <jpg> <pixels>: writes it as a JPEG whose longer side is not above that, and without the shadow
 * that a window has around it.
 * mac-apps watch: prints a line of JSON each time both Command keys are down, about the app in front. It ends with
 * its input, so not later than whoever has started it.
 */
#import <AppKit/AppKit.h>
#import <ImageIO/ImageIO.h>

static void print(id what) {
  NSData *line = [NSJSONSerialization dataWithJSONObject:what options:0 error:nil];
  fwrite(line.bytes, 1, line.length, stdout);
  fputc('\n', stdout);
  fflush(stdout);
}

static NSString *without_ending(NSString *name) {
  return [name.pathExtension isEqualToString:@"app"] ? name.stringByDeletingPathExtension : name;
}

/* The apps in a folder, and in the folders in it. */
static void look(NSString *folder, int deep, void (^found)(NSString *)) {
  NSArray *names = [NSFileManager.defaultManager contentsOfDirectoryAtPath:folder error:nil];
  for (NSString *name in [names sortedArrayUsingSelector:@selector(localizedStandardCompare:)]) {
    if ([name hasPrefix:@"."]) continue;
    NSString *path = [folder stringByAppendingPathComponent:name];
    BOOL is_folder = NO;
    if ([name.pathExtension isEqualToString:@"app"]) found(path);
    else if (deep > 0 && [NSFileManager.defaultManager fileExistsAtPath:path isDirectory:&is_folder] && is_folder)
      look(path, deep - 1, found);
  }
}

static int list(void) {
  NSMutableArray *all = [NSMutableArray array];
  NSMutableSet *seen = [NSMutableSet set];
  void (^add)(NSString *, NSString *, BOOL) = ^(NSString *path, NSString *name, BOOL runs) {
    NSBundle *bundle = [NSBundle bundleWithPath:path];
    NSString *called = bundle.bundleIdentifier;
    if (!called || !name.length || [seen containsObject:called]) return;
    if ([[bundle objectForInfoDictionaryKey:@"LSBackgroundOnly"] boolValue]) return;
    [seen addObject:called];
    [all addObject:@{@"id" : called, @"name" : name, @"path" : path, @"runs" : @(runs)}];
  };
  for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications)
    if (app.activationPolicy == NSApplicationActivationPolicyRegular && app.bundleURL.path)
      add(app.bundleURL.path, app.localizedName, YES);
  void (^found)(NSString *) = ^(NSString *path) {
    add(path, without_ending([NSFileManager.defaultManager displayNameAtPath:path]), NO);
  };
  look(@"/Applications", 1, found);
  look([NSHomeDirectory() stringByAppendingPathComponent:@"Applications"], 1, found);
  look(@"/System/Applications", 1, found);
  /* It is in none of them. */
  look(@"/System/Cryptexes/App/System/Applications", 0, found);
  print(all);
  return 0;
}

static int icon(NSString *path, int side) {
  if (side < 1 || side > 1024) return 2;
  NSBitmapImageRep *drawn = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:side pixelsHigh:side
    bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0
    bitsPerPixel:0];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:drawn];
  NSGraphicsContext.currentContext.imageInterpolation = NSImageInterpolationHigh;
  [[NSWorkspace.sharedWorkspace iconForFile:path] drawInRect:NSMakeRect(0, 0, side, side)];
  [NSGraphicsContext.currentContext flushGraphics];
  NSData *png = [drawn representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
  return fwrite(png.bytes, 1, png.length, stdout) == png.length ? 0 : 1;
}

/* The shadow of a window lets more through than this, and hardly any window does. */
enum { SOLID = 180 };

/* Where a picture is not clear, seen from its middle. All of it where it has no clear edges. */
static CGRect solid_part(CGImageRef picture) {
  size_t width = CGImageGetWidth(picture), height = CGImageGetHeight(picture);
  CGRect all = CGRectMake(0, 0, width, height);
  CGImageAlphaInfo alpha = CGImageGetAlphaInfo(picture);
  if (alpha == kCGImageAlphaNone || alpha == kCGImageAlphaNoneSkipLast || alpha == kCGImageAlphaNoneSkipFirst) return all;
  /* Only how solid it is, a byte for each pixel. */
  CGContextRef drawn = CGBitmapContextCreate(NULL, width, height, 8, width, NULL, (CGBitmapInfo)kCGImageAlphaOnly);
  if (!drawn) return all;
  CGContextDrawImage(drawn, all, picture);
  const unsigned char *at = CGBitmapContextGetData(drawn);
  size_t left = 0, right = width, top = 0, bottom = height;
  const unsigned char *line = at + height / 2 * width, *column = at + width / 2;
  while (left < right && line[left] < SOLID) left++;
  while (right > left && line[right - 1] < SOLID) right--;
  while (top < bottom && column[top * width] < SOLID) top++;
  while (bottom > top && column[(bottom - 1) * width] < SOLID) bottom--;
  CGContextRelease(drawn);
  return left < right && top < bottom ? CGRectMake(left, top, right - left, bottom - top) : all;
}

static int shrink(NSString *from, NSString *to, int most) {
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:from], NULL);
  CGImageRef picture = source ? CGImageSourceCreateImageAtIndex(source, 0, NULL) : NULL;
  if (!picture || most < 1) return 1;
  CGImageRef window = CGImageCreateWithImageInRect(picture, solid_part(picture));
  double width = CGImageGetWidth(window), height = CGImageGetHeight(window), by = MIN(1, most / MAX(width, height));
  CGRect small = CGRectMake(0, 0, MAX(1, round(width * by)), MAX(1, round(height * by)));
  CGColorSpaceRef colors = CGImageGetColorSpace(window);
  if (!colors || CGColorSpaceGetModel(colors) != kCGColorSpaceModelRGB) colors = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef drawn = CGBitmapContextCreate(NULL, small.size.width, small.size.height, 8, 0, colors, (CGBitmapInfo)kCGImageAlphaNoneSkipLast);
  if (!drawn) return 1;
  /* The corners of a window are clear, and a JPEG has them black otherwise. */
  CGContextSetRGBFillColor(drawn, 1, 1, 1, 1);
  CGContextFillRect(drawn, small);
  CGContextSetInterpolationQuality(drawn, kCGInterpolationHigh);
  CGContextDrawImage(drawn, small, window);
  CGImageRef made = CGBitmapContextCreateImage(drawn);
  CGImageDestinationRef file = CGImageDestinationCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:to], CFSTR("public.jpeg"), 1, NULL);
  if (!made || !file) return 1;
  CGImageDestinationAddImage(file, made, (__bridge CFDictionaryRef)@{(id)kCGImageDestinationLossyCompressionQuality : @0.7});
  return CGImageDestinationFinalize(file) ? 0 : 1;
}

/* Not its windows: whoever lists these is asked about by macOS, as if it recorded the screen. */
static void tell_front(void) {
  NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
  if (app) print(@{@"pid" : @(app.processIdentifier), @"app" : app.localizedName ?: @""});
}

enum { LEFT = 1, RIGHT = 2 };
/* Which of the two are down. A keyboard says it with each change, a hand from afar only that one of them is. */
static int commands(NSEvent *event, int before) {
  if (!(event.modifierFlags & NSEventModifierFlagCommand)) return 0;
  int told = (event.modifierFlags & 0x08 ? LEFT : 0) | (event.modifierFlags & 0x10 ? RIGHT : 0);
  if (told) return told;
  return event.keyCode == 55 ? before ^ LEFT : event.keyCode == 54 ? before ^ RIGHT : before;
}

static int watch(void) {
  [NSApplication sharedApplication];
  [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
  __block int down = 0;
  [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged handler:^(NSEvent *event) {
    int before = down;
    down = commands(event, before);
    NSEventModifierFlags others = NSEventModifierFlagShift | NSEventModifierFlagControl | NSEventModifierFlagOption;
    if (down == (LEFT | RIGHT) && before != down && !(event.modifierFlags & others)) tell_front();
  }];
  dispatch_source_t input = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, 0, 0, dispatch_get_main_queue());
  dispatch_source_set_event_handler(input, ^{
    char none[64];
    if (read(0, none, sizeof none) <= 0) exit(0);
  });
  dispatch_resume(input);
  [NSApp run];
  return 0;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc == 2 && strcmp(argv[1], "list") == 0) return list();
    if (argc == 4 && strcmp(argv[1], "icon") == 0) return icon(@(argv[2]), atoi(argv[3]));
    if (argc == 5 && strcmp(argv[1], "shrink") == 0) return shrink(@(argv[2]), @(argv[3]), atoi(argv[4]));
    if (argc == 2 && strcmp(argv[1], "watch") == 0) return watch();
  }
  return 2;
}
`;

export async function buildMacApps(program: string, identity = "-"): Promise<void> {
  const source = `${program}.m`;
  mkdirSync(dirname(program), { recursive: true });
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Werror -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework AppKit -framework ImageIO -o ${program} ${source}`;
  rmSync(source);
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${program}`.quiet();
}

if (import.meta.main) await buildMacApps(process.argv[2]!);
