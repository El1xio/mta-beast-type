const MODULE_ID = "mta-beast-type";
const FLAG_KEY = "type";
const WRAP_GUARD = Symbol("mtaBeastTypeWrapped");

const BEAST_TYPES = {
  normal: {
    key: "normal",
    statusClass: "neutral",
    nameKey: "MTA_BEAST.Types.normal.Name",
    effectKey: "MTA_BEAST.Types.normal.Effect",
    statusKey: "MTA_BEAST.Status.normal",
    predatorsTaint: false
  },
  monstrous: {
    key: "monstrous",
    statusClass: "positive",
    nameKey: "MTA_BEAST.Types.monstrous.Name",
    effectKey: "MTA_BEAST.Types.monstrous.Effect",
    statusKey: "MTA_BEAST.Status.monstrous",
    skill: "intimidation",
    bonus: 2,
    predatorsTaint: false
  },
  seductive: {
    key: "seductive",
    statusClass: "positive",
    nameKey: "MTA_BEAST.Types.seductive.Name",
    effectKey: "MTA_BEAST.Types.seductive.Effect",
    statusKey: "MTA_BEAST.Status.seductive",
    skill: "persuasion",
    bonus: 2,
    predatorsTaint: false
  },
  dominant: {
    key: "dominant",
    statusClass: "dominant",
    nameKey: "MTA_BEAST.Types.dominant.Name",
    effectKey: "MTA_BEAST.Types.dominant.Effect",
    statusKey: "MTA_BEAST.Status.dominant",
    predatorsTaint: true
  }
};

const HEAL_CONFIG = [
  { key: "bashing", settingKey: "healCostBashing", fallbackCost: 1, labelKey: "MTA_BEAST.Heal.Wounds.bashing" },
  { key: "lethal", settingKey: "healCostLethal", fallbackCost: 1, labelKey: "MTA_BEAST.Heal.Wounds.lethal" },
  { key: "aggravated", settingKey: "healCostAggravated", fallbackCost: 5, labelKey: "MTA_BEAST.Heal.Wounds.aggravated" }
];

function getActorBeastType(actor) {
  const raw = actor.getFlag(MODULE_ID, FLAG_KEY) ?? "normal";
  return Object.hasOwn(BEAST_TYPES, raw) ? raw : "normal";
}

function shouldApplyToActor(actor) {
  if (!actor || actor.type !== "character") return false;
  const vampireOnly = game.settings.get(MODULE_ID, "vampireOnly");
  if (vampireOnly && actor.system?.characterType !== "vampire") return false;
  return true;
}

function isVampireCharacter(actor) {
  return Boolean(actor && actor.type === "character" && actor.system?.characterType === "vampire");
}

function getHealCost(settingKey, fallback) {
  const raw = Number(game.settings.get(MODULE_ID, settingKey));
  if (Number.isNaN(raw)) return fallback;
  return Math.max(0, Math.floor(raw));
}

function getBashingPerSpend() {
  return Math.max(1, getHealCost("healBashingPerSpend", 2));
}

function computeHealCost({ bashing = 0, lethal = 0, aggravated = 0 }) {
  const costBashing = getHealCost("healCostBashing", 1);
  const bashingPerSpend = getBashingPerSpend();
  const costLethal = getHealCost("healCostLethal", 1);
  const costAggravated = getHealCost("healCostAggravated", 5);
  const bashingCost = bashing > 0 ? Math.ceil(bashing / bashingPerSpend) * costBashing : 0;
  return bashingCost + lethal * costLethal + aggravated * costAggravated;
}

function getActorWounds(actor) {
  const health = actor.system?.health ?? {};
  const max = Math.max(0, Number(health.max) || 0);
  const aggravatedRemaining = Math.clamp(Number(health.aggravated ?? max), 0, max);
  const lethalRemaining = Math.clamp(Number(health.lethal ?? max), 0, aggravatedRemaining);
  const bashingRemaining = Math.clamp(Number(health.value ?? max), 0, lethalRemaining);

  return {
    max,
    aggravated: max - aggravatedRemaining,
    lethal: aggravatedRemaining - lethalRemaining,
    bashing: lethalRemaining - bashingRemaining
  };
}

