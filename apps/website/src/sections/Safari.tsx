import type { ReactNode } from "react";

import { Page } from "../parts/InstallScreens";
import { StatusBar } from "../parts/Phone";
import { Icon, type IconName, Sticker } from "../parts/Sticker";

const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map((row) => [...row].map((key) => <i key={key}>{key}</i>));

const Row = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <span>
    <Icon name={icon} />
    {children}
  </span>
);
const Round = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <span>
    <i>
      <Icon name={icon} />
    </i>
    {children}
  </span>
);

/**
 * The way from the page in Safari to the Home Screen. `data-step` says how far it is; scene/install.ts moves it.
 * `still`: a picture of that one step, in the guide.
 */
export function Safari({ still }: { still?: number }) {
  const isStill = still !== undefined;
  return (
    <div
      className="saf"
      data-step={still ?? 0}
      role="group"
      aria-label="Adding Veynode to the Home Screen in Safari"
      aria-hidden={isStill}
      inert={isStill}
    >
      <div className="inner">
        <StatusBar />
        {isStill ? <Page /> : <img className="page" alt="" />}
        <div className="tools">
          <span className="g">
            <Icon name="back" />
          </span>
          <button className="pill g" data-to="1" aria-label="The page's menu">
            <Icon name="menu" />
            <span>veynode.com</span>
            <Icon name="reload" />
          </button>
          <span className="g">
            <Icon name="tabs" />
          </span>
        </div>
        <div className="menu g">
          <div>
            <Row icon="reader">Show Reader</Row>
            <hr />
            <Row icon="lang">Translate</Row>
            <hr />
            <button tabIndex={-1} data-to="2">
              <Icon name="share" />
              Share
            </button>
            <Row icon="mark">Add to Bookmarks</Row>
            <Row icon="book">Add Bookmark to…</Row>
            <hr />
            <Row icon="find">Find on Page</Row>
            <Row icon="zoom">Page Zoom</Row>
            <Row icon="hide">Hide Distracting Items</Row>
            <hr />
            <Row icon="out">Tab Actions</Row>
          </div>
        </div>
        <div className="sheet g">
          <button className="shut g" tabIndex={-1} data-to="0" aria-label="Close">
            <Icon name="x" />
          </button>
          <div className="who">
            <img src="/icon-192.png" alt="" />
            <div>
              <b>Veynode</b>
              <small>veynode.com</small>
            </div>
          </div>
          <div className="four">
            <span>
              <Sticker name="cards" />
              Cards
            </span>
            <span>
              <Sticker name="folder" />
              Files
            </span>
            <span>
              <Sticker name="globe" />
              Browser
            </span>
            <span>
              <i className="sq">
                <Icon name="dots" />
              </i>
              More
            </span>
          </div>
          <div className="four">
            <Round icon="copy">Copy</Round>
            <Round icon="mark">
              Add to
              <br />
              Bookmarks
            </Round>
            <Round icon="glasses">
              Add to
              <br />
              Reading List
            </Round>
            <button className="less" tabIndex={-1} data-to="3">
              <i>
                <Icon name="down" />
              </i>
              <span className="a">View More</span>
              <span className="b">View Less</span>
            </button>
          </div>
          <div className="list">
            <Row icon="book">Add Bookmark to…</Row>
            <Row icon="star">Add to Favorites</Row>
            <Row icon="find">Find on Page</Row>
            <button tabIndex={-1} data-to="4">
              <Icon name="plus" />
              Add to Home Screen
            </button>
          </div>
          <div className="list">
            <Row icon="pen">Markup</Row>
            <Row icon="print">Print</Row>
            <Row icon="compass">Open in Safari</Row>
          </div>
        </div>
        <i className="veil" />
        <div className="form">
          <header>
            <button className="g" tabIndex={-1} data-to="3" aria-label="Back">
              <Icon name="x" />
            </button>
            <span>Add to Home Screen</span>
            <button className="add" tabIndex={-1} data-to="5">
              Add
            </button>
          </header>
          <div className="name">
            <img src="/icon-192.png" alt="" />
            <div>
              <b>Veynode</b>
              <small>https://veynode.com/next/</small>
            </div>
          </div>
          <div className="as">
            Open as Web App
            <i />
          </div>
          <p>An icon will be added to your Home Screen so you can quickly access this website.</p>
          <div className="keys" aria-hidden="true">
            <div>{KEYS[0]}</div>
            <div>{KEYS[1]}</div>
            <div>
              <i className="w">
                <Icon name="shift" />
              </i>
              {KEYS[2]}
              <i className="w">
                <Icon name="del" />
              </i>
            </div>
            <div>
              <i className="w">123</i>
              <i className="w">
                <Icon name="smile" />
              </i>
              <i className="sp" />
              <i className="ok">
                <Icon name="ok" />
              </i>
            </div>
          </div>
        </div>
      </div>
      {!isStill && (
        <>
          <i className="art pic">
            <Sticker name="globe" />
          </i>
          <button className="homebar" tabIndex={-1} aria-label="Go to the Home Screen" />
        </>
      )}
    </div>
  );
}
