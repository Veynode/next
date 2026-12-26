import type { CSSProperties, ReactNode } from "react";

import { APP } from "../links";
import { ChromeAsks, ChromeBar, Dock, Droid, IosSettings, SafariAdd, SafariFile } from "../parts/InstallScreens";
import { Phone } from "../parts/Phone";
import { Safari } from "./Safari";

const APPLE_MAC = "https://support.apple.com/en-us/104996";
const CHROME = "https://support.google.com/chrome/answer/9658361";
const PROMOTION_IPHONE = "https://support.apple.com/guide/iphone/aside/iphfb8ca5aff/27/ios/27";
const PROMOTION_IPAD = "https://support.apple.com/guide/ipad/aside/ipad1ef24f28/ipados";
const LOW_POWER =
  "https://support.apple.com/guide/iphone/save-battery-life-with-power-modes-on-iphone-iphcab9aecd1/ios";
const LIMIT = "https://support.apple.com/guide/iphone/customize-onscreen-motion-iph0b691d3ed/ios";
const HOME_SCREEN_120 = "https://bugs.webkit.org/show_bug.cgi?id=272226";
const WEBKIT = "https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/";

const Still = ({ step }: { step: number }) => (
  <Phone>
    <Safari still={step} />
  </Phone>
);

const Step = ({ shows, children }: { shows: ReactNode; children: ReactNode }) => (
  <li>
    {shows}
    <p>
      <span>{children}</span>
    </p>
  </li>
);

/** `columns`: as many as there are steps, or more for those that would get too large. `isFlat`: pictures of a computer. */
const Steps = ({ columns, isFlat, children }: { columns: number; isFlat?: boolean; children: ReactNode }) => (
  <ol
    className={`guide ${columns < 5 ? "few" : ""} ${isFlat ? "flat" : ""}`}
    style={{ "--steps": columns } as CSSProperties}
  >
    {children}
  </ol>
);

/** The names of menus are from the docs of Apple and Google: read them again before they change. */
export function InstallGuide() {
  return (
    <section className="wrap" id="add">
      <div id="topic">
        <h2>Install it, step by step</h2>
        <p className="lead">
          Veynode is a web app, so the browser installs it. This is for the devices you look at. The computers your
          agents run on need <a href="/install">the program</a>.
        </p>

        <h3>iPhone and iPad</h3>
        <p>
          Open <a href={APP}>veynode.com/next</a> in Safari. You need not sign in yet.
        </p>
        <Steps columns={5}>
          <Step shows={<Still step={0} />}>
            Open the menu beside the address. If you see a Share button instead, press that.
          </Step>
          <Step shows={<Still step={1} />}>Press Share.</Step>
          <Step shows={<Still step={2} />}>Press View More.</Step>
          <Step shows={<Still step={3} />}>Choose Add to Home Screen.</Step>
          <Step shows={<Still step={4} />}>Leave Open as Web App on, and press Add.</Step>
        </Steps>
        <p>
          Then open Veynode from the Home Screen, and sign in there. If your screen has ProMotion, you can also have it
          at <a href="#120fps">120 frames a second</a>.
        </p>

        <h3>Android</h3>
        <p>
          Open <a href={APP}>veynode.com/next</a> in Chrome and sign in.
        </p>
        <Steps columns={4}>
          <Step shows={<Droid shows="card" />}>Press Add on the card over the list, and then Install.</Step>
          <Step shows={<Droid shows="question" />}>Chrome asks once more. Press Install.</Step>
          <Step shows={<Droid shows="menu" />}>
            No card? Open Chrome's menu and choose <a href={CHROME}>Install and create shortcut</a>.
          </Step>
        </Steps>

        <h3>Mac, with Safari</h3>
        <p>
          Open <a href={APP}>veynode.com/next</a>. It needs macOS Sonoma 14 or later.
        </p>
        <Steps columns={3} isFlat>
          <Step shows={<SafariFile />}>
            In the File menu, choose <a href={APPLE_MAC}>Add to Dock</a>.
          </Step>
          <Step shows={<SafariAdd />}>Press Add.</Step>
          <Step shows={<Dock />}>Open Veynode from the Dock, and sign in there.</Step>
        </Steps>

        <h3>Windows, Linux and Mac, with Chrome</h3>
        <p>
          Open <a href={APP}>veynode.com/next</a> and sign in.
        </p>
        <Steps columns={2} isFlat>
          <Step shows={<ChromeBar />}>
            Press the install icon at the end of the address bar. Or open the menu, then Cast, save, and share, then{" "}
            <a href={CHROME}>Install page as app</a>.
          </Step>
          <Step shows={<ChromeAsks />}>Press Install.</Step>
        </Steps>

        <h3>Let it call you</h3>
        <p>
          In Veynode, open Settings, Notifications, and switch on this device. It then tells you when an agent waits for
          you, also while the app is closed.
        </p>

        <h3 id="120fps">120 frames a second on iPhone and iPad</h3>
        <p>
          Safari draws web pages at about 60 frames a second, also on a screen that can do 120. You can lift that
          yourself, if your <a href={PROMOTION_IPHONE}>iPhone</a> or <a href={PROMOTION_IPAD}>iPad</a> has ProMotion.
        </p>
        <Steps columns={5}>
          <Step shows={<IosSettings page="Settings" />}>Open Settings and press Apps, near the end.</Step>
          <Step shows={<IosSettings page="Apps" />}>Press Safari.</Step>
          <Step shows={<IosSettings page="Safari" />}>Press Advanced, at the very end.</Step>
          <Step shows={<IosSettings page="Advanced" />}>Press Feature Flags, at the very end.</Step>
          <Step shows={<IosSettings page="WebKit Feature Flags" />}>
            Under P, switch off Prefer Page Rendering Updates near 60fps.
          </Step>
        </Steps>
        <p>
          Then swipe Veynode and Safari away in the app switcher, and open Veynode again. This changes every web page,
          and may use more battery. To undo it, switch it on again.
        </p>

        <h2>Questions</h2>
        <details open>
          <summary>Why do I have to sign in again?</summary>
          <p>
            Apple keeps an installed web app apart from Safari, on iPhone, iPad and Mac. So it does not know that you
            signed in there. With Chrome you stay signed in.
          </p>
        </details>
        <details>
          <summary>There is no switch for notifications on my iPhone</summary>
          <p>
            iOS has them only for web apps on the Home Screen, <a href={WEBKIT}>from iOS 16.4 on</a>. Open Veynode from
            its icon there, not in Safari.
          </p>
        </details>
        <details>
          <summary>It is still not at 120 frames a second</summary>
          <p>
            <a href={LOW_POWER}>Low Power Mode</a> holds the screen to 60, and so does{" "}
            <a href={LIMIT}>Limit Frame Rate</a> in Settings, Accessibility, Motion. From the Home Screen it needs iOS
            26 or later, as <a href={HOME_SCREEN_120}>a tester told WebKit</a>, and in Safari on a Mac web apps stay at
            60.
          </p>
        </details>
        <details>
          <summary>How do I update it?</summary>
          <p>You do not. It loads a new version by itself.</p>
        </details>
        <details>
          <summary>How do I remove it?</summary>
          <p>
            On a phone, hold the icon and remove it as any other app. On a Mac with Safari, drag it from the
            Applications folder in your home folder to the Trash. In Chrome, open the app, then its menu, then
            Uninstall. Your chats stay on your computers.
          </p>
        </details>
      </div>
    </section>
  );
}