function escapeHtml(text) {
  return foundry.utils.escapeHTML(String(text ?? ""));
}

async function applyVampireHealing(actor, requested, totalCost) {
  const wounds = getActorWounds(actor);
  const hB = Math.clamp(Math.floor(Number(requested?.bashing) || 0), 0, wounds.bashing);
  const hL = Math.clamp(Math.floor(Number(requested?.lethal) || 0), 0, wounds.lethal);
  const hA = Math.clamp(Math.floor(Number(requested?.aggravated) || 0), 0, wounds.aggravated);

  if (hB + hL + hA <= 0) return;

  const currentVitae = Math.max(0, Number(actor.system?.vitae?.value) || 0);
  const finalCost = computeHealCost({ bashing: hB, lethal: hL, aggravated: hA });

  if (finalCost > currentVitae) {
    ui.notifications?.warn(game.i18n.localize("MTA_BEAST.Heal.InsufficientVitae"));
    return;
  }

  const newAgg = wounds.aggravated - hA;
  const newLethal = wounds.lethal - hL;
  const newBashing = wounds.bashing - hB;
  const totalRemainingWounds = newAgg + newLethal + newBashing;
  const newVitae = Math.max(0, currentVitae - finalCost);

  const updateData = {
    "system.health.aggravated": wounds.max - newAgg,
    "system.health.lethal": wounds.max - (newAgg + newLethal),
    "system.health.value": wounds.max - totalRemainingWounds,
    "system.vitae.value": newVitae
  };

  if (typeof actor.system?.health?.marked === "string" && actor.system.health.marked.length > 0) {
    const markedBoxes = actor.system.health.marked.split(",").map((val, idx) => (idx < totalRemainingWounds ? val : "0"));
    updateData["system.health.marked"] = markedBoxes.join(",");
  }

  await actor.update(updateData);

  const detailsParts = [];
  if (hA > 0) detailsParts.push(`${hA} ${game.i18n.localize("MTA_BEAST.Heal.Wounds.aggravated").toLowerCase()}`);
  if (hL > 0) detailsParts.push(`${hL} ${game.i18n.localize("MTA_BEAST.Heal.Wounds.lethal").toLowerCase()}`);
  if (hB > 0) detailsParts.push(`${hB} ${game.i18n.localize("MTA_BEAST.Heal.Wounds.bashing").toLowerCase()}`);

  const summary = game.i18n.format("MTA_BEAST.Heal.ChatSummary", {
    actor: escapeHtml(actor.name),
    details: escapeHtml(detailsParts.join(", ")),
    cost: finalCost,
    before: currentVitae,
    after: newVitae
  });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="mta-vampire-heal-chat">${summary}</div>`
  });
}

async function openVampireHealDialog(actor) {
  if (!isVampireCharacter(actor)) return;

  const wounds = getActorWounds(actor);
  const currentVitae = Math.max(0, Number(actor.system?.vitae?.value) || 0);
  const maxVitae = Math.max(0, Number(actor.system?.vitae?.max) || 0);
  const hasWounds = wounds.bashing + wounds.lethal + wounds.aggravated > 0;

  const costs = {
    bashing: getHealCost("healCostBashing", 1),
    lethal: getHealCost("healCostLethal", 1),
    aggravated: getHealCost("healCostAggravated", 5)
  };
  const bashingPerSpend = getBashingPerSpend();

  const rowsHtml = HEAL_CONFIG.map(({ key, labelKey }) => {
    const count = wounds[key];
    const cost = costs[key];
    const costLabel =
      key === "bashing" && bashingPerSpend > 1
        ? game.i18n.format("MTA_BEAST.Heal.CostPerMultipleWounds", { cost, per: bashingPerSpend })
        : game.i18n.format("MTA_BEAST.Heal.CostPerWound", { cost });
    const disabledAttr = count <= 0 ? "disabled" : "";
    return `
      <div class="mta-heal-row ${count <= 0 ? "is-empty" : ""}" data-wound-type="${key}">
        <div class="mta-heal-wound-info">
          <span class="mta-heal-swatch is-${key}" aria-hidden="true"></span>
          <div class="mta-heal-labels">
            <span class="mta-heal-name">${escapeHtml(game.i18n.localize(labelKey))}</span>
            <span class="mta-heal-meta">
              ${escapeHtml(game.i18n.format("MTA_BEAST.Heal.WoundCount", { count }))}
              · ${escapeHtml(costLabel)}
            </span>
          </div>
        </div>
        <div class="mta-heal-stepper">
          <button type="button" class="mta-heal-step-btn" data-action="dec" data-target="${key}" ${disabledAttr} aria-label="−">−</button>
          <input type="number" name="heal-${key}" value="0" min="0" max="${count}" step="1" data-wound-type="${key}" data-unit-cost="${cost}" ${disabledAttr}>
          <button type="button" class="mta-heal-step-btn" data-action="inc" data-target="${key}" ${disabledAttr} aria-label="+">+</button>
        </div>
      </div>
    `;
  }).join("");

  const bodyHtml = hasWounds
    ? `<div class="mta-heal-list">${rowsHtml}</div>`
    : `<div class="mta-heal-empty">${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.NoWounds"))}</div>`;

  const content = `
    <div class="mta-heal-container">
      <div class="mta-heal-vitae-bar">
        <span class="mta-heal-vitae-label">
          <i class="fa-solid fa-droplet" aria-hidden="true"></i>
          ${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.CurrentVitae"))}
        </span>
        <span class="mta-heal-vitae-value">${currentVitae} / ${maxVitae}</span>
      </div>
      ${bodyHtml}
      <div class="mta-heal-summary">
        <div class="mta-heal-summary-line">
          <span>${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.TotalCost"))}</span>
          <strong class="mta-heal-total">0 ${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.BloodPointsUnit"))}</strong>
        </div>
        <div class="mta-heal-summary-line">
          <span>${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.RemainingVitae"))}</span>
          <strong class="mta-heal-remaining">${currentVitae}</strong>
        </div>
        <div class="mta-heal-warning" hidden>
          <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
          ${escapeHtml(game.i18n.localize("MTA_BEAST.Heal.InsufficientVitae"))}
        </div>
      </div>
    </div>
  `;

  const unitLabel = game.i18n.localize("MTA_BEAST.Heal.BloodPointsUnit");

  const readValues = (root) => {
    const result = { bashing: 0, lethal: 0, aggravated: 0 };
    if (!root) return result;
    for (const { key } of HEAL_CONFIG) {
      const input = root.querySelector(`input[name="heal-${key}"]`);
      const max = wounds[key];
      const val = Math.clamp(Math.floor(Number(input?.value) || 0), 0, max);
      result[key] = val;
    }
    return result;
  };

  await foundry.applications.api.DialogV2.wait({
    window: {
      title: game.i18n.localize("MTA_BEAST.Heal.DialogTitle"),
      icon: "fa-solid fa-heart-pulse"
    },
    classes: ["mta-beast-heal-dialog"],
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      if (!root) return;

      const totalEl = root.querySelector(".mta-heal-total");
      const remainingEl = root.querySelector(".mta-heal-remaining");
      const warningEl = root.querySelector(".mta-heal-warning");
      const confirmBtn = root.querySelector('button[data-action="heal"]');

      const updateSummary = () => {
        const values = readValues(root);
        const totalHealed = values.bashing + values.lethal + values.aggravated;
        const totalCost = computeHealCost(values);
        const remaining = currentVitae - totalCost;
        const insufficient = totalCost > currentVitae;

        if (totalEl) totalEl.textContent = `${totalCost} ${unitLabel}`;
        if (remainingEl) {
          remainingEl.textContent = String(remaining);
          remainingEl.classList.toggle("is-negative", insufficient);
        }
        if (warningEl) warningEl.hidden = !insufficient;
        if (confirmBtn) confirmBtn.disabled = !hasWounds || totalHealed <= 0 || insufficient;
      };

      for (const { key } of HEAL_CONFIG) {
        const input = root.querySelector(`input[name="heal-${key}"]`);
        if (!input) continue;

        const clampInput = () => {
          const val = Math.clamp(Math.floor(Number(input.value) || 0), 0, wounds[key]);
          input.value = String(val);
          updateSummary();
        };

        input.addEventListener("input", updateSummary);
        input.addEventListener("change", clampInput);
      }

      for (const stepBtn of root.querySelectorAll(".mta-heal-step-btn")) {
        stepBtn.addEventListener("click", (clickEvent) => {
          clickEvent.preventDefault();
          const key = stepBtn.dataset.target;
          const action = stepBtn.dataset.action;
          const input = root.querySelector(`input[name="heal-${key}"]`);
          if (!input || input.disabled) return;
          const current = Math.floor(Number(input.value) || 0);
          const next = action === "inc" ? current + 1 : current - 1;
          input.value = String(Math.clamp(next, 0, wounds[key]));
          updateSummary();
        });
      }

      updateSummary();
    },
    buttons: [
      {
        action: "heal",
        label: game.i18n.localize("MTA_BEAST.Heal.Confirm"),
        icon: "fa-solid fa-heart-pulse",
        default: true,
        callback: async (_event, _button, dialog) => {
          const root = dialog?.element;
          const values = readValues(root);
          const totalCost = computeHealCost(values);
          await applyVampireHealing(actor, values, totalCost);
        }
      },
      {
        action: "cancel",
        label: game.i18n.localize("MTA_BEAST.Heal.Cancel"),
        icon: "fa-solid fa-times"
      }
    ]
  });
}

