/**
 * Builds the small window that shows the person how to give a permission of macOS: it stands beside System Settings, says
 * what to do there, and goes when the permission is given. `build-holder.ts` puts it beside that
 * program. It holds no permission itself, so it can change with every version.
 */
import { rmSync, writeFileSync } from "node:fs";

const SOURCE = String.raw`
/* permission-guide <the program in its app> accessibility | screen_recording | full_disk */
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

static const CGFloat WIDTH = 300, GAP = 16, ICON = 80;
static const NSTimeInterval LOOK = 0.5, LIFE = 600;

/* The biggest window of System Settings, in the coordinates of AppKit. Empty when there is none. */
static NSRect settingsFrame(void) {
  NSRunningApplication *app =
      [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.systempreferences"].firstObject;
  if (!app) return NSZeroRect;
  NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
      kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
  NSRect best = NSZeroRect;
  for (NSDictionary *window in windows) {
    if ([window[(id)kCGWindowOwnerPID] intValue] != app.processIdentifier) continue;
    if ([window[(id)kCGWindowLayer] intValue] != 0) continue;
    CGRect frame;
    if (!CGRectMakeWithDictionaryRepresentation((CFDictionaryRef)window[(id)kCGWindowBounds], &frame)) continue;
    if (frame.size.width * frame.size.height > best.size.width * best.size.height) best = frame;
  }
  if (!NSIsEmptyRect(best)) best.origin.y = NSMaxY(NSScreen.screens.firstObject.frame) - NSMaxY(best);
  return best;
}

@interface Icon : NSImageView <NSDraggingSource>
@property(nonatomic, copy) NSString *path;
@property(nonatomic, copy) void (^onDrop)(void);
@property(nonatomic, strong) NSEvent *pressed;
@end

@implementation Icon
- (BOOL)mouseDownCanMoveWindow { return self.path == nil; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)resetCursorRects { if (self.path) [self addCursorRect:self.bounds cursor:NSCursor.openHandCursor]; }
- (void)mouseDown:(NSEvent *)event { self.pressed = event; }
- (void)mouseDragged:(NSEvent *)event {
  if (!self.pressed || !self.path) return;
  /* System Settings also reads the older kind, which Finder gives. */
  NSPasteboardItem *file = [NSPasteboardItem new];
  [file setString:[NSURL fileURLWithPath:self.path].absoluteString forType:NSPasteboardTypeFileURL];
  [file setPropertyList:@[ self.path ] forType:@"NSFilenamesPboardType"];
  NSDraggingItem *item = [[NSDraggingItem alloc] initWithPasteboardWriter:file];
  [item setDraggingFrame:self.bounds contents:self.image];
  [self beginDraggingSessionWithItems:@[ item ] event:self.pressed source:self];
  self.pressed = nil;
}
- (NSDragOperation)draggingSession:(NSDraggingSession *)session
    sourceOperationMaskForDraggingContext:(NSDraggingContext)context {
  return NSDragOperationCopy | NSDragOperationLink | NSDragOperationGeneric;
}
- (BOOL)ignoreModifierKeysForDraggingSession:(NSDraggingSession *)session { return YES; }
- (void)draggingSession:(NSDraggingSession *)session endedAtPoint:(NSPoint)point operation:(NSDragOperation)operation {
  if (operation != NSDragOperationNone) self.onDrop();
}
@end

@interface Guide : NSObject <NSWindowDelegate>
@property(nonatomic, copy) NSString *program, *app, *name, *permission;
@property(nonatomic, strong) NSPanel *panel;
@property(nonatomic, strong) NSStackView *stack;
@property(nonatomic, strong) Icon *icon;
@property(nonatomic, strong) NSTextField *title, *text;
@property(nonatomic, strong) NSButton *pathButton;
/* Shows the way the icon goes, over everything and out of the mouse's way. */
@property(nonatomic, strong) NSWindow *stage;
@property(nonatomic, strong) CALayer *ghost;
@property(nonatomic) NSRect settings;
@property(nonatomic) BOOL drags, looking, done, seen;
@property(nonatomic) int gone;
@end

@implementation Guide
- (NSTextField *)label:(NSFont *)font color:(NSColor *)color {
  NSTextField *label = [NSTextField wrappingLabelWithString:@""];
  label.font = font;
  label.textColor = color;
  label.alignment = NSTextAlignmentCenter;
  label.selectable = NO;
  label.preferredMaxLayoutWidth = WIDTH - 48;
  return label;
}

- (void)build {
  self.panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, WIDTH, 200)
                                          styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                                    NSWindowStyleMaskFullSizeContentView |
                                                    NSWindowStyleMaskNonactivatingPanel
                                            backing:NSBackingStoreBuffered
                                              defer:NO];
  self.panel.title = @"Allow Veynode";
  self.panel.titleVisibility = NSWindowTitleHidden;
  self.panel.titlebarAppearsTransparent = YES;
  self.panel.movableByWindowBackground = YES;
  self.panel.level = NSFloatingWindowLevel;
  self.panel.hidesOnDeactivate = NO;
  self.panel.delegate = self;
  self.panel.collectionBehavior =
      NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;

  self.icon = [Icon new];
  self.icon.image = [NSWorkspace.sharedWorkspace iconForFile:self.app];
  self.icon.image.size = NSMakeSize(ICON, ICON);
  self.icon.accessibilityLabel = self.name;
  [self.icon.widthAnchor constraintEqualToConstant:ICON].active = YES;
  [self.icon.heightAnchor constraintEqualToConstant:ICON].active = YES;
  __weak Guide *guide = self;
  self.icon.onDrop = ^{
    [guide dropped];
  };
  self.title = [self label:[NSFont systemFontOfSize:15 weight:NSFontWeightSemibold] color:NSColor.labelColor];
  self.text = [self label:[NSFont systemFontOfSize:12] color:NSColor.secondaryLabelColor];
  self.pathButton = [NSButton buttonWithTitle:@"Copy path" target:self action:@selector(copyPath)];

  self.stack = [NSStackView stackViewWithViews:@[ self.icon, self.title, self.text, self.pathButton ]];
  self.stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  self.stack.spacing = 8;
  [self.stack setCustomSpacing:14 afterView:self.text];
  self.stack.edgeInsets = NSEdgeInsetsMake(32, 24, 20, 24);
  self.stack.translatesAutoresizingMaskIntoConstraints = NO;
  NSView *content = self.panel.contentView;
  [content addSubview:self.stack];
  [NSLayoutConstraint activateConstraints:@[
    [self.stack.leadingAnchor constraintEqualToAnchor:content.leadingAnchor],
    [self.stack.trailingAnchor constraintEqualToAnchor:content.trailingAnchor],
    [self.stack.topAnchor constraintEqualToAnchor:content.topAnchor],
    [self.stack.widthAnchor constraintEqualToConstant:WIDTH],
  ]];

  self.stage = [[NSWindow alloc] initWithContentRect:NSZeroRect
                                           styleMask:NSWindowStyleMaskBorderless
                                             backing:NSBackingStoreBuffered
                                               defer:NO];
  self.stage.opaque = NO;
  self.stage.backgroundColor = NSColor.clearColor;
  self.stage.ignoresMouseEvents = YES;
  self.stage.level = NSStatusWindowLevel;
  self.stage.collectionBehavior = self.panel.collectionBehavior;
  self.stage.contentView.wantsLayer = YES;
  self.ghost = [CALayer layer];
  self.ghost.bounds = CGRectMake(0, 0, ICON * 0.7, ICON * 0.7);
  self.ghost.contents = self.icon.image;
  self.ghost.opacity = 0;
  [self.stage.contentView.layer addSublayer:self.ghost];
}

- (void)say:(NSString *)title text:(NSString *)text {
  self.title.stringValue = title;
  self.text.stringValue = text;
  NSRect frame = self.panel.frame;
  CGFloat height = self.stack.fittingSize.height;
  frame.origin.y += frame.size.height - height;
  frame.size = NSMakeSize(WIDTH, height);
  [self.panel setFrame:frame display:YES];
}

- (void)start {
  [self build];
  /* Screen Recording and Full Disk Access have it in the list once it was asked for. For Accessibility macOS 27 has a page of its own, whose
   * list takes nothing that is dragged there, but whose + offers what has asked. Before that one drags it. */
  if (![self.permission isEqualToString:@"accessibility"])
    [self say:[NSString stringWithFormat:@"Turn on %@ in the list", self.name]
         text:@"If it is not there, press + under the list, then ⌘⇧G, and paste its path."];
  else if (@available(macOS 27.0, *))
    [self say:@"Press + under the list"
         text:[NSString stringWithFormat:@"Choose %@ under Recently Requested. Then let it use all apps, or only those "
                                         @"agents should use.\n\nIs it not there? Take Choose App…, press ⌘⇧G and "
                                         @"paste its path.", self.name]];
  else {
    self.drags = YES;
    self.icon.path = self.app;
    [self say:[NSString stringWithFormat:@"Drag %@ into the list", self.name]
         text:@"If the list does not take it, press + there, then ⌘⇧G, and paste its path."];
  }
  [self.panel center];
  [self follow];
  [self.panel orderFrontRegardless];
  [NSTimer scheduledTimerWithTimeInterval:LOOK repeats:YES block:^(NSTimer *timer) {
    [self follow];
    [self look];
  }];
  [self performSelector:@selector(finish) withObject:nil afterDelay:LIFE];
}

/* Stays beside System Settings, and goes with it. */
- (void)follow {
  NSRect settings = settingsFrame();
  if (NSIsEmptyRect(settings)) {
    self.gone++;
    [self.stage orderOut:nil];
    self.settings = NSZeroRect;
    if (self.seen && self.gone * LOOK > 5) [self finish];
    return;
  }
  self.seen = YES;
  self.gone = 0;
  if (NSEqualRects(settings, self.settings)) return;
  self.settings = settings;
  NSScreen *screen = NSScreen.mainScreen;
  for (NSScreen *one in NSScreen.screens)
    if (NSPointInRect(NSMakePoint(NSMidX(settings), NSMidY(settings)), one.frame)) screen = one;
  NSRect area = screen.visibleFrame, frame = self.panel.frame;
  frame.origin.x = NSMaxX(settings) + GAP;
  if (NSMaxX(frame) > NSMaxX(area)) frame.origin.x = NSMinX(settings) - GAP - WIDTH;
  frame.origin.x = MAX(NSMinX(area), MIN(frame.origin.x, NSMaxX(area) - WIDTH));
  frame.origin.y = MAX(NSMinY(area), NSMaxY(settings) - frame.size.height);
  [self.panel setFrame:frame display:YES];
  [self show:screen.frame];
}

- (void)show:(NSRect)screen {
  [self.ghost removeAllAnimations];
  [self.stage orderOut:nil];
  if (!self.drags || self.done || NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion) return;
  [self.panel layoutIfNeeded];
  [self.stage setFrame:screen display:NO];
  NSRect icon = [self.panel convertRectToScreen:[self.icon convertRect:self.icon.bounds toView:nil]];
  NSPoint from = NSMakePoint(NSMidX(icon) - screen.origin.x, NSMidY(icon) - screen.origin.y);
  NSPoint to = NSMakePoint(NSMinX(self.settings) + self.settings.size.width * 0.65 - screen.origin.x,
                           NSMinY(self.settings) + self.settings.size.height * 0.5 - screen.origin.y);
  CAKeyframeAnimation *move = [CAKeyframeAnimation animationWithKeyPath:@"position"];
  move.values = @[ @(from), @(from), @(to), @(to) ];
  move.keyTimes = @[ @0, @0.15, @0.6, @1 ];
  CAMediaTimingFunction *ease = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
  move.timingFunctions = @[ ease, ease, ease ];
  CAKeyframeAnimation *fade = [CAKeyframeAnimation animationWithKeyPath:@"opacity"];
  fade.values = @[ @0, @0.8, @0.8, @0, @0 ];
  fade.keyTimes = @[ @0, @0.1, @0.6, @0.75, @1 ];
  CAAnimationGroup *way = [CAAnimationGroup animation];
  way.animations = @[ move, fade ];
  way.duration = 3;
  way.repeatCount = 5;
  [self.ghost addAnimation:way forKey:nil];
  [self.stage orderFrontRegardless];
}

- (void)dropped {
  [self.ghost removeAllAnimations];
  [self say:@"Now turn it on" text:@"macOS may ask for your password."];
}

- (void)look {
  if (self.looking || self.done) return;
  self.looking = YES;
  NSTask *check = [NSTask new];
  check.executableURL = [NSURL fileURLWithPath:self.program];
  check.arguments = @[ @"--check", self.permission ];
  check.terminationHandler = ^(NSTask *ended) {
    BOOL allowed = ended.terminationReason == NSTaskTerminationReasonExit && ended.terminationStatus == 0;
    dispatch_async(dispatch_get_main_queue(), ^{
      self.looking = NO;
      if (allowed) [self allowed];
    });
  };
  if (![check launchAndReturnError:nil]) self.looking = NO;
}

- (void)allowed {
  self.done = YES;
  [self.stage orderOut:nil];
  self.icon.path = nil;
  self.icon.image = [[NSImage imageWithSystemSymbolName:@"checkmark.circle.fill" accessibilityDescription:@"Allowed"]
      imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:52
                                                                                    weight:NSFontWeightRegular]];
  self.icon.contentTintColor = NSColor.systemGreenColor;
  self.pathButton.hidden = YES;
  [self say:@"Allowed" text:@"An update of Veynode keeps it."];
  [self performSelector:@selector(finish) withObject:nil afterDelay:2.5];
}

- (void)copyPath {
  [NSPasteboard.generalPasteboard clearContents];
  [NSPasteboard.generalPasteboard setString:self.app forType:NSPasteboardTypeString];
  self.pathButton.title = @"Copied";
}

- (void)finish { [NSApp terminate:nil]; }
- (void)windowWillClose:(NSNotification *)note { [self finish]; }
@end

int main(int argc, const char **argv) {
  if (argc != 3) return 2;
  @autoreleasepool {
    Guide *guide = [Guide new];
    guide.program = @(argv[1]);
    guide.permission = @(argv[2]);
    /* Name.app/Contents/MacOS/Name */
    guide.app = guide.program.stringByDeletingLastPathComponent.stringByDeletingLastPathComponent
                    .stringByDeletingLastPathComponent;
    guide.name = guide.app.lastPathComponent.stringByDeletingPathExtension;
    [NSApplication.sharedApplication setActivationPolicy:NSApplicationActivationPolicyAccessory];
    [guide start];
    [NSApp run];
  }
  return 0;
}
`;

export async function buildPermissionGuide(program: string, identity: string): Promise<void> {
  const source = `${program}.m`;
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Werror -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework AppKit -framework QuartzCore -o ${program} ${source}`;
  rmSync(source);
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${program}`.quiet();
}
