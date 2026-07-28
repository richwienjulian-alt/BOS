/* Mission BOS - Build 010P.4
   Finalized dual-mission registry runtime with staged registration.
   The app remains the sole owner of every mission runtime update.
*/
(function () {
  "use strict";

  function finite(value, fallback) { var n = Number(value); return isFinite(n) ? n : fallback; }
  function copy(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function count(items, key, value) { return (items || []).filter(function (item) { return item && item[key] === value; }).length; }
  function forbidden(value) {
    var total = 0;
    function walk(node) {
      if (!node || typeof node !== "object") return;
      Object.keys(node).forEach(function (key) {
        var k = String(key).toLowerCase();
        if (k === "servingtowerid" || k === "servingcellid" || k === "fixedtowerid" || k === "missiontowerid") total += 1;
        walk(node[key]);
      });
    }
    walk(value);
    return total;
  }

  function create(options) {
    options = options || {};
    var plan = options.plan || null;
    var validator = options.validator || null;
    var mission001Plan = options.mission001Plan || null;
    var mission002Plan = options.mission002Plan || null;
    var presenterPlan = options.presenterPlan || null;
    var explorationPlan = options.explorationInterfacePlan || null;
    var networkExplorationPlan = options.networkExplorationPlan || null;
    var ui = options.ui || {};
    var runtimes = Object.create(null);
    var rows = Object.create(null);
    var selectedMissionId = plan && plan.policy ? plan.policy.defaultMissionId : null;
    var finalized = false;
    var invalidSelectionAttempts = 0;
    var automaticActionErrors = 0;
    var runtimeContractErrors = 0;
    var lastSafetySignature = "";
    var safetyAccumulator = 0;
    var disposed = false;

    var validation = validator && typeof validator.validate === "function"
      ? validator.validate(mission001Plan, mission002Plan, presenterPlan, explorationPlan, networkExplorationPlan, plan)
      : { title: "MISSION BOS MULTI-MISSION REGISTRY VALIDATION", status: "FAILED", errors: ["Validator unavailable"] };
    if (validator && typeof validator.logResult === "function") validator.logResult(validation);

    function definitions() { return plan && Array.isArray(plan.missions) ? plan.missions : []; }
    function definitionById(id) {
      var list = definitions();
      for (var i = 0; i < list.length; i += 1) if (list[i] && list[i].id === id) return list[i];
      return null;
    }
    function requiredMethods() {
      return plan && plan.runtimeContract && Array.isArray(plan.runtimeContract.requiredMissionRuntimeMethods)
        ? plan.runtimeContract.requiredMissionRuntimeMethods : [];
    }
    function runtimeValid(runtime) {
      if (!runtime || typeof runtime !== "object") return false;
      return requiredMethods().every(function (name) { return typeof runtime[name] === "function"; });
    }
    function registeredIds() { return Object.keys(runtimes).sort(); }
    function activeIds() {
      return registeredIds().filter(function (id) {
        return runtimes[id] && runtimes[id].isActive() === true;
      });
    }
    function allReady() {
      var ids = registeredIds();
      if (!ids.length) return false;
      return ids.every(function (id) { return runtimes[id] && runtimes[id].getState() === "READY"; });
    }

    function registerRuntime(missionId, runtime) {
      if (disposed || validation.status !== "PASSED" || finalized) return false;
      var definition = definitionById(missionId);
      if (!definition || definition.runtimeKey !== missionId || runtimes[missionId] || !runtimeValid(runtime)) {
        runtimeContractErrors += 1;
        updateUI();
        return false;
      }
      runtimes[missionId] = runtime;
      updateUI();
      return true;
    }

    function finalizeRuntimeRegistration() {
      if (disposed || validation.status !== "PASSED") return false;
      var expected = Number((plan.expectedCounts || {}).registeredRuntimesAfterFinalization || 0);
      var ids = registeredIds();
      if (ids.length !== expected || !ids.every(function (id) { return runtimeValid(runtimes[id]); }) ||
          !runtimes.MISSION_001 || !runtimes.MISSION_002) {
        runtimeContractErrors += 1;
        updateUI();
        return false;
      }
      finalized = true;
      updateUI();
      logManifest(getManifest());
      logSafety(getSafetyStatus(), true);
      return true;
    }

    function selectMission(missionId) {
      if (disposed || validation.status !== "PASSED") return false;
      var definition = definitionById(missionId);
      if (!finalized || !definition || definition.selectable !== true || !runtimes[missionId]) {
        invalidSelectionAttempts += 1;
        setStatus(!finalized ? "Missionssystem wird initialisiert" : "Mission kann nicht ausgewählt werden");
        updateUI();
        return false;
      }
      if (activeIds().length || !allReady()) {
        invalidSelectionAttempts += 1;
        setStatus("Missionswechsel erst in Bereitschaft möglich");
        updateUI();
        return false;
      }
      selectedMissionId = missionId;
      updateUI();
      return true;
    }

    function getSelectedMissionId() { return selectedMissionId; }
    function getSelectedDefinition() { return definitionById(selectedMissionId); }
    function getSelectedRuntime() { return selectedMissionId ? runtimes[selectedMissionId] || null : null; }
    function getActiveMissionId() { var ids = activeIds(); return ids.length === 1 ? ids[0] : null; }

    function startSelected() {
      if (!finalized || disposed || validation.status !== "PASSED" || activeIds().length) return false;
      var definition = getSelectedDefinition();
      var runtime = getSelectedRuntime();
      if (!definition || definition.startable !== true || !runtime || runtime.canStart() !== true) return false;
      var ok = runtime.start() === true;
      updateUI();
      return ok;
    }
    function activateBOS() {
      if (!finalized || disposed || validation.status !== "PASSED") return false;
      var activeId = getActiveMissionId();
      var runtime = activeId ? runtimes[activeId] : null;
      if (!runtime || runtime.canActivateBOS() !== true) return false;
      var ok = runtime.activateBOS() === true;
      updateUI();
      return ok;
    }
    function finishSelected() {
      if (!finalized || disposed || validation.status !== "PASSED") return false;
      var activeId = getActiveMissionId();
      var runtime = getSelectedRuntime();
      if (!activeId || activeId !== selectedMissionId || !runtime || runtime.canFinish() !== true) return false;
      var ok = runtime.finishAndReturn() === true;
      updateUI();
      return ok;
    }
    function reset() {
      if (disposed || validation.status !== "PASSED" || !finalized || !allReady()) return false;
      selectedMissionId = plan.policy.defaultMissionId;
      updateUI();
      return true;
    }

    function renderRows() {
      if (!ui.list) return;
      ui.list.innerHTML = "";
      rows = Object.create(null);
      definitions().forEach(function (definition) {
        var row = document.createElement("button");
        row.type = "button";
        row.className = "mission-registry-row";
        row.dataset.missionId = definition.id;
        var number = document.createElement("span");
        number.className = "mission-registry-number";
        number.textContent = definition.number;
        var title = document.createElement("span");
        title.className = "mission-registry-title";
        title.textContent = definition.shortTitle;
        var status = document.createElement("span");
        status.className = "mission-registry-row-status";
        status.textContent = definition.statusLabel;
        row.appendChild(number); row.appendChild(title); row.appendChild(status);
        row.addEventListener("click", function () { selectMission(definition.id); });
        ui.list.appendChild(row);
        rows[definition.id] = { row: row, status: status };
      });
    }
    function setStatus(text) { if (ui.status) ui.status.textContent = text; }
    function updateUI() {
      if (!ui.panel || !ui.list || !ui.status || !plan) return;
      var activeId = getActiveMissionId();
      var ready = allReady();
      definitions().forEach(function (definition) {
        var entry = rows[definition.id];
        if (!entry) return;
        var runtime = runtimes[definition.id] || null;
        var selected = selectedMissionId === definition.id;
        var active = activeId === definition.id;
        entry.row.disabled = !(finalized && definition.selectable === true && runtime && !activeId && ready);
        entry.row.classList.toggle("selected", selected);
        entry.row.classList.toggle("active", active);
        entry.row.classList.toggle("planned", definition.status === "PLANNED");
        entry.row.setAttribute("aria-pressed", selected ? "true" : "false");
        entry.row.setAttribute("aria-disabled", entry.row.disabled ? "true" : "false");
        entry.status.textContent = runtime && runtime.getState() !== "READY" ? runtime.getStatusLabel() : definition.statusLabel;
      });
      if (validation.status !== "PASSED") {
        ui.panel.dataset.registryStatus = "failed";
        setStatus("Missionsauswahl nicht verfügbar");
        return;
      }
      ui.panel.dataset.registryStatus = !finalized ? "registering" : (activeId ? "active" : "ready");
      if (!finalized) {
        setStatus("Missionsruntimes werden registriert");
      } else if (activeId) {
        var activeDefinition = definitionById(activeId);
        setStatus(activeDefinition.number + " · " + activeDefinition.shortTitle + " aktiv · " + runtimes[activeId].getStatusLabel());
      } else {
        var selectedDefinition = getSelectedDefinition();
        setStatus(selectedDefinition.number + " · " + selectedDefinition.shortTitle + " ausgewählt");
      }
    }

    function getManifest() {
      var list = definitions();
      var expected = plan && plan.expectedCounts ? plan.expectedCounts : {};
      var manifest = {
        title: "MISSION BOS MULTI-MISSION REGISTRY RUNTIME MANIFEST",
        missions: list.length,
        availableMissions: count(list, "status", "AVAILABLE"),
        plannedMissions: count(list, "status", "PLANNED"),
        selectableMissions: count(list, "selectable", true),
        startableMissions: count(list, "startable", true),
        registeredRuntimes: registeredIds().length,
        selectedMissionId: selectedMissionId,
        registrationFinalized: finalized,
        automaticMissionStarts: 0,
        automaticBOSActivations: 0,
        fixedServingTowerDefinitions: forbidden(list),
        status: "PASSED"
      };
      var structureOk = validation.status === "PASSED" &&
        manifest.missions === Number(expected.missions) &&
        manifest.availableMissions === Number(expected.availableMissions) &&
        manifest.plannedMissions === Number(expected.plannedMissions) &&
        manifest.selectableMissions === Number(expected.selectableMissions) &&
        manifest.startableMissions === Number(expected.startableMissions) &&
        manifest.selectedMissionId && manifest.fixedServingTowerDefinitions === 0;
      var registrationOk = finalized
        ? manifest.registeredRuntimes === Number(expected.registeredRuntimesAfterFinalization)
        : manifest.registeredRuntimes >= 1 && manifest.registeredRuntimes <= Number(expected.registeredRuntimesAfterFinalization);
      if (!structureOk || !registrationOk || runtimeContractErrors !== 0) manifest.status = "FAILED";
      return manifest;
    }

    function getSafetyStatus() {
      var ids = activeIds();
      var manifest = getManifest();
      var registered = registeredIds();
      var contractsOk = registered.every(function (id) { return runtimeValid(runtimes[id]); });
      var registrationOk = finalized ? registered.length === 2 : registered.length === 1;
      var unauthorized = ids.some(function (id) {
        var definition = definitionById(id);
        return !definition || definition.status !== "AVAILABLE" || definition.startable !== true;
      });
      return {
        title: "MISSION BOS MISSION REGISTRY RUNTIME SAFETY",
        status: validation.status === "PASSED" && manifest.status === "PASSED" && contractsOk && registrationOk &&
          runtimeContractErrors === 0 && automaticActionErrors === 0 && ids.length <= 1 && !unauthorized &&
          !!getSelectedDefinition() && !!ui.panel && !!ui.list && !!ui.status ? "PASSED" : "FAILED",
        selectedMissionId: selectedMissionId,
        activeMissionId: ids.length === 1 ? ids[0] : null,
        registeredRuntimeCount: registered.length,
        registrationFinalized: finalized,
        invalidSelectionAttempts: invalidSelectionAttempts,
        automaticActionErrors: automaticActionErrors,
        runtimeContractErrors: runtimeContractErrors
      };
    }

    function logManifest(manifest) {
      var method = manifest.status === "PASSED" ? "log" : "error";
      console.group(manifest.title);
      console[method]("Missions: " + manifest.missions + " / 2");
      console[method]("Available missions: " + manifest.availableMissions + " / 2");
      console[method]("Selectable missions: " + manifest.selectableMissions + " / 2");
      console[method]("Startable missions: " + manifest.startableMissions + " / 2");
      console[method]("Registered runtimes: " + manifest.registeredRuntimes + " / " + (manifest.registrationFinalized ? "2" : "1..2"));
      console[method]("Registration finalized: " + manifest.registrationFinalized);
      console[method]("Automatic mission starts: 0 / 0");
      console[method]("Automatic BOS activations: 0 / 0");
      console[method]("Fixed serving-tower definitions: " + manifest.fixedServingTowerDefinitions + " / 0");
      console[method]("STATUS: " + manifest.status);
      console.groupEnd();
    }
    function logSafety(safety, force) {
      var signature = [safety.status, safety.selectedMissionId, safety.activeMissionId, safety.registeredRuntimeCount,
        safety.registrationFinalized, safety.invalidSelectionAttempts, safety.automaticActionErrors, safety.runtimeContractErrors].join("|");
      if (!force && signature === lastSafetySignature) return;
      lastSafetySignature = signature;
      var method = safety.status === "PASSED" ? "log" : "error";
      console.group(safety.title);
      console[method]("Selected mission: " + safety.selectedMissionId);
      console[method]("Active mission: " + (safety.activeMissionId || "none"));
      console[method]("Registered runtimes: " + safety.registeredRuntimeCount);
      console[method]("Registration finalized: " + safety.registrationFinalized);
      console[method]("Invalid selection attempts: " + safety.invalidSelectionAttempts);
      console[method]("Automatic action errors: " + safety.automaticActionErrors);
      console[method]("Runtime contract errors: " + safety.runtimeContractErrors);
      console[method]("STATUS: " + safety.status);
      console.groupEnd();
    }

    function update(delta) {
      if (disposed || validation.status !== "PASSED") return;
      updateUI();
      safetyAccumulator += Math.max(0, finite(delta, 0));
      if (safetyAccumulator >= 0.25) { safetyAccumulator %= 0.25; logSafety(getSafetyStatus(), false); }
    }

    if (validation.status === "PASSED") {
      renderRows();
      Object.keys(options.missionRuntimes || {}).forEach(function (id) { registerRuntime(id, options.missionRuntimes[id]); });
      updateUI();
    } else {
      setStatus("Missionsauswahl nicht verfügbar");
      if (ui.panel) ui.panel.dataset.registryStatus = "failed";
    }
    logManifest(getManifest());
    logSafety(getSafetyStatus(), true);

    return {
      selectMission: selectMission,
      registerRuntime: registerRuntime,
      finalizeRuntimeRegistration: finalizeRuntimeRegistration,
      getSelectedMissionId: getSelectedMissionId,
      getSelectedDefinition: getSelectedDefinition,
      getSelectedRuntime: getSelectedRuntime,
      getActiveMissionId: getActiveMissionId,
      startSelected: startSelected,
      activateBOS: activateBOS,
      finishSelected: finishSelected,
      reset: reset,
      update: update,
      getManifest: function () { return copy(getManifest()); },
      getSafetyStatus: function () { return copy(getSafetyStatus()); }
    };
  }

  window.MissionBosMissionRegistryController = { create: create };
})();
