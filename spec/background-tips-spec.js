const { humanizeKeystroke } = require("@lumine-code/underscore-plus");

describe("BackgroundTips", () => {
  let workspaceElement;

  const activatePackage = async () => {
    const { mainModule } = await lumine.packages.activatePackage("background-tips");
    return mainModule.backgroundTipsView;
  };

  beforeEach(() => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    jasmine.attachToDOM(workspaceElement);
  });

  describe("when the package is activated when there is only one pane", () => {
    beforeEach(() => {
      expect(lumine.workspace.getCenter().getPanes().length).toBe(1);
    });

    describe("when the pane is empty", () => {
      it("attaches the view after a delay", async () => {
        expect(lumine.workspace.getActivePane().getItems().length).toBe(0);

        const backgroundTipsView = await activatePackage();
        expect(backgroundTipsView.element.parentNode).toBeFalsy();
        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBeTruthy();
      });

      it("waits for startup state restoration before choosing its pane", async () => {
        const backgroundTipsView = await activatePackage();
        const center = lumine.workspace.getCenter();
        const initialPane = center.getActivePane();

        center.deserialize(center.serialize(), lumine.deserializers);

        expect(center.getActivePane()).not.toBe(initialPane);
        expect(backgroundTipsView.element.parentNode).toBeFalsy();

        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBe(center.getActivePane().getElement());
        expect(backgroundTipsView.element.isConnected).toBe(true);
      });

      it("moves an already attached view to a restored pane", async () => {
        const backgroundTipsView = await activatePackage();
        const center = lumine.workspace.getCenter();
        advanceClock(backgroundTipsView.startDelay + 1);
        const initialPane = center.getActivePane();
        expect(backgroundTipsView.element.parentNode).toBe(initialPane.getElement());

        center.deserialize(center.serialize(), lumine.deserializers);

        expect(center.getActivePane()).not.toBe(initialPane);
        expect(backgroundTipsView.element.parentNode).toBe(center.getActivePane().getElement());
        expect(backgroundTipsView.element.isConnected).toBe(true);
      });
    });

    describe("when the pane is not empty", () => {
      it("checks occupancy once without enumerating items or counting populated panes", async () => {
        const view = await activatePackage();
        advanceClock(view.startDelay);
        view.stop();
        const center = view.workspaceCenter;
        const probe = spyOn(center, "hasPaneItems").and.callThrough();
        const items = spyOn(center, "getPaneItems").and.callThrough();
        const panes = spyOn(center, "getPanes").and.callThrough();
        view.updateVisibility();
        expect(probe).toHaveBeenCalledTimes(1);
        expect(items).not.toHaveBeenCalled();
        expect(view.element.parentNode).toBe(center.getActivePane().getElement());

        await lumine.workspace.open();
        probe.calls.reset();
        items.calls.reset();
        panes.calls.reset();
        view.updateVisibility();
        expect(probe).toHaveBeenCalledTimes(1);
        expect(items).not.toHaveBeenCalled();
        expect(panes).not.toHaveBeenCalled();
        expect(view.element.parentNode).toBeNull();
      });

      it("does not attach the view", async () => {
        await lumine.workspace.open();

        const backgroundTipsView = await activatePackage();
        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBeFalsy();
      });
    });

    describe("when a second pane is created", () => {
      it("removes the view and stops rotating tips", async () => {
        const backgroundTipsView = await activatePackage();
        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBeTruthy();

        lumine.workspace.getActivePane().splitRight();
        expect(backgroundTipsView.element.parentNode).toBeNull();
        expect(backgroundTipsView.interval).toBeNull();
        advanceClock(backgroundTipsView.displayDuration + backgroundTipsView.fadeDuration);
        expect(backgroundTipsView.element.parentNode).toBeNull();
      });

      it("does not attach the view when the pane is split during the startup delay", async () => {
        const backgroundTipsView = await activatePackage();
        lumine.workspace.getActivePane().splitRight();

        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBeNull();
      });
    });
  });

  describe("when the package is activated when there are multiple panes", () => {
    beforeEach(() => {
      lumine.workspace.getActivePane().splitRight();
      expect(lumine.workspace.getCenter().getPanes().length).toBe(2);
    });

    it("does not attach the view even when all main panes are empty", async () => {
      const backgroundTipsView = await activatePackage();
      advanceClock(backgroundTipsView.startDelay + 1);
      expect(backgroundTipsView.element.parentNode).toBeNull();

      for (const pane of lumine.workspace.getMainWindow().getEditorContainer().getPanes()) {
        pane.activate();
        expect(backgroundTipsView.element.parentNode).toBeNull();
      }
    });

    describe("when all but the last pane is destroyed", () => {
      it("attaches the view", async () => {
        const backgroundTipsView = await activatePackage();
        lumine.workspace.getActivePane().destroy();
        advanceClock(backgroundTipsView.startDelay + 1);
        expect(backgroundTipsView.element.parentNode).toBeTruthy();

        lumine.workspace.getActivePane().splitRight();
        expect(backgroundTipsView.element.parentNode).toBeNull();

        lumine.workspace.getActivePane().destroy();
        expect(backgroundTipsView.element.parentNode).toBe(
          lumine.workspace.getMainWindow().getEditorContainer().getActivePane().getElement(),
        );
        advanceClock(backgroundTipsView.fadeDuration);
        expect(backgroundTipsView.message.textContent).toBeTruthy();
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
      advanceClock(backgroundTipsView.startDelay + 1);
      const main = lumine.workspace.getMainWindow().getEditorContainer();
      expect(main.getPaneItems()).toEqual([]);
      expect(lumine.workspace.getCenter().getPaneItems()).toContain(editor);
      expect(backgroundTipsView.element.parentNode).toBe(main.getActivePane().getElement());
      expect(extra.getElement().querySelector("background-tips")).toBeNull();

      await lumine.workspace.attachWindow(extra);
      expect(backgroundTipsView.element.parentNode).toBeNull();
      const pane = lumine.workspace.paneForItem(editor);
      await pane.destroyItem(editor);
      expect(backgroundTipsView.element.parentNode).toBe(main.getActivePane().getElement());
    });

    it("does not show tips over an empty active main pane while another main pane has an item", async () => {
      lumine.config.set("core.destroyEmptyPanes", false);
      const editor = await lumine.workspace.open();
      const populated = lumine.workspace.paneForItem(editor);
      const main = lumine.workspace.getMainWindow().getEditorContainer();
      const empty = main.getActivePane().splitRight();
      empty.activate();
      expect(main.getActivePaneItem()).toBeUndefined();
      const backgroundTipsView = await activatePackage();
      advanceClock(backgroundTipsView.startDelay + 1);
      expect(backgroundTipsView.element.parentNode).toBeNull();

      await lumine.workspace.paneForItem(editor).destroyItem(editor);
      expect(backgroundTipsView.element.parentNode).toBeNull();
      const hiddenItem = lumine.workspace.buildTextEditor();
      expect(populated).not.toBe(main.getActivePane());
      populated.addItem(hiddenItem);
      expect(backgroundTipsView.element.parentNode).toBeNull();

      await populated.destroyItem(hiddenItem);
      expect(backgroundTipsView.element.parentNode).toBeNull();
      await populated.destroy();
      expect(backgroundTipsView.element.parentNode).toBe(main.getActivePane().getElement());
    });
  });

  describe("when the view is attached", () => {
    let backgroundTipsView;

    beforeEach(async () => {
      expect(lumine.workspace.getCenter().getPanes().length).toBe(1);

      backgroundTipsView = await activatePackage();
      advanceClock(backgroundTipsView.startDelay);
      advanceClock(backgroundTipsView.fadeDuration);
    });

    it("has text in the message", () => {
      expect(backgroundTipsView.element.parentNode).toBeTruthy();
      expect(backgroundTipsView.message.textContent).toBeTruthy();
    });

    it("moves the workspace message below the pane midpoint with the logo", () => {
      const messageList = backgroundTipsView.element.querySelector(".background-message");
      const transform = new DOMMatrixReadOnly(getComputedStyle(messageList).transform);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const expectedOffset = Math.min(rem * 8, backgroundTipsView.element.offsetHeight * 0.18);

      expect(transform.m42).toBeCloseTo(expectedOffset, 1);
    });

    it("changes text in the message", async () => {
      const oldText = backgroundTipsView.message.textContent;
      advanceClock(backgroundTipsView.displayDuration);
      advanceClock(backgroundTipsView.fadeDuration);
      expect(backgroundTipsView.message.textContent).not.toEqual(oldText);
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
        advanceClock(backgroundTipsView.fadeDuration);
      };

      const positions = () => {
        const itemViews = paneElement.querySelector(".item-views");
        const logoStyle = getComputedStyle(itemViews, "::after");
        const transform = new DOMMatrixReadOnly(logoStyle.transform);
        const logoTop =
          itemViews.getBoundingClientRect().top + parseFloat(logoStyle.top) + transform.m42;
        const message = backgroundTipsView.message.getBoundingClientRect();

        expect(logoStyle.content).toBe('""');
        return {
          logoTop,
          logoBottom: logoTop + parseFloat(logoStyle.height),
          messageTop: message.top,
          messageHeight: message.height,
        };
      };

      const expectStablePositions = (initial, current) => {
        expect(current.logoTop).toBeCloseTo(initial.logoTop, 1);
        expect(current.logoBottom).toBeCloseTo(initial.logoBottom, 1);
        expect(current.messageTop).toBeCloseTo(initial.messageTop, 1);
        expect(current.messageTop).toBeGreaterThan(current.logoBottom);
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
        jasmine.attachToDOM(styles);
      });

      afterEach(() => {
        backgroundTipsView.stop();
        for (const disposable of tipDisposables) disposable.dispose();
        paneElement.style.cssText = originalPaneStyle;
      });

      it("keeps the logo and first line in place as short tips change to long tips", () => {
        showTip("A short tip.");
        const initial = positions();
        expect(initial.messageTop).toBeGreaterThan(initial.logoBottom);

        for (const source of [
          "With ide-r, the languageserver R package provides completions, documentation and project navigation without starting a notebook kernel.",
          "The IDE SOFiSTiK: Read Calculation Diagnostics command imports an existing calculation log for a saved, unchanged CADINP file. Editing the file clears those imported findings.",
        ]) {
          showTip(source);
          const current = positions();
          expect(current.messageHeight).toBeGreaterThan(initial.messageHeight * 2);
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
        expect(initial.messageTop).toBeGreaterThan(initial.logoBottom);

        paneElement.style.width = "420px";
        const current = positions();
        expect(current.messageHeight).toBeGreaterThan(initial.messageHeight);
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

      expect(tipsFrom(backgroundTipsView, "early-tips").map((tip) => tip.source)).toEqual([
        "Published first.",
      ]);
    });

    it("collects a provider published after the package is activated", async () => {
      const backgroundTipsView = await activatePackage();

      provide("late-tips", ["Published later."]);

      expect(tipsFrom(backgroundTipsView, "late-tips").map((tip) => tip.source)).toEqual([
        "Published later.",
      ]);
    });

    it("removes exactly that provider's tips when the service is disposed", async () => {
      const backgroundTipsView = await activatePackage();
      const first = provide("first-tips", ["First."]);
      provide("second-tips", ["Second."]);

      first.dispose();

      expect(tipsFrom(backgroundTipsView, "first-tips")).toEqual([]);
      expect(tipsFrom(backgroundTipsView, "second-tips").map((tip) => tip.source)).toEqual([
        "Second.",
      ]);
    });

    it("does not accumulate tips when a provider is published again", async () => {
      const backgroundTipsView = await activatePackage();
      const first = provide("returning-tips", ["Only once."]);
      first.dispose();

      provide("returning-tips", ["Only once."]);

      expect(tipsFrom(backgroundTipsView, "returning-tips")).toHaveLength(1);
    });

    it("warns and ignores an invalid provider contribution", async () => {
      const backgroundTipsView = await activatePackage();
      spyOn(console, "warn");

      provide("broken-tips", [""]);

      expect(tipsFrom(backgroundTipsView, "broken-tips")).toEqual([]);
      expect(console.warn).toHaveBeenCalledWith(
        "background-tips: ignored an invalid provider contribution",
      );
    });
  });

  describe("ignored packages", () => {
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
      const setting = require("../package.json").configSchema.ignoredPackages;
      expect(setting.type).toBe("array");
      expect(setting.items).toEqual({ type: "string" });
      expect(setting.default).toEqual([]);
    });

    it("updates the rotation when package names are ignored or restored", () => {
      advanceClock(backgroundTipsView.startDelay);
      advanceClock(backgroundTipsView.fadeDuration);
      const hiddenTip = backgroundTipsView.tips.find((tip) => tip.packageName === "ignored-tips");
      const hiddenIndex = backgroundTipsView.tips.indexOf(hiddenTip);

      lumine.config.set("background-tips.ignoredPackages", ["ignored-tips"]);
      spyOn(backgroundTipsView, "renderTip").and.callThrough();
      backgroundTipsView.index = hiddenIndex - 1;
      backgroundTipsView.showNextTip();
      expect(backgroundTipsView.renderTip).not.toHaveBeenCalledWith(hiddenTip);

      backgroundTipsView.renderTip.calls.reset();
      lumine.config.set("background-tips.ignoredPackages", []);
      backgroundTipsView.index = hiddenIndex - 1;
      backgroundTipsView.showNextTip();
      expect(backgroundTipsView.renderTip).toHaveBeenCalledWith(hiddenTip);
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
      expect(render("A plain tip.")).toBe("A plain tip.");
    });

    it("exposes the contributing package name", () => {
      expect(render("A tip from {{ packageName }}.")).toBe("A tip from spec-tips.");
    });

    it("renders the keystroke the command is bound to", () => {
      expect(render("Do it with {{ 'spec-tips:bound' | keystroke }}")).toBe(
        `Do it with ${boundKeystroke()}`,
      );
    });

    it("resolves a keystroke through the selector the filter is given", () => {
      expect(render("Do it with {{ 'spec-tips:bound' | keystroke: 'lumine-workspace' }}")).toBe(
        `Do it with ${boundKeystroke()}`,
      );
      expect(render("Do it with {{ 'spec-tips:bound' | keystroke: '.no-such-scope' }}")).toBeNull();
    });

    it("skips a tip whose required keystroke is unbound", () => {
      expect(render("Do it with {{ 'spec-tips:unbound' | keystroke }}")).toBeNull();
    });

    it("takes the guarded branch matching what the keymap binds", () => {
      const tip = (command) =>
        `{% if keys['${command}'] %}bound with {{ '${command}' | keystroke }}` +
        `{% else %}no keybinding{% endif %}`;
      expect(render(tip("spec-tips:bound"))).toBe(`bound with ${boundKeystroke()}`);
      expect(render(tip("spec-tips:unbound"))).toBe("no keybinding");
    });

    it("exposes the platform the editor runs on", () => {
      expect(render(`{% if platform == '${process.platform}' %}here{% endif %}`)).toBe("here");
    });

    it("skips a tip that renders to nothing", () => {
      expect(render("{% if platform == 'not-a-platform' %}never{% endif %}")).toBeNull();
    });

    it("drops a tip that does not parse", () => {
      spyOn(console, "warn");
      const tip = addTip("{% nosuchtag %}");
      expect(backgroundTipsView.renderTip(tip)).toBeNull();
      expect(console.warn).toHaveBeenCalled();
    });
  });
});
