const { isDeepStrictEqual } = require("node:util");
const { describe, beforeEach, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { humanizeKeystroke } = require("@lumine-code/underscore-plus");

describe("BackgroundTips", () => {
  let tick;
  function useTipClock(t) {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    tick = (ms) => t.mock.timers.tick(ms);
  }

  let workspaceElement;

  const activatePackage = async () => {
    const { mainModule } = await lumine.packages.activatePackage("background-tips");
    return mainModule.backgroundTipsView;
  };

  beforeEach(() => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    globalThis.attachToDOM(workspaceElement);
  });

  describe("when the package is activated when there is only one pane", () => {
    beforeEach(() => {
      assert.equal(lumine.workspace.getCenter().getPanes().length, 1);
    });

    describe("when the pane is empty", () => {
      it("attaches the view after a delay", async () => {
        assert.equal(lumine.workspace.getActivePane().getItems().length, 0);

        const backgroundTipsView = await activatePackage();
        assert.ok(!backgroundTipsView.element.parentNode);
        await conditionPromise(() => backgroundTipsView.started, "startup delay completes");
        assert.ok(backgroundTipsView.element.parentNode);
      });

      it("waits for startup state restoration before choosing its pane", async () => {
        const backgroundTipsView = await activatePackage();
        const center = lumine.workspace.getCenter();
        const initialPane = center.getActivePane();

        center.deserialize(center.serialize(), lumine.deserializers);

        assert.notEqual(center.getActivePane(), initialPane);
        assert.ok(!backgroundTipsView.element.parentNode);

        await conditionPromise(() => backgroundTipsView.started, "startup delay completes");
        assert.equal(backgroundTipsView.element.parentNode, center.getActivePane().getElement());
        assert.equal(backgroundTipsView.element.isConnected, true);
      });

      it("moves an already attached view to a restored pane", async () => {
        const backgroundTipsView = await activatePackage();
        const center = lumine.workspace.getCenter();
        await conditionPromise(() => backgroundTipsView.started, "startup delay completes");
        const initialPane = center.getActivePane();
        assert.equal(backgroundTipsView.element.parentNode, initialPane.getElement());

        center.deserialize(center.serialize(), lumine.deserializers);

        assert.notEqual(center.getActivePane(), initialPane);
        assert.equal(backgroundTipsView.element.parentNode, center.getActivePane().getElement());
        assert.equal(backgroundTipsView.element.isConnected, true);
      });
    });

    describe("when the pane is not empty", () => {
      it("checks occupancy once without enumerating items or counting populated panes", async (t) => {
        const view = await activatePackage();
        await conditionPromise(() => view.started, "startup delay completes");
        view.stop();
        const center = view.workspaceCenter;
        const probe = t.mock.method(center, "hasPaneItems");
        const items = t.mock.method(center, "getPaneItems");
        const panes = t.mock.method(center, "getPanes");
        view.updateVisibility();
        assert.equal(probe.mock.callCount(), 1);
        assert.equal(items.mock.callCount(), 0);
        assert.equal(view.element.parentNode, center.getActivePane().getElement());

        await lumine.workspace.open();
        probe.mock.resetCalls();
        items.mock.resetCalls();
        panes.mock.resetCalls();
        view.updateVisibility();
        assert.equal(probe.mock.callCount(), 1);
        assert.equal(items.mock.callCount(), 0);
        assert.equal(panes.mock.callCount(), 0);
        assert.equal(view.element.parentNode, null);
      });

      it("does not attach the view", async () => {
        await lumine.workspace.open();

        const backgroundTipsView = await activatePackage();
        await conditionPromise(() => backgroundTipsView.started, "startup delay completes");
        assert.ok(!backgroundTipsView.element.parentNode);
      });
    });

    describe("when a second pane is created", () => {
      beforeEach(useTipClock);
      it("removes the view and stops rotating tips", async () => {
        const backgroundTipsView = await activatePackage();
        tick(backgroundTipsView.startDelay + 1);
        assert.ok(backgroundTipsView.element.parentNode);

        lumine.workspace.getActivePane().splitRight();
        assert.equal(backgroundTipsView.element.parentNode, null);
        assert.equal(backgroundTipsView.interval, null);
        tick(backgroundTipsView.displayDuration + backgroundTipsView.fadeDuration);
        assert.equal(backgroundTipsView.element.parentNode, null);
      });

      it("does not attach the view when the pane is split during the startup delay", async () => {
        const backgroundTipsView = await activatePackage();
        lumine.workspace.getActivePane().splitRight();

        tick(backgroundTipsView.startDelay + 1);
        assert.equal(backgroundTipsView.element.parentNode, null);
      });
    });
  });

  describe("when the package is activated when there are multiple panes", () => {
    beforeEach(() => {
      lumine.workspace.getActivePane().splitRight();
      assert.equal(lumine.workspace.getCenter().getPanes().length, 2);
    });

    it("does not attach the view even when all main panes are empty", async () => {
      const backgroundTipsView = await activatePackage();
      await conditionPromise(() => backgroundTipsView.started, "startup delay completes");
      assert.equal(backgroundTipsView.element.parentNode, null);

      for (const pane of lumine.workspace.getMainWindow().getEditorContainer().getPanes()) {
        pane.activate();
        assert.equal(backgroundTipsView.element.parentNode, null);
      }
    });

    describe("when all but the last pane is destroyed", () => {
      it("attaches the view", async () => {
        const backgroundTipsView = await activatePackage();
        await lumine.workspace.getActivePane().destroy();
        await conditionPromise(
          () => backgroundTipsView.element.parentNode,
          "view attached after pane removal",
        );
        assert.ok(backgroundTipsView.element.parentNode);

        lumine.workspace.getActivePane().splitRight();
        assert.equal(backgroundTipsView.element.parentNode, null);

        await lumine.workspace.getActivePane().destroy();
        assert.equal(
          backgroundTipsView.element.parentNode,
          lumine.workspace.getMainWindow().getEditorContainer().getActivePane().getElement(),
        );
        await conditionPromise(() => backgroundTipsView.message.textContent, "tip rendered");
        assert.ok(backgroundTipsView.message.textContent);
      });
    });
  });

  describe("with additional presentation windows", () => {
    afterEach(async () => {
      await lumine.workspace.discardEditorWindows();
    });

    it("keeps tips in the empty main window while a detached pane contains items and has focus", async () => {
      const backgroundTipsView = await activatePackage();
      const editor = await lumine.workspace.open();
      const extra = await lumine.workspace.detachPane(lumine.workspace.paneForItem(editor));
      await conditionPromise(() => backgroundTipsView.started, "tip startup completes");
      const main = lumine.workspace.getMainWindow().getEditorContainer();
      assert.deepEqual(main.getPaneItems(), []);
      assert.ok(lumine.workspace.getCenter().getPaneItems().includes(editor));
      assert.equal(backgroundTipsView.element.parentNode, main.getActivePane().getElement());
      assert.equal(extra.getElement().querySelector("background-tips"), null);

      await lumine.workspace.attachWindow(extra);
      assert.equal(backgroundTipsView.element.parentNode, null);
      const pane = lumine.workspace.paneForItem(editor);
      await pane.destroyItem(editor);
      assert.equal(backgroundTipsView.element.parentNode, main.getActivePane().getElement());
    });

    it("does not show tips over an empty active main pane while another main pane has an item", async () => {
      lumine.config.set("core.destroyEmptyPanes", false);
      const editor = await lumine.workspace.open();
      const populated = lumine.workspace.paneForItem(editor);
      const main = lumine.workspace.getMainWindow().getEditorContainer();
      const empty = main.getActivePane().splitRight();
      empty.activate();
      assert.equal(main.getActivePaneItem(), undefined);
      const backgroundTipsView = await activatePackage();
      await conditionPromise(() => backgroundTipsView.started, "tip startup completes");
      assert.equal(backgroundTipsView.element.parentNode, null);

      await lumine.workspace.paneForItem(editor).destroyItem(editor);
      assert.equal(backgroundTipsView.element.parentNode, null);
      const hiddenItem = lumine.workspace.buildTextEditor();
      assert.notEqual(populated, main.getActivePane());
      populated.addItem(hiddenItem);
      assert.equal(backgroundTipsView.element.parentNode, null);

      await populated.destroyItem(hiddenItem);
      assert.equal(backgroundTipsView.element.parentNode, null);
      await populated.destroy();
      assert.equal(backgroundTipsView.element.parentNode, main.getActivePane().getElement());
    });
  });

  describe("when the view is attached", () => {
    beforeEach(useTipClock);
    let backgroundTipsView;

    beforeEach(async () => {
      assert.equal(lumine.workspace.getCenter().getPanes().length, 1);

      backgroundTipsView = await activatePackage();
      tick(backgroundTipsView.startDelay);
      tick(backgroundTipsView.fadeDuration);
    });

    it("has text in the message", () => {
      assert.ok(backgroundTipsView.element.parentNode);
      assert.ok(backgroundTipsView.message.textContent);
    });

    it("moves the workspace message below the pane midpoint with the logo", () => {
      const messageList = backgroundTipsView.element.querySelector(".background-message");
      const transform = new DOMMatrixReadOnly(getComputedStyle(messageList).transform);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const expectedOffset = Math.min(rem * 8, backgroundTipsView.element.offsetHeight * 0.18);

      assert.ok(Math.abs(transform.m42 - expectedOffset) < 0.05);
    });

    it("changes text in the message", async () => {
      const oldText = backgroundTipsView.message.textContent;
      tick(backgroundTipsView.displayDuration);
      tick(backgroundTipsView.fadeDuration);
      assert.notDeepEqual(backgroundTipsView.message.textContent, oldText);
    });

    describe("with a wrapped tip", () => {
      let paneElement, originalPaneStyle, tipDisposables;

      const showTip = (source) => {
        tipDisposables.push(
          backgroundTipsView.addTips({ packageName: "layout-tips", tips: [source] }),
        );
        const tip = backgroundTipsView.tips.find((candidate) => candidate.source === source);
        backgroundTipsView.index = backgroundTipsView.tips.indexOf(tip) - 1;
        backgroundTipsView.showNextTip();
        tick(backgroundTipsView.fadeDuration);
      };

      const positions = () => {
        const itemViews = paneElement.querySelector(".item-views");
        const logoStyle = getComputedStyle(itemViews, "::after");
        const transform = new DOMMatrixReadOnly(logoStyle.transform);
        const logoTop =
          itemViews.getBoundingClientRect().top + parseFloat(logoStyle.top) + transform.m42;
        const message = backgroundTipsView.message.getBoundingClientRect();

        assert.equal(logoStyle.content, '""');
        return {
          logoTop,
          logoBottom: logoTop + parseFloat(logoStyle.height),
          messageTop: message.top,
          messageHeight: message.height,
        };
      };

      const expectStablePositions = (initial, current) => {
        assert.ok(Math.abs(current.logoTop - initial.logoTop) < 0.05);
        assert.ok(Math.abs(current.logoBottom - initial.logoBottom) < 0.05);
        assert.ok(Math.abs(current.messageTop - initial.messageTop) < 0.05);
        assert.ok(current.messageTop > current.logoBottom);
      };

      beforeEach(() => {
        paneElement = backgroundTipsView.element.parentNode;
        originalPaneStyle = paneElement.style.cssText;
        tipDisposables = [];
        paneElement.style.width = "552px";
        paneElement.style.height = "500px";
        paneElement.style.flex = "none";
        paneElement.style.setProperty("--ui-spacing", "8px");
        const messageList = backgroundTipsView.element.querySelector(".background-message");
        messageList.style.fontSize = "24px";
        messageList.style.lineHeight = "1.5";
        const styles = document.createElement("style");
        styles.textContent =
          "lumine-pane > .item-views:empty::after { transition: none !important; }";
        globalThis.attachToDOM(styles);
      });

      afterEach(() => {
        backgroundTipsView.stop();
        for (const disposable of tipDisposables) disposable.dispose();
        paneElement.style.cssText = originalPaneStyle;
      });

      it("keeps the logo and first line in place as short tips change to long tips", () => {
        showTip("A short tip.");
        const initial = positions();
        assert.ok(initial.messageTop > initial.logoBottom);

        for (const source of [
          "With ide-r, the languageserver R package provides completions, documentation and project navigation without starting a notebook kernel.",
          "The IDE SOFiSTiK: Read Calculation Diagnostics command imports an existing calculation log for a saved, unchanged CADINP file. Editing the file clears those imported findings.",
        ]) {
          showTip(source);
          const current = positions();
          assert.ok(current.messageHeight > initial.messageHeight * 2);
          expectStablePositions(initial, current);
        }
      });

      it("keeps the logo and first line in place when a narrower pane adds wrapped lines", () => {
        paneElement.style.width = "700px";
        paneElement.style.height = "650px";
        showTip(
          "The IDE SOFiSTiK: Read Calculation Diagnostics command imports an existing calculation log for a saved, unchanged CADINP file. Editing the file clears those imported findings.",
        );
        const initial = positions();
        assert.ok(initial.messageTop > initial.logoBottom);

        paneElement.style.width = "420px";
        const current = positions();
        assert.ok(current.messageHeight > initial.messageHeight);
        expectStablePositions(initial, current);
      });
    });
  });

  describe("provider service", () => {
    let providerDisposables;

    const provide = (packageName, tips) => {
      const disposable = lumine.packages.serviceHub.provide("background-tips.provider", "1.0.0", {
        packageName,
        tips,
      });
      providerDisposables.push(disposable);
      return disposable;
    };

    const tipsFrom = (view, packageName) =>
      view.tips.filter((tip) => tip.packageName === packageName);

    beforeEach(() => {
      providerDisposables = [];
    });

    afterEach(() => {
      for (const disposable of providerDisposables) disposable.dispose();
    });

    it("collects a provider published before the package is activated", async () => {
      provide("early-tips", ["Published first."]);

      const backgroundTipsView = await activatePackage();

      assert.deepEqual(
        tipsFrom(backgroundTipsView, "early-tips").map((tip) => tip.source),
        ["Published first."],
      );
    });

    it("collects a provider published after the package is activated", async () => {
      const backgroundTipsView = await activatePackage();

      provide("late-tips", ["Published later."]);

      assert.deepEqual(
        tipsFrom(backgroundTipsView, "late-tips").map((tip) => tip.source),
        ["Published later."],
      );
    });

    it("removes exactly that provider's tips when the service is disposed", async () => {
      const backgroundTipsView = await activatePackage();
      const first = provide("first-tips", ["First."]);
      provide("second-tips", ["Second."]);

      first.dispose();

      assert.deepEqual(tipsFrom(backgroundTipsView, "first-tips"), []);
      assert.deepEqual(
        tipsFrom(backgroundTipsView, "second-tips").map((tip) => tip.source),
        ["Second."],
      );
    });

    it("does not accumulate tips when a provider is published again", async () => {
      const backgroundTipsView = await activatePackage();
      const first = provide("returning-tips", ["Only once."]);
      first.dispose();

      provide("returning-tips", ["Only once."]);

      assert.equal(tipsFrom(backgroundTipsView, "returning-tips").length, 1);
    });

    it("warns and ignores an invalid provider contribution", async (t) => {
      const backgroundTipsView = await activatePackage();
      t.mock.method(console, "warn", () => {});

      provide("broken-tips", [""]);

      assert.deepEqual(tipsFrom(backgroundTipsView, "broken-tips"), []);
      assert.ok(
        console.warn.mock.calls.some((call) =>
          isDeepStrictEqual(call.arguments, [
            "background-tips: ignored an invalid provider contribution",
          ]),
        ),
      );
    });
  });

  describe("ignored packages", () => {
    beforeEach(useTipClock);
    let backgroundTipsView, providerDisposable;

    beforeEach(async () => {
      backgroundTipsView = await activatePackage();
      providerDisposable = lumine.packages.serviceHub.provide("background-tips.provider", "1.0.0", {
        packageName: "ignored-tips",
        tips: ["Never show this tip."],
      });
    });

    afterEach(() => {
      providerDisposable.dispose();
      lumine.config.unset("background-tips.ignoredPackages");
    });

    it("declares an empty list by default", () => {
      const setting = require("../../package.json").configSchema.ignoredPackages;
      assert.equal(setting.type, "array");
      assert.deepEqual(setting.items, { type: "string" });
      assert.deepEqual(setting.default, []);
    });

    it("updates the rotation when package names are ignored or restored", (t) => {
      tick(backgroundTipsView.startDelay);
      tick(backgroundTipsView.fadeDuration);
      const hiddenTip = backgroundTipsView.tips.find((tip) => tip.packageName === "ignored-tips");
      const hiddenIndex = backgroundTipsView.tips.indexOf(hiddenTip);

      lumine.config.set("background-tips.ignoredPackages", ["ignored-tips"]);
      t.mock.method(backgroundTipsView, "renderTip");
      backgroundTipsView.index = hiddenIndex - 1;
      backgroundTipsView.showNextTip();
      assert.ok(
        !backgroundTipsView.renderTip.mock.calls.some((call) =>
          isDeepStrictEqual(call.arguments, [hiddenTip]),
        ),
      );

      backgroundTipsView.renderTip.mock.resetCalls();
      lumine.config.set("background-tips.ignoredPackages", []);
      backgroundTipsView.index = hiddenIndex - 1;
      backgroundTipsView.showNextTip();
      assert.ok(
        backgroundTipsView.renderTip.mock.calls.some((call) =>
          isDeepStrictEqual(call.arguments, [hiddenTip]),
        ),
      );
    });
  });

  describe("tip templates", () => {
    let backgroundTipsView, keymapDisposable, tipDisposables;

    const addTip = (source) => {
      tipDisposables.push(
        backgroundTipsView.addTips({
          packageName: "spec-tips",
          tips: [source],
        }),
      );
      return backgroundTipsView.tips[backgroundTipsView.tips.length - 1];
    };

    const render = (source) => backgroundTipsView.renderTip(addTip(source));

    const boundKeystroke = () =>
      `<span class="keystroke">${humanizeKeystroke("ctrl-alt-y")}</span>`;

    beforeEach(async () => {
      backgroundTipsView = await activatePackage();
      tipDisposables = [];
      keymapDisposable = lumine.keymaps.add("spec-tips", {
        "lumine-workspace": { "ctrl-alt-y": "spec-tips:bound" },
      });
    });

    afterEach(() => {
      keymapDisposable.dispose();
      for (const disposable of tipDisposables) disposable.dispose();
    });

    it("shows a tip with no template tags as it is", () => {
      assert.equal(render("A plain tip."), "A plain tip.");
    });

    it("exposes the contributing package name", () => {
      assert.equal(render("A tip from {{ packageName }}."), "A tip from spec-tips.");
    });

    it("renders the keystroke the command is bound to", () => {
      assert.equal(
        render("Do it with {{ 'spec-tips:bound' | keystroke }}"),
        `Do it with ${boundKeystroke()}`,
      );
    });

    it("resolves a keystroke through the selector the filter is given", () => {
      assert.equal(
        render("Do it with {{ 'spec-tips:bound' | keystroke: 'lumine-workspace' }}"),
        `Do it with ${boundKeystroke()}`,
      );
      assert.equal(
        render("Do it with {{ 'spec-tips:bound' | keystroke: '.no-such-scope' }}"),
        null,
      );
    });

    it("skips a tip whose required keystroke is unbound", () => {
      assert.equal(render("Do it with {{ 'spec-tips:unbound' | keystroke }}"), null);
    });

    it("takes the guarded branch matching what the keymap binds", () => {
      const tip = (command) =>
        `{% if keys['${command}'] %}bound with {{ '${command}' | keystroke }}` +
        `{% else %}no keybinding{% endif %}`;
      assert.equal(render(tip("spec-tips:bound")), `bound with ${boundKeystroke()}`);
      assert.equal(render(tip("spec-tips:unbound")), "no keybinding");
    });

    it("exposes the platform the editor runs on", () => {
      assert.equal(render(`{% if platform == '${process.platform}' %}here{% endif %}`), "here");
    });

    it("skips a tip that renders to nothing", () => {
      assert.equal(render("{% if platform == 'not-a-platform' %}never{% endif %}"), null);
    });

    it("drops a tip that does not parse", (t) => {
      t.mock.method(console, "warn", () => {});
      const tip = addTip("{% nosuchtag %}");
      assert.equal(backgroundTipsView.renderTip(tip), null);
      assert.ok(console.warn.mock.callCount() > 0);
    });
  });
});
