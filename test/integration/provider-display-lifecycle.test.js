const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Background tips provider display lifetime", () => {
  let tick;
  beforeEach((t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    tick = (ms) => t.mock.timers.tick(ms);
  });

  let view, provider;

  beforeEach(async () => {
    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
    view = (await lumine.packages.activatePackage("background-tips")).mainModule.backgroundTipsView;
    provider = lumine.packages.serviceHub.provide("background-tips.provider", "1.0.0", {
      packageName: "pending-display-provider",
      tips: ["A withdrawn provider must not appear."],
    });
    tick(view.startDelay + view.fadeDuration);
  });

  afterEach(() => provider.dispose());

  it("retires a provider's pending fade before its HTML reaches the live pane", () => {
    const tip = view.tips.find((item) => item.packageName === "pending-display-provider");
    view.index = view.tips.indexOf(tip) - 1;
    view.showNextTip();

    provider.dispose();
    tick(view.fadeDuration);

    assert.equal(view.element.isConnected, true);
    assert.ok(!view.message.textContent.includes("A withdrawn provider"));
    assert.ok(view.message.textContent);
  });

  it("replaces an already visible withdrawn contribution without waiting for rotation", () => {
    const tip = view.tips.find((item) => item.packageName === "pending-display-provider");
    view.index = view.tips.indexOf(tip) - 1;
    view.showNextTip();
    tick(view.fadeDuration);
    assert.ok(view.message.textContent.includes("A withdrawn provider"));

    provider.dispose();
    tick(view.fadeDuration);

    assert.ok(!view.message.textContent.includes("A withdrawn provider"));
    assert.ok(view.message.textContent);
  });

  it("does not revive a retired pane view through a retained provider callback", async () => {
    const oldMain = lumine.packages.getActivePackage("background-tips").mainModule;
    await lumine.packages.deactivatePackage("background-tips");
    const lease = oldMain.consumeBackgroundTips({
      packageName: "late-provider",
      tips: ["A retired view must stay retired."],
    });
    tick(view.displayDuration + view.fadeDuration);

    assert.equal(view.element.isConnected, false);
    assert.equal(view.interval, null);
    lease.dispose();
    const current = await lumine.packages.activatePackage("background-tips");
    tick(current.mainModule.backgroundTipsView.startDelay);
    assert.equal(current.mainModule.backgroundTipsView.element.isConnected, true);
  });
});
