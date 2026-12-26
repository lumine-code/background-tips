const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Background tip navigation", () => {
  let tick;

  let view,
    providers = [],
    workspaceElement;

  const contribute = (packageName, tips) => {
    const provider = view.addTips({ packageName, tips });
    providers.push(provider);
    return provider;
  };

  const show = (source) => {
    const tip = view.tips.find((candidate) => candidate.source === source);
    view.index = view.tips.indexOf(tip) - 1;
    view.showNextTip();
    tick(view.fadeDuration);
  };

  const pressArrow = (key, target = view.element.parentNode) => {
    const event = new KeyboardEvent("keydown", {
      key,
      code: key,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, "target", { value: target });
    lumine.keymaps.handleKeyboardEvent(event);
  };

  async function activate() {
    workspaceElement = lumine.views.getView(lumine.workspace);
    globalThis.attachToDOM(workspaceElement);
    view = (await lumine.packages.activatePackage("background-tips")).mainModule.backgroundTipsView;
    providers = [];
    lumine.config.set("background-tips.ignoredPackages", ["background-tips"]);
    contribute("navigation-tips", ["First tip.", "Second tip.", "Third tip."]);
  }

  afterEach(() => {
    for (const provider of providers) provider.dispose();
    lumine.config.unset("background-tips.ignoredPackages");
  });

  it("leaves arrows outside the empty pane to their focused surfaces", async (t) => {
    await activate();
    await conditionPromise(() => view.element.parentNode, "view attached after startup");
    const navigate = t.mock.method(view, "navigateTips");
    const tree = document.createElement("div");
    tree.classList.add("tree-view");
    const terminal = document.createElement("terminal-view");
    const mini = lumine.workspace.buildTextEditor({ mini: true });
    const miniElement = lumine.views.getView(mini);
    const surfaces = [tree, terminal, miniElement];
    try {
      for (const surface of surfaces) {
        workspaceElement.appendChild(surface);
        assert.equal(lumine.commands.canDispatch(surface, "background-tips:next-tip"), false);
        pressArrow("ArrowRight", surface);
        pressArrow("ArrowLeft", surface);
      }
      const editor = await lumine.workspace.open();
      const editorElement = lumine.views.getView(editor);
      assert.equal(view.element.parentNode, null);
      assert.equal(
        lumine.commands.canDispatch(editorElement, "background-tips:previous-tip"),
        false,
      );
      pressArrow("ArrowRight", editorElement);
      pressArrow("ArrowLeft", editorElement);
      assert.equal(navigate.mock.callCount(), 0);
    } finally {
      for (const surface of surfaces) surface.remove();
      mini.destroy();
    }
  });

  describe("timed rotation", () => {
    beforeEach(async (t) => {
      t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
      tick = (ms) => t.mock.timers.tick(ms);
      await activate();
      tick(view.startDelay + view.fadeDuration);
    });
    it("moves in both directions and wraps at either end through the pane keymap", (t) => {
      show("First tip.");
      const navigate = t.mock.method(view, "navigateTips");
      const pane = view.element.parentNode;
      assert.equal(lumine.commands.canDispatch(pane, "background-tips:next-tip"), true);
      assert.equal(lumine.commands.canDispatch(pane, "background-tips:previous-tip"), true);

      for (const [key, expected] of [
        ["ArrowLeft", "Third tip."],
        ["ArrowRight", "First tip."],
        ["ArrowRight", "Second tip."],
        ["ArrowLeft", "First tip."],
      ]) {
        pressArrow(key);
        tick(view.fadeDuration);
        assert.equal(view.message.textContent, expected);
      }
      assert.deepEqual(
        navigate.mock.calls.map((call) => call.arguments),
        [[-1], [1], [1], [-1]],
      );
    });

    it("skips ignored, empty and unbound tips in either direction", () => {
      contribute("ignored-navigation-tips", ["Do not show this tip."]);
      contribute("unavailable-navigation-tips", [
        "{% if platform == 'not-a-platform' %}Never visible.{% endif %}",
        "{{ 'navigation-tips:unbound' | keystroke }}",
      ]);
      lumine.config.set("background-tips.ignoredPackages", [
        "background-tips",
        "ignored-navigation-tips",
      ]);
      show("Third tip.");

      pressArrow("ArrowRight");
      tick(view.fadeDuration);
      assert.equal(view.message.textContent, "First tip.");

      pressArrow("ArrowLeft");
      tick(view.fadeDuration);
      assert.equal(view.message.textContent, "Third tip.");
    });

    it("gives a manually selected tip a full rotation period and retires the old timer", (t) => {
      const rotate = t.mock.method(view, "showNextTip");
      tick(view.displayDuration - view.fadeDuration - 1);

      pressArrow("ArrowRight");
      tick(1);
      assert.equal(rotate.mock.callCount(), 0);
      tick(view.displayDuration - 2);
      assert.equal(rotate.mock.callCount(), 0);
      tick(1);
      assert.equal(rotate.mock.callCount(), 1);
      tick(view.displayDuration);
      assert.equal(rotate.mock.callCount(), 2);
    });

    it("cancels an earlier pending fade when the direction changes quickly", () => {
      show("First tip.");
      pressArrow("ArrowRight");
      assert.equal(view.currentTip.source, "Second tip.");
      tick(view.fadeDuration / 2);

      pressArrow("ArrowLeft");
      assert.equal(view.currentTip.source, "First tip.");
      tick(view.fadeDuration / 2);
      assert.equal(view.message.textContent, "First tip.");
      tick(view.fadeDuration / 2);
      assert.equal(view.message.textContent, "First tip.");
    });

    it("keeps navigation relative to the current tip when an earlier provider disappears", () => {
      const earlier = contribute("earlier-navigation-tips", ["Withdrawn tip."]);
      contribute("later-navigation-tips", ["Later first.", "Later second.", "Later third."]);
      show("Later second.");

      earlier.dispose();
      assert.equal(view.tips[view.index], view.currentTip);
      pressArrow("ArrowLeft");
      tick(view.fadeDuration);
      assert.equal(view.message.textContent, "Later first.");
      pressArrow("ArrowRight");
      tick(view.fadeDuration);
      assert.equal(view.message.textContent, "Later second.");
    });

    it("shows the next surviving tip when the current provider disappears", () => {
      const withdrawn = contribute("withdrawn-navigation-tips", [
        "Withdrawn first.",
        "Withdrawn second.",
      ]);
      contribute("successor-navigation-tips", ["The next available tip."]);
      show("Withdrawn second.");

      withdrawn.dispose();
      assert.equal(view.currentTip.source, "The next available tip.");
      tick(view.fadeDuration);
      assert.equal(view.message.textContent, "The next available tip.");
    });

    it("keeps rotation stopped when every tip is ignored and restarts when tips are restored", (t) => {
      lumine.config.set("background-tips.ignoredPackages", ["background-tips", "navigation-tips"]);
      view.updateVisibility();
      assert.equal(view.element.parentNode, null);
      assert.equal(view.interval, null);
      const rotate = t.mock.method(view, "showNextTip");
      tick(view.displayDuration + view.fadeDuration);
      assert.equal(rotate.mock.callCount(), 0);

      view.index = view.tips.findIndex((tip) => tip.packageName === "background-tips");
      lumine.config.set("background-tips.ignoredPackages", ["background-tips"]);
      assert.ok(view.element.parentNode);
      assert.notEqual(view.interval, null);
      tick(view.fadeDuration);
      assert.ok(["First tip.", "Second tip.", "Third tip."].includes(view.message.textContent));
    });

    it("disposes navigation commands and timers before a new package generation activates", async (t) => {
      const oldView = view;
      const pane = view.element.parentNode;
      const oldNavigate = t.mock.method(oldView, "navigateTips");
      const oldRotate = t.mock.method(oldView, "showNextTip");
      pressArrow("ArrowRight");
      oldNavigate.mock.resetCalls();
      await lumine.packages.deactivatePackage("background-tips");

      const marker = document.createElement("background-tips");
      pane.appendChild(marker);
      try {
        assert.equal(lumine.commands.canDispatch(pane, "background-tips:next-tip"), false);
        assert.equal(lumine.commands.canDispatch(pane, "background-tips:previous-tip"), false);
        pressArrow("ArrowRight", pane);
        tick(oldView.displayDuration + oldView.fadeDuration);
        assert.equal(oldNavigate.mock.callCount(), 0);
        assert.equal(oldRotate.mock.callCount(), 0);
        assert.equal(oldView.element.parentNode, null);
        assert.equal(oldView.interval, null);
      } finally {
        marker.remove();
      }

      lumine.config.set("background-tips.ignoredPackages", []);
      view = (await lumine.packages.activatePackage("background-tips")).mainModule
        .backgroundTipsView;
      assert.notEqual(view, oldView);
      tick(view.startDelay + view.fadeDuration);
      const navigate = t.mock.method(view, "navigateTips");
      pressArrow("ArrowLeft");
      assert.deepEqual(
        navigate.mock.calls.map((call) => call.arguments),
        [[-1]],
      );
      assert.equal(oldNavigate.mock.callCount(), 0);
    });
  });
});
