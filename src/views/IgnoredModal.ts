// Diálogo "Ignored": lo que el usuario ignoró en la vista "Broken links", para restaurarlo.
import { App, Modal, Setting } from "obsidian";
import type BrokenLinkRepairPlugin from "../main";
import { noteNameFromPath } from "../links/snippet";

export class IgnoredModal extends Modal {
  constructor(
    app: App,
    private readonly plugin: BrokenLinkRepairPlugin,
    /** Nombre con el que se escribe un destino roto, a partir de su clave. */
    private readonly targetLabel: (targetKey: string) => string,
    /** Nombre de lo sugerido, si la vista lo conoce; si no, se saca de su ruta. */
    private readonly suggestionLabel: (targetKey: string, notePath: string) => string | undefined,
    private readonly onChange: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("Ignored");
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();
    const { targets, suggestions } = this.plugin.listIgnored();

    if (!targets.length && !suggestions.length) {
      contentEl.createEl("p", { cls: "blr-muted", text: "Nothing is ignored." });
      return;
    }

    if (targets.length) {
      new Setting(contentEl).setName("Ignored notes").setHeading();
      for (const targetKey of targets) {
        new Setting(contentEl)
          .setName(this.targetLabel(targetKey))
          .setDesc("Never shown as a likely mistake.")
          .addButton((button) => button.setButtonText("Restore").onClick(() => {
            void this.plugin.restoreTarget(targetKey).then(() => this.changed());
          }));
      }
    }

    if (suggestions.length) {
      new Setting(contentEl).setName("Ignored suggestions").setHeading();
      for (const { targetKey, notePath } of suggestions) {
        const row = new Setting(contentEl)
          .setName(`${this.targetLabel(targetKey)} → ${this.suggestionLabel(targetKey, notePath) ?? noteNameFromPath(notePath)}`)
          .addButton((button) => button.setButtonText("Restore").onClick(() => {
            void this.plugin.restoreSuggestion(targetKey, notePath).then(() => this.changed());
          }));
        if (notePath.includes("/")) row.setDesc(notePath.replace(/\.md$/i, ""));
      }
    }

    new Setting(contentEl).addButton((button) => button.setButtonText("Restore all").setDestructive().onClick(() => {
      void this.plugin.restoreAll().then(() => this.changed());
    }));
  }

  private changed(): void {
    this.onChange();
    this.render();
  }
}