Hooks.once("init", () => {
  if (game.system.id !== "mta") return;

  game.settings.register(MODULE_ID, "vampireOnly", {
    name: "MTA_BEAST.Settings.VampireOnly.Name",
    hint: "MTA_BEAST.Settings.VampireOnly.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      for (const actor of game.actors?.contents ?? []) {
        if (actor.type === "character") actor.prepareData();
      }
      for (const app of Object.values(ui.windows ?? {})) {
        if (app.actor?.type === "character" && app.constructor?.name === "MtAActorSheet") {
          app.render(false);
        }
      }
    }
  });

  for (const { settingKey, fallbackCost } of HEAL_CONFIG) {
    const suffix = settingKey.replace("healCost", "");
    game.settings.register(MODULE_ID, settingKey, {
      name: `MTA_BEAST.Settings.HealCost${suffix}.Name`,
      hint: `MTA_BEAST.Settings.HealCost${suffix}.Hint`,
      scope: "world",
      config: true,
      type: Number,
      default: fallbackCost,
      range: {
        min: 0,
        max: 20,
        step: 1
      }
    });
  }

  game.settings.register(MODULE_ID, "healBashingPerSpend", {
    name: "MTA_BEAST.Settings.HealBashingPerSpend.Name",
    hint: "MTA_BEAST.Settings.HealBashingPerSpend.Hint",
    scope: "world",
    config: true,
    type: Number,
    default: 2,
    range: {
      min: 1,
      max: 20,
      step: 1
    }
  });
});

