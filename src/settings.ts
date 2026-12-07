// Pestaña de ajustes, con la API declarativa de Obsidian 1.13 (`getSettingDefinitions`).
import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import type BrokenLinkRepairPlugin from "./main";

export class BrokenLinkRepairSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: BrokenLinkRepairPlugin) {
    super(app, plugin);
  }

  getControlValue(key: string): unknown {
    if (key === "showAliasesPanel") return this.plugin.showAliasesPanel;
    return super.getControlValue(key);
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "showAliasesPanel") await this.plugin.setShowAliasesPanel(value === true);
  }

  getSettingDefinitions(): SettingDefinitionItem<string>[] {
    return [{
      type: "group",
      items: [{
        name: "Show the aliases panel",
        desc: "Adds a panel to the right sidebar with the aliases of the active note: the ones in its aliases property and the ones used in links to it.",
        control: { type: "toggle", key: "showAliasesPanel" },
      }],
    }];
  }
}
