import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const source = fs.readFileSync(new URL("../../view/base/web/capture.js", import.meta.url), "utf8");

function fixture(options = {}) {
  const dom = new JSDOM('<input id="inline"><dialog open><div><input id="modal"></div></dialog><dialog open id="other"><input></dialog>', { runScripts: "dangerously" });
  const { window } = dom;
  window.eval(source);
  const dialog = window.document.querySelector("dialog");
  const modal = window.document.getElementById("modal");
  const inline = window.document.getElementById("inline");
  let top = 160;
  let dialogHeight = 665;
  dialog.getBoundingClientRect = () => ({ top: 100, left: 80 });
  modal.getBoundingClientRect = () => ({ top, bottom: top + 24, left: 120 });
  inline.getBoundingClientRect = () => ({ top: 40, bottom: 64, left: 20 });
  Object.defineProperties(dialog, {
    clientTop: { value: 3 }, clientLeft: { value: 3 },
    clientHeight: { get: () => dialogHeight },
  });
  for (const input of [modal, inline]) {
    Object.defineProperties(input, { offsetHeight: { value: 24 }, offsetWidth: { value: 240 } });
  }
  const fields = options.force ? window.Array.of(modal) : window.Array.of(modal, inline);
  const autocomplete = new window.pca.AutoComplete(fields, options);
  autocomplete.element.style.border = "0px solid";
  Object.defineProperty(autocomplete.element, "offsetHeight", { value: 80 });
  Object.defineProperty(autocomplete.list.element, "offsetHeight", { value: 80 });
  autocomplete.list.element.style.height = "80px";
  autocomplete.add([{ Text: "First address" }, { Text: "Second address" }], "{Text}", () => {});
  return {
    dom, window, dialog, modal, inline, autocomplete,
    setTop(value) { top = value; },
    setDialogHeight(value) { dialogHeight = value; },
  };
}

test("dialog suggestions use local coordinates, preserve offsets and follow scrolling", () => {
  const f = fixture({ top: 5, left: 7 });
  try {
    f.dialog.scrollTop = 20;
    f.dialog.scrollLeft = 10;
    f.autocomplete.focus(f.modal);
    assert.ok(f.dialog.contains(f.autocomplete.element), "suggestions must be in the dialog top layer");
    assert.equal(f.autocomplete.element.style.top, "107px");
    assert.equal(f.autocomplete.element.style.left, "54px");
    assert.equal(f.autocomplete.element.style.minWidth, "240px");
    f.dialog.scrollTop = 40;
    f.setTop(140);
    f.dialog.dispatchEvent(new f.window.Event("scroll"));
    assert.equal(f.autocomplete.element.style.top, "107px");
    f.setTop(130);
    f.modal.parentNode.dispatchEvent(new f.window.Event("scroll"));
    assert.equal(f.autocomplete.element.style.top, "97px");
    let moves = 0;
    f.autocomplete.listen("move", () => moves++);
    f.autocomplete.list.element.dispatchEvent(new f.window.Event("scroll"));
    assert.equal(moves, 0, "scrolling suggestions must not reset their height or scroll position");
  } finally { f.dom.window.close(); }
});

test("dialog suggestions keep upward opening and onlyDown", () => {
  for (const onlyDown of [false, true]) {
    const f = fixture({ onlyDown });
    try {
      f.setTop(740);
      f.autocomplete.focus(f.modal);
      assert.equal(f.autocomplete.upwards, !onlyDown);
      assert.equal(f.autocomplete.element.style.top, onlyDown ? "662px" : "557px");
    } finally { f.dom.window.close(); }
  }
});

