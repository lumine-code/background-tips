const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Background tip display duration", () => {
  let tick;
  beforeEach((t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    tick = (ms) => t.mock.timers.tick(ms);
  });

  let view;

  beforeEach(async () => {
    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
    lumine.packages.loadPackage("background-tips");
    lumine.config.set("background-tips.displayDuration", 3);
    view = (await lumine.packages.activatePackage("background-tips")).mainModule.backgroundTipsView;
    tick(view.startDelay);
    tick(view.fadeDuration);
  });

  afterEach(() => lumine.config.unset("background-tips.displayDuration"));

  it("uses the configured duration from its first visible rotation", (t) => {
    const rotate = t.mock.method(view, "showNextTip");
    assert.equal(view.displayDuration, 3000);
    tick(view.displayDuration - view.fadeDuration - 1);
    assert.equal(rotate.mock.callCount(), 0);
    tick(1);
    assert.equal(rotate.mock.callCount(), 1);
  });

  it("reschedules the current rotation without changing the visible tip or retaining the old timer", (t) => {
    const rotate = t.mock.method(view, "showNextTip");
    const visibleText = view.message.textContent;
    lumine.config.set("background-tips.displayDuration", 2);
    assert.equal(view.message.textContent, visibleText);
    tick(1999);
    assert.equal(rotate.mock.callCount(), 0);
    tick(1);
    assert.equal(rotate.mock.callCount(), 1);
    tick(2000);
    assert.equal(rotate.mock.callCount(), 2);
    tick(2000);
    assert.equal(rotate.mock.callCount(), 3);
  });

  it("retires the old timer and observes the setting only in the current package generation", async (t) => {
    const oldView = view;
    const oldRotate = t.mock.method(oldView, "showNextTip");
    await lumine.packages.deactivatePackage("background-tips");
    lumine.config.set("background-tips.displayDuration", 1);
    tick(6000);
    assert.equal(oldView.interval, null);
    assert.equal(oldRotate.mock.callCount(), 0);

    view = (await lumine.packages.activatePackage("background-tips")).mainModule.backgroundTipsView;
    assert.notEqual(view, oldView);
    assert.equal(view.displayDuration, 1000);
    tick(view.startDelay);
    tick(view.fadeDuration);
    const rotate = t.mock.method(view, "showNextTip");
    tick(1000);
    assert.equal(rotate.mock.callCount(), 1);
    assert.equal(oldRotate.mock.callCount(), 0);
  });
});
