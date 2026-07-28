/* Mission BOS - Build 010P.4
   Structural validator for the finalized dual-mission registry.
*/
(function () {
  "use strict";

  function add(errors, counts, key, id, detail) {
    counts[key] += 1;
    errors.push({ category: key, id: id || "", detail: detail == null ? null : detail });
  }
  function find(items, id) {
    for (var i = 0; i < (items || []).length; i += 1) if (items[i] && items[i].id === id) return items[i];
    return null;
  }
  function forbidden(value) {
    var count = 0;
    function walk(node) {
      if (!node || typeof node !== "object") return;
      Object.keys(node).forEach(function (key) {
        var k = String(key).toLowerCase();
        if (k === "servingtowerid" || k === "servingcellid" || k === "fixedtowerid" || k === "missiontowerid") count += 1;
        walk(node[key]);
      });
    }
    walk(value);
    return count;
  }
  function result(errors, counts, actual) {
    var status = errors.length ? "FAILED" : "PASSED";
    return {
      title: "MISSION BOS MULTI-MISSION REGISTRY VALIDATION",
      counts: counts,
      actualCounts: actual,
      errors: errors,
      status: status,
      lines: ["MISSION BOS MULTI-MISSION REGISTRY VALIDATION"].concat(Object.keys(counts).map(function (key) {
        return key + ": " + counts[key];
      })).concat(["STATUS: " + status])
    };
  }

  function validate(mission001Plan, mission002Plan, presenterPlan, explorationPlan, networkExplorationPlan, registryPlan) {
    var keys = [
      "sourceDependencyErrors", "sourcePhaseErrors", "policyErrors",
      "missionDefinitionErrors", "mission001CompatibilityErrors",
      "mission002CompatibilityErrors", "dashboardPolicyErrors",
      "runtimeContractErrors", "fixedServingTowerErrors", "expectedCountErrors"
    ];
    var counts = {};
    keys.forEach(function (key) { counts[key] = 0; });
    var errors = [];

    if (!mission001Plan || !mission002Plan || !presenterPlan || !explorationPlan || !networkExplorationPlan || !registryPlan) {
      add(errors, counts, "sourceDependencyErrors", "root", "One or more required plans are missing.");
      return result(errors, counts, {});
    }
    if (registryPlan.buildBase !== "010P.3 PASSED" || String(registryPlan.phase).indexOf("010P.4") < 0) {
      add(errors, counts, "sourcePhaseErrors", "phase", { buildBase: registryPlan.buildBase, phase: registryPlan.phase });
    }

    var policy = registryPlan.policy || {};
    ["fileProtocolRequired", "existingRightDashboardMustRemain", "onlyOneActiveMissionAllowed",
      "missionSelectionOnlyWhileReady", "mission002RuntimeRequiredInThisBuild",
      "mission002MayBeSelectedInThisBuild", "mission002MayBeStartedInThisBuild",
      "stagedRuntimeRegistrationRequired"].forEach(function (key) {
      if (policy[key] !== true) add(errors, counts, "policyErrors", key, policy[key]);
    });
    ["secondDashboardAllowed", "floatingMissionPanelAllowed", "automaticMissionSelectionAllowed",
      "automaticMissionStartAllowed", "automaticMissionFinishAllowed", "automaticBOSActivationAllowed",
      "automaticCameraMovementAllowed", "mission001PlanMayBeModified", "mission001ControllerMayBeModified",
      "mission001StateMachineMayBeModified", "cityGeometryChangesAllowed", "networkAlgorithmChangesAllowed",
      "missionSpecificServingTowerDefinitionsAllowed"].forEach(function (key) {
      if (policy[key] !== false) add(errors, counts, "policyErrors", key, policy[key]);
    });

    var missions = registryPlan.missions || [];
    var m1 = find(missions, "MISSION_001");
    var m2 = find(missions, "MISSION_002");
    if (missions.length !== 2 || !m1 || !m2) add(errors, counts, "missionDefinitionErrors", "missions", missions);
    if (!m1 || m1.status !== "AVAILABLE" || m1.selectable !== true || m1.startable !== true ||
        m1.runtimeKey !== "MISSION_001" || m1.planGlobal !== "MISSION_BOS_MISSION_001_PLAN" ||
        m1.controllerGlobal !== "MissionBosMission001Controller" || m1.incidentReferenceId !== "W14") {
      add(errors, counts, "mission001CompatibilityErrors", "MISSION_001", m1);
    }
    if (!m2 || m2.status !== "AVAILABLE" || m2.statusLabel !== "Bereit" || m2.selectable !== true ||
        m2.startable !== true || m2.runtimeKey !== "MISSION_002" ||
        m2.planGlobal !== "MISSION_BOS_MISSION_002_PLAN" ||
        m2.controllerGlobal !== "MissionBosMission002Controller" || m2.incidentReferenceId !== "E01") {
      add(errors, counts, "mission002CompatibilityErrors", "MISSION_002", m2);
    }
    if (!mission001Plan.stateOrder || mission001Plan.stateOrder.indexOf("OVERLOADED") < 0 ||
        mission001Plan.stateOrder.indexOf("COMPLETED") < 0) {
      add(errors, counts, "mission001CompatibilityErrors", "stateOrder", mission001Plan.stateOrder);
    }
    if ((mission002Plan.references || {}).missionId !== "MISSION_002" ||
        (mission002Plan.registryUpgrade || {}).status !== "AVAILABLE" ||
        (mission002Plan.registryUpgrade || {}).runtimeKey !== "MISSION_002") {
      add(errors, counts, "mission002CompatibilityErrors", "mission002Plan", mission002Plan.registryUpgrade);
    }

    var dashboard = registryPlan.dashboard || {};
    if (dashboard.registryPanelId !== "mission-registry-panel" || dashboard.registryListId !== "mission-registry-list" ||
        dashboard.registryStatusId !== "mission-registry-status" || dashboard.rightDashboardWidthPx !== 390 ||
        dashboard.compactRowsRequired !== true) {
      add(errors, counts, "dashboardPolicyErrors", "dashboard", dashboard);
    }

    var contract = registryPlan.runtimeContract || {};
    var requiredRegistry = [
      "selectMission", "registerRuntime", "finalizeRuntimeRegistration", "getSelectedMissionId",
      "getSelectedDefinition", "getSelectedRuntime", "getActiveMissionId", "startSelected",
      "activateBOS", "finishSelected", "reset", "update", "getManifest", "getSafetyStatus"
    ];
    var requiredMission = [
      "start", "activateBOS", "finishAndReturn", "update", "reset", "getState",
      "getPhaseLabel", "getStageLabel", "getStatusLabel", "getDescription", "getProgress",
      "isActive", "isCompleted", "canStart", "canActivateBOS", "canFinish", "getSafetyStatus"
    ];
    if (!Array.isArray(contract.requiredRegistryMethods) || contract.requiredRegistryMethods.join("|") !== requiredRegistry.join("|") ||
        !Array.isArray(contract.requiredMissionRuntimeMethods) || contract.requiredMissionRuntimeMethods.join("|") !== requiredMission.join("|") ||
        contract.controllerMustNotUpdateMissionRuntime !== true || contract.missionRuntimeRemainsUpdatedByApp !== true) {
      add(errors, counts, "runtimeContractErrors", "contract", contract);
    }

    var fixed = forbidden(missions);
    if (fixed !== 0) add(errors, counts, "fixedServingTowerErrors", "missions", fixed);
    var actual = {
      missions: missions.length,
      availableMissions: missions.filter(function (m) { return m.status === "AVAILABLE"; }).length,
      plannedMissions: missions.filter(function (m) { return m.status === "PLANNED"; }).length,
      selectableMissions: missions.filter(function (m) { return m.selectable === true; }).length,
      startableMissions: missions.filter(function (m) { return m.startable === true; }).length,
      regressionReferenceMissions: missions.filter(function (m) { return m.regressionReference === true; }).length,
      mission002Runtimes: m2 && m2.runtimeKey === "MISSION_002" ? 1 : 0,
      automaticMissionSelections: 0,
      automaticMissionStarts: 0,
      automaticMissionFinishes: 0,
      automaticBOSActivations: 0,
      automaticCameraMovements: 0,
      missionSpecificServingTowerDefinitions: fixed,
      newStandalonePanels: 0
    };
    Object.keys(registryPlan.expectedCounts || {}).forEach(function (key) {
      if (key === "registeredRuntimesAfterFinalization") return;
      if (Number(actual[key]) !== Number(registryPlan.expectedCounts[key])) {
        add(errors, counts, "expectedCountErrors", key, { actual: actual[key], expected: registryPlan.expectedCounts[key] });
      }
    });
    return result(errors, counts, actual);
  }

  function logResult(validation) {
    var method = validation && validation.status === "PASSED" ? "log" : "error";
    console.group(validation.title);
    (validation.lines || []).slice(1).forEach(function (line) { console[method](line); });
    if (validation.errors && validation.errors.length) console.error(validation.errors);
    console.groupEnd();
  }

  window.MissionBosMissionRegistryValidator = { validate: validate, logResult: logResult };
})();