Hooks.once("setup", () => {
  if (game.system.id !== "mta") return;

  const actorProto = CONFIG.Actor?.documentClass?.prototype;
  if (!actorProto || typeof actorProto.prepareData !== "function") return;
  if (actorProto.prepareData[WRAP_GUARD]) return;

  const originalPrepareData = actorProto.prepareData;

  const wrappedPrepareData = function (...args) {
    originalPrepareData.apply(this, args);

    if (!shouldApplyToActor(this)) return;

    const beastType = getActorBeastType(this);
    const config = BEAST_TYPES[beastType];

    this.system.beastType = beastType;
    this.system.predatorsTaintActive = Boolean(config.predatorsTaint);

    if (config.skill) {
      const trait = this.system?.skills_social?.[config.skill];
      if (trait) {
        const base = Number.isInteger(trait.raw)
          ? trait.raw
          : (Number.isInteger(trait.final) ? trait.final : (trait.value ?? 0));
        trait.raw = base + config.bonus;
        trait.final = Math.clamp(trait.raw, 0, Math.max(trait.value ?? 0, CONFIG.MTA?.traitMaximum ?? 100));
        trait.isModified = trait.final !== trait.value;
      }
    }
  };

  wrappedPrepareData[WRAP_GUARD] = true;
  actorProto.prepareData = wrappedPrepareData;
});

