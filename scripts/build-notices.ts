/**
 * Builds the program that shows Veynode's notifications on a Mac: `bun scripts/build-notices.ts <folder>`.
 *
 * macOS lets only an app show some, whose signature fits, and asks the person about each app. Electron's does not fit once
 * it has Veynode's name, the window may be closed, and Electron does not say that the person said no. This one is small,
 * needs no certificate and stays the same over updates: the node puts it once outside every version, as the programs of
 * build-holder.ts (`apps/node/src/main/holder.ts`), and starts it for each notification. Raise `REVISION` only for what
 * is worth that macOS may ask the person again.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { buildMacIcon } from "./build-mac-icon";

const REVISION = 1;

const SOURCE = String.raw`
/*
 * Veynode status: prints whether macOS lets it show notifications: allowed, denied or unasked.
 * Veynode ask: has macOS ask the person, waits for the answer, and prints the same. When it is ended before that, macOS
 * takes that for a no.
 * Veynode show: shows the one that it reads as JSON: id, title, body, and with command what a press on it runs. It takes
 * the place of the one before with that id. Prints the same.
 *
 * Without a word it was macOS that has started it, as one was pressed, long after it has ended.
 */
#import <AppKit/AppKit.h>
#import <UserNotifications/UserNotifications.h>

static UNUserNotificationCenter *center(void) { return UNUserNotificationCenter.currentNotificationCenter; }

static void end_with_status(void) {
  [center() getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
    UNAuthorizationStatus status = settings.authorizationStatus;
    puts(status == UNAuthorizationStatusNotDetermined ? "unasked" : status == UNAuthorizationStatusDenied ? "denied" : "allowed");
    exit(0);
  }];
}

static void show(NSDictionary *what) {
  UNMutableNotificationContent *content = [UNMutableNotificationContent new];
  content.title = what[@"title"];
  content.body = what[@"body"];
  content.sound = UNNotificationSound.defaultSound;
  content.userInfo = @{@"command" : what[@"command"]};
  UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:what[@"id"] content:content trigger:nil];
  [center() addNotificationRequest:request withCompletionHandler:^(NSError *error) {
    if (error) fprintf(stderr, "%s\n", error.localizedDescription.UTF8String);
    end_with_status();
  }];
}

@interface Delegate : NSObject <NSApplicationDelegate, UNUserNotificationCenterDelegate>
@end

@implementation Delegate
/* Before it has started: else macOS does not tell what was pressed. */
- (void)applicationWillFinishLaunching:(NSNotification *)notification {
  center().delegate = self;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
  NSArray *words = NSProcessInfo.processInfo.arguments;
  NSString *word = words.count > 1 ? words[1] : @"";
  if ([word isEqualToString:@"status"]) return end_with_status();
  if ([word isEqualToString:@"ask"]) {
    [center() requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound
                            completionHandler:^(BOOL granted, NSError *error) { end_with_status(); }];
    return;
  }
  if ([word isEqualToString:@"show"]) {
    NSData *input = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
    NSDictionary *what = [NSJSONSerialization JSONObjectWithData:input options:0 error:nil];
    if (![what isKindOfClass:NSDictionary.class]) exit(2);
    return show(what);
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ exit(0); });
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))done {
  done(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
    didReceiveNotificationResponse:(UNNotificationResponse *)response
             withCompletionHandler:(void (^)(void))done {
  NSArray<NSString *> *command = response.notification.request.content.userInfo[@"command"];
  if (command.count > 0 && [response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier]) {
    NSTask *task = [NSTask new];
    task.executableURL = [NSURL fileURLWithPath:command[0]];
    task.arguments = [command subarrayWithRange:NSMakeRange(1, command.count - 1)];
    task.standardInput = task.standardOutput = task.standardError = NSFileHandle.fileHandleWithNullDevice;
    [task launchAndReturnError:nil];
  }
  done();
  exit(0);
}
@end

int main(void) {
  @autoreleasepool {
    Delegate *delegate = [Delegate new];
    NSApplication.sharedApplication.delegate = delegate;
    [NSApp run];
  }
}
`;

const INFO = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.veynode.notices</string>
<key>CFBundleName</key><string>Veynode</string>
<key>CFBundleExecutable</key><string>Veynode</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${REVISION}</string>
<key>CFBundleVersion</key><string>${REVISION}</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`;

export async function buildNotices(to: string, identity = "-"): Promise<void> {
  rmSync(to, { recursive: true, force: true });
  const app = join(to, "Veynode.app");
  const contents = join(app, "Contents");
  const making = join(to, "making");
  for (const folder of [join(contents, "MacOS"), join(contents, "Resources"), making])
    mkdirSync(folder, { recursive: true });
  writeFileSync(join(contents, "Info.plist"), INFO);
  await buildMacIcon(join(contents, "Resources", "icon.icns"), making);
  const source = join(making, "notices.m");
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Werror -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework AppKit -framework UserNotifications -o ${join(contents, "MacOS", "Veynode")} ${source}`;
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${app}`.quiet();
  rmSync(making, { recursive: true });
  writeFileSync(join(to, "revision"), `${REVISION}\n`);
}

const [to] = process.argv.slice(2);
if (import.meta.main && to) await buildNotices(resolve(to));