test("one autocomplete moves between dialogs and inline fields without leaving hosts", () => {
  const f = fixture();
  try {
    f.autocomplete.focus(f.modal);
    const host = f.autocomplete.element.parentNode;
    const added = f.window.document.createElement("input");
    f.window.document.body.appendChild(added);
    f.autocomplete.attach(added);
    assert.equal(f.autocomplete.element.parentNode, host);
    assert.ok(f.dialog.contains(f.autocomplete.element));
    const other = f.window.document.getElementById("other");
    f.autocomplete.focus(other.querySelector("input"));
    assert.ok(other.contains(f.autocomplete.element));
    assert.equal(host.isConnected, false);
    const secondHost = f.autocomplete.element.parentNode;
    f.autocomplete.focus(f.inline);
    assert.equal(f.autocomplete.element.parentNode, f.window.pca.container);
    assert.equal(secondHost.isConnected, false);
    assert.equal(f.autocomplete.element.style.top, "65px");
    assert.equal(f.autocomplete.element.style.left, "20px");
    let moves = 0;
    f.autocomplete.listen("move", () => moves++);
    f.dialog.dispatchEvent(new f.window.Event("scroll"));
    other.dispatchEvent(new f.window.Event("scroll"));
    assert.equal(moves, 0, "old dialogs must release their scroll listeners");
    f.autocomplete.focus(f.modal);
    const finalHost = f.autocomplete.element.parentNode;
    f.autocomplete.destroy();
    assert.equal(f.autocomplete.element.isConnected, false);
    assert.equal(finalHost.isConnected, false);
  } finally { f.dom.window.close(); }
});

test("destroy releases the owning dialog after its contents were replaced", () => {
  const f = fixture();
  try {
    f.autocomplete.focus(f.modal);
    f.dialog.replaceChildren();
    assert.doesNotThrow(() => f.autocomplete.destroy());
    assert.equal(f.autocomplete.element.isConnected, false);
    let moves = 0;
    f.autocomplete.listen("move", () => moves++);
    f.dialog.dispatchEvent(new f.window.Event("scroll"));
    assert.equal(moves, 0, "cleanup must release the detached host's dialog listener");
  } finally { f.dom.window.close(); }
});

test("replacing dialog contents allows a new field to bind and return inline", () => {
  const f = fixture();
  try {
    f.autocomplete.focus(f.modal);
    const oldHost = f.autocomplete.element.parentNode;
    const replacement = f.window.document.createElement("input");
    f.dialog.replaceChildren(replacement);
    f.autocomplete.attach(replacement);
    assert.doesNotThrow(() => f.autocomplete.focus(replacement));
    assert.ok(f.dialog.contains(f.autocomplete.element));
    assert.notEqual(f.autocomplete.element.parentNode, oldHost);
    f.autocomplete.focus(f.inline);
    assert.equal(f.autocomplete.element.parentNode, f.window.pca.container);
  } finally { f.dom.window.close(); }
});

test("dialog edge chooses upward opening before the viewport edge", () => {
  const f = fixture();
  try {
    f.setDialogHeight(300);
    f.setTop(350);
    f.autocomplete.focus(f.modal);
    assert.equal(f.autocomplete.upwards, true);
    assert.equal(f.autocomplete.element.style.top, "167px");
  } finally { f.dom.window.close(); }
});

test("onlyDown caps list height at the dialog edge and restores inline styles", () => {
  const f = fixture({ onlyDown: true });
  try {
    f.autocomplete.list.element.style.maxHeight = "120px";
    f.autocomplete.list.element.style.overflowY = "scroll";
    f.setDialogHeight(300);
    f.setTop(350);
    f.autocomplete.focus(f.modal);
    assert.equal(f.autocomplete.upwards, false);
    assert.equal(f.autocomplete.list.element.style.maxHeight, "28px");
    f.setTop(200);
    f.autocomplete.position(f.modal);
    assert.equal(f.autocomplete.list.element.style.maxHeight, "120px");
    f.autocomplete.focus(f.inline);
    assert.equal(f.autocomplete.list.element.style.maxHeight, "120px");
    assert.equal(f.autocomplete.list.element.style.overflowY, "scroll");
  } finally { f.dom.window.close(); }
});

test("force mode keeps its existing field anchor inside the dialog", () => {
  const f = fixture({ force: true });
  try {
    const anchor = f.autocomplete.element.parentNode;
    f.autocomplete.focus(f.modal);
    assert.equal(f.autocomplete.element.parentNode, anchor);
    assert.ok(f.dialog.contains(f.autocomplete.anchors[0]));
    assert.ok(f.autocomplete.anchors[0].contains(f.modal));
  } finally { f.dom.window.close(); }
});