Hooks.on("renderMtAActorSheet", (app, html) => {
  if (game.system.id !== "mta") return;

  const actor = app?.actor;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!actor || !root) return;

  // Vampire-only Heal button next to the Health calculator button
  if (isVampireCharacter(actor)) {
    const healthHeader = root.querySelector(".statBox.big.health > h4");
    const calcBtn = healthHeader?.querySelector(".charMacroButton.calculate.health");
    if (healthHeader && calcBtn) {
      for (const existing of healthHeader.querySelectorAll(".mta-vampire-heal-btn")) {
        existing.remove();
      }

      const healBtn = document.createElement("div");
      healBtn.className = "button charMacroButton mta-vampire-heal-btn";
      healBtn.setAttribute("role", "button");
      healBtn.setAttribute("data-tooltip-text", game.i18n.localize("MTA_BEAST.Heal.ButtonTooltip"));
      healBtn.setAttribute("data-tooltip-direction", "UP");

      const healIcon = document.createElement("i");
      healIcon.className = "fa-solid fa-heart-pulse";
      healIcon.setAttribute("aria-hidden", "true");
      healBtn.appendChild(healIcon);

      if (!app.isEditable) {
        healBtn.classList.add("is-disabled");
        healBtn.setAttribute("aria-disabled", "true");
      } else {
        healBtn.setAttribute("tabindex", "0");
        healBtn.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          openVampireHealDialog(actor);
        });
        healBtn.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            openVampireHealDialog(actor);
          }
        });
      }

      calcBtn.insertAdjacentElement("afterend", healBtn);
    }
  }

  // Beast Type panel below Skills
  if (!shouldApplyToActor(actor)) return;

  const tabBlock = root.querySelector(".tab.attributes .tab-block");
  if (!tabBlock) return;

  for (const existing of tabBlock.querySelectorAll(".mta-beast-panel")) {
    existing.remove();
  }

  const currentType = getActorBeastType(actor);
  const currentConfig = BEAST_TYPES[currentType];
  const isEditable = Boolean(app.isEditable);

  const panel = document.createElement("div");
  panel.classList.add("mta-beast-panel");
  if (!isEditable) panel.classList.add("is-readonly");

  const header = document.createElement("div");
  header.classList.add("mta-beast-header");

  const title = document.createElement("span");
  title.classList.add("mta-beast-title");
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-paw";
  icon.setAttribute("aria-hidden", "true");
  title.appendChild(icon);
  title.appendChild(document.createTextNode(` ${game.i18n.localize("MTA_BEAST.Title")}`));

  const status = document.createElement("span");
  status.classList.add("mta-beast-status", currentConfig.statusClass);
  status.textContent = game.i18n.localize(currentConfig.statusKey);

  header.appendChild(title);
  header.appendChild(status);
  panel.appendChild(header);

  const grid = document.createElement("div");
  grid.classList.add("mta-beast-grid");

  for (const typeConfig of Object.values(BEAST_TYPES)) {
    const isActive = typeConfig.key === currentType;
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("mta-beast-option", `is-${typeConfig.key}`);
    button.dataset.beastType = typeConfig.key;
    button.setAttribute("aria-pressed", String(isActive));

    if (isActive) button.classList.add("is-active");
    if (!isEditable) button.disabled = true;

    const nameSpan = document.createElement("span");
    nameSpan.classList.add("mta-beast-option-name");
    nameSpan.textContent = game.i18n.localize(typeConfig.nameKey);

    const effectSpan = document.createElement("span");
    effectSpan.classList.add("mta-beast-option-effect");
    effectSpan.textContent = game.i18n.localize(typeConfig.effectKey);

    button.appendChild(nameSpan);
    button.appendChild(effectSpan);

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      if (!isEditable) return;
      const selectedType = button.dataset.beastType;
      if (!selectedType || !Object.hasOwn(BEAST_TYPES, selectedType)) return;
      if (selectedType === getActorBeastType(actor)) return;
      await actor.setFlag(MODULE_ID, FLAG_KEY, selectedType);
    });

    grid.appendChild(button);
  }

  panel.appendChild(grid);
  tabBlock.appendChild(panel);
});
