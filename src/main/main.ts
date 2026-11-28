import { electron } from '../electron-api.js';
import type { BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import Store from 'electron-store';
import log from 'electron-log';
import { createTray, destroyTray, setServerStatus, setServiceUrl, updateTrayMenu, setWebServiceManagerRef, setTrayLanguage } from './tray.js';
import { HagicoServerClient, type ServerStatus } from './server.js';
import { ConfigManager } from './config.js';
import { PCodeWebServiceManager, StartupPhase, type ProcessInfo, type WebServiceConfig } from './web-service-manager.js';
import { createWebServiceStatusPublisher, startWebServiceStatusPoller } from './status-publisher.js';
import { DependencyManager, type DependencyCheckResult, DependencyType } from './dependency-manager.js';
import { MenuManager } from './menu-manager.js';
import { RegionDetector } from './region-detector.js';
import { SystemDiagnosticManager } from './system-diagnostic-manager.js';
import DependencyManagementService from './dependency-management-service.js';
import { PromptResourceResolver } from './prompt-resource-resolver.js';
import { DistributionModeError, VersionManager, type InstalledVersion } from './version-manager.js';
import { VersionUpdateManager } from './version-update-manager.js';
import { PackageSourceConfigManager } from './package-source-config-manager.js';
import { ServiceRegionController } from './service-region-controller.js';
import type { ServiceRegionState } from '../types/service-region.js';
import { OnboardingManager } from './onboarding-manager.js';
import { manifestReader } from './manifest-reader.js';
import { buildStartupFailurePayload } from './startup-failure-payload.js';
import {
  applyElectronSandboxOverride,
  buildElectronSandboxOverrideLogContext,
  ELECTRON_SANDBOX_OVERRIDE_ENV_KEY,
} from './electron-sandbox-override.js';
import {
  applySteamLinuxStartupCompatibility,
  buildSteamLinuxStartupCompatibilityLogContext,
  relaunchSteamLinuxOnHostIfNeeded,
} from './steam-linux-startup-compatibility.js';
import { PromoteImageCache } from './promote-image-cache.js';
import { PROMOTE_DOCUMENT_TIMEOUT_MS, PROMOTE_INDEX_ORIGIN, PromoteManager } from './promote-manager.js';
import {
  openAboutWindow,
  openHagicodeInAppWindow,
  WIZARD_LAST_STEP_ABOUT_POPUP_MARKER_KEY,
} from './hagicode-url.js';
import { isValidServiceUrl, openPreferredInterface } from './interface-opening-preference.js';
import { installWebServicePackageWithAutoSwitch } from './install-web-service-package.js';
import { registerClipboardHandlers, wireDesktopWindowClipboard } from './clipboard-integration.js';
import { exitNonInteractiveProcess } from './non-interactive-exit.js';
import { extractNonInteractiveUserArgs, parseNonInteractiveCommand, runNonInteractiveCommand } from './non-interactive-mode.js';
import { initializePresetServices, getPresetLoader, presetFetchHandler, presetRefreshHandler, presetClearCacheHandler, presetGetProviderHandler, presetGetAllProvidersHandler, presetGetCacheStatsHandler } from '../ipc/handlers/preset-handlers.js';
import {
  registerWindowHandlers,
  registerServerHandlers,
  registerWebServiceHandlers,
  registerLogDirectoryHandlers,
  registerVersionHandlers,
  registerDependencyHandlers,
  registerPackageSourceHandlers,
  registerOnboardingHandlers,
  registerLlmHandlers,
  registerSystemDiagnosticHandlers,
  registerDependencyManagementHandlers,
  registerDebugOptionsHandlers,
  registerRuntimeDataPathHandlers,
  registerPromoteHandlers,
  registerSubscriptionHandlers,
  disposeSubscriptionHandlers,
  registerTurboEngineLicenseHandlers,
  disposeTurboEngineLicenseHandlers,
  registerMsstoreDonationItemHandlers,
  disposeMsstoreDonationItemHandlers,
  registerViewHandlers,
} from './ipc/handlers/index.js';
import { PathManager } from './path-manager.js';
import { DEFAULT_WEB_SERVICE_HOST, DEFAULT_WEB_SERVICE_PORT } from '../types/web-service-network.js';
import type { DistributionMode, DistributionModeState } from '../types/distribution-mode.js';
import { createEmptyVersionUpdateSnapshot } from './state-manager.js';
import type { InstallWebServicePackageOptions } from '../types/version-install.js';
import type { DesktopBootstrapSnapshot } from '../types/bootstrap.js';
import { resolveWindowIconPath } from './window-icon-path.js';
import { getDesktopVersionInfo } from './version-info.js';
import { evaluateDependencyReadiness } from '../shared/npm-managed-packages.js';
import NotificationService from './notifications/notificationService.js';
import type { NotificationParams } from '../shared/api.js';
import {
  EntitlementEvaluator,
  MicrosoftStoreSubscriptionBroker,
  readNativeWindowHandle,
  SubscriptionService,
  TurboEngineEntitlementEvaluator,
  TurboEngineLicenseService,
} from './subscription/index.js';
import {
  resolveTurboEngineDlcProgramOption,
  turboEngineProductConfig,
} from '../types/turboengine-license.js';
import { sponsorPlanProductConfig } from '../types/subscription.js';
import { readPublicTelemetryConfig } from './telemetry/config.js';
import { resolveInstallIdDetailed } from './telemetry/identity.js';
import { TelemetryManager } from './telemetry/telemetry-manager.js';
import { createRunState, type RunState, type RunStateStore } from './telemetry/run-state.js';
import { createErrorReporter, mapElectronGoneReason } from './telemetry/error-reporter.js';
import { createExitSequence } from './telemetry/exit-sequence.js';
import { startHeartbeat, type HeartbeatHandle } from './telemetry/heartbeat.js';
import { withMainViewDuration } from './telemetry/main-view-timing.js';
import {
  classifyMissingStartDependencies,
  runOnboardingStartService,
  type WebServiceStartDependencyMissing,
} from './telemetry/start-funnel.js';
import type { TelemetryDimensions } from './telemetry/types.js';
import type { DesktopLanguageCode } from '../shared/desktop-languages.js';
import { resolveEffectiveServiceRegion } from '../shared/service-region.js';
import {
  executeWindowsStorePurchaseAddon,
  resolveWindowsStorePurchaseAddonPath,
} from './subscription/windows-store-purchase-addon.js';
import {
  MSSTORE_DONATION_TIP_PRODUCT_IDS,
  type MsstoreDonationTipProductId,
} from '../types/msstore-donation-item.js';

const { app, BrowserWindow: ElectronBrowserWindow, ipcMain, nativeImage, screen, shell } = electron;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_RENDERER_HOST = '127.0.0.1';
const DEV_RENDERER_PORT = 36598;
const DEV_RENDERER_URL = `http://${DEV_RENDERER_HOST}:${DEV_RENDERER_PORT}`;
const MANAGED_SERVICE_STATUS_POLL_INTERVAL_MS = 5000;
const SUBSCRIPTION_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const TURBOENGINE_LICENSE_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const SUBSCRIPTION_FEATURE_ARG = '--desktop-subscription-enabled=1';
const TURBOENGINE_LICENSE_FEATURE_ARG = '--desktop-turboengine-license-enabled=1';
const SUBSCRIPTION_PURCHASE_SMOKE_TEST_ARG = '--desktop-subscription-purchase-smoke-test=1';

function findRuntimeArgValue(prefix: string): string | null {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  const value = match?.slice(prefix.length).trim();
  return value ? value : null;
}

const nonInteractiveIntegrationMode = process.env.HAGICODE_NON_INTERACTIVE_INTEGRATION === '1'
  || process.argv.includes('--hagicode-non-interactive-integration');
const nonInteractiveDiagnosticLogPath = findRuntimeArgValue('--hagicode-non-interactive-log-path=')
  ?? process.env.HAGICODE_NON_INTERACTIVE_LOG_PATH?.trim()
  ?? null;

function writeNonInteractiveDiagnostic(message: string, payload?: unknown): void {
  if (!nonInteractiveDiagnosticLogPath) {
    return;
  }

  try {
    fsSync.mkdirSync(path.dirname(nonInteractiveDiagnosticLogPath), { recursive: true });
    const suffix = payload === undefined ? '' : ` ${JSON.stringify(payload)}`;
    fsSync.appendFileSync(
      nonInteractiveDiagnosticLogPath,
      `${new Date().toISOString()} ${message}${suffix}\n`,
      'utf8',
    );
  } catch {
    // Best-effort diagnostics only.
  }
}

const nonInteractiveUserArgs = extractNonInteractiveUserArgs(process.argv);
const nonInteractiveParseResult = parseNonInteractiveCommand(process.argv);
const nonInteractiveUserDataDir = findRuntimeArgValue('--hagicode-user-data-dir=')
  ?? process.env.HAGICODE_DESKTOP_USER_DATA_DIR?.trim()
  ?? null;

if (nonInteractiveIntegrationMode) {
  const diagnostic = nonInteractiveParseResult.handled
    ? {
      argv: process.argv,
      extractedUserArgs: nonInteractiveUserArgs,
      handled: true,
      ok: nonInteractiveParseResult.ok,
      userArgs: nonInteractiveParseResult.userArgs,
      error: nonInteractiveParseResult.ok ? null : nonInteractiveParseResult.error,
    }
    : {
      argv: process.argv,
      extractedUserArgs: nonInteractiveUserArgs,
      handled: false,
      reason: nonInteractiveParseResult.reason,
    };
  console.log('[App] Non-interactive integration argv diagnostic', JSON.stringify(diagnostic));
  writeNonInteractiveDiagnostic('[App] Non-interactive integration argv diagnostic', diagnostic);
}

if (nonInteractiveParseResult.handled && nonInteractiveUserDataDir) {
  app.setPath('userData', path.resolve(nonInteractiveUserDataDir));
  app.setAppLogsPath(path.resolve(nonInteractiveUserDataDir, 'logs'));
}

const steamLinuxHostRelaunchResult = relaunchSteamLinuxOnHostIfNeeded({
  argv: process.argv,
  cwd: process.cwd(),
  env: process.env,
  execPath: process.execPath,
});

if (steamLinuxHostRelaunchResult.handled) {
  const exitCode = steamLinuxHostRelaunchResult.status ?? 0;
  console.info('[StartupCompatibility] Steam Linux host relaunch completed', steamLinuxHostRelaunchResult);
  app.exit(exitCode);
  process.exit(exitCode);
} else if (steamLinuxHostRelaunchResult.attempted) {
  console.warn('[StartupCompatibility] Steam Linux host relaunch failed; continuing in current runtime', steamLinuxHostRelaunchResult);
}

const electronSandboxOverrideDecision = applyElectronSandboxOverride(app, {
  env: process.env,
});
const steamLinuxStartupCompatibilityDecision = applySteamLinuxStartupCompatibility(app, {
  env: process.env,
});

if (electronSandboxOverrideDecision.enabled) {
  log.warn(
    `[ElectronSandboxOverride] ${ELECTRON_SANDBOX_OVERRIDE_ENV_KEY} disabled Electron sandboxing`,
    buildElectronSandboxOverrideLogContext(electronSandboxOverrideDecision),
  );
} else {
  log.info(
    '[ElectronSandboxOverride] Electron sandbox override skipped',
    buildElectronSandboxOverrideLogContext(electronSandboxOverrideDecision),
  );
}

if (steamLinuxStartupCompatibilityDecision.compatibilityEnabled) {
  log.warn(
    '[StartupCompatibility] Steam Linux compatibility mode enabled',
    buildSteamLinuxStartupCompatibilityLogContext(steamLinuxStartupCompatibilityDecision),
  );
} else {
  log.info(
    '[StartupCompatibility] Steam Linux compatibility mode skipped',
    buildSteamLinuxStartupCompatibilityLogContext(steamLinuxStartupCompatibilityDecision),
  );
}

// Buffers up to five reports raised before telemetry exists; attached in whenReady.
const appErrorReporter = createErrorReporter();

process.on('uncaughtException', (error: Error) => {
  log.error('[App] Uncaught exception during startup/runtime:', {
    error,
    electronSandboxOverride: buildElectronSandboxOverrideLogContext(electronSandboxOverrideDecision),
    steamLinuxStartupCompatibility: buildSteamLinuxStartupCompatibilityLogContext(steamLinuxStartupCompatibilityDecision),
  });
  try {
    appErrorReporter.report('main_uncaught');
  } catch {
    /* a reporter fault must not raise a second uncaught exception */
  }
});

process.on('unhandledRejection', (reason: unknown) => {
  log.error('[App] Unhandled rejection during startup/runtime:', {
    reason,
    electronSandboxOverride: buildElectronSandboxOverrideLogContext(electronSandboxOverrideDecision),
  });
  try {
    appErrorReporter.report('main_rejection');
  } catch {
    /* a reporter fault must not raise a second uncaught exception */
  }
});

// Electron gone events report only the closed reason; the process type and name are never sent.
app.on('render-process-gone', (_event, _webContents, details) => {
  const reason = mapElectronGoneReason(details?.reason);
  if (reason) appErrorReporter.report('renderer_gone', reason);
});

app.on('child-process-gone', (_event, details) => {
  const reason = mapElectronGoneReason(details?.reason);
  if (reason) appErrorReporter.report('child_gone', reason);
});

/**
 * Single Instance Lock
 *
 * Prevent multiple instances of the application from running simultaneously.
 * When a second instance is launched, it exits immediately and focuses the
 * existing instance's main window.
 */
const gotSingleInstanceLock = nonInteractiveParseResult.handled
  ? true
  : app.requestSingleInstanceLock();

if (nonInteractiveParseResult.handled) {
  log.info('[App] Non-interactive command detected before single-instance and UI startup');
  writeNonInteractiveDiagnostic('[App] Non-interactive command detected before single-instance and UI startup');
} else if (!gotSingleInstanceLock) {
  log.info('[App] Single instance lock failed - another instance is already running');
  app.quit();
} else {
  log.info('[App] Single instance lock acquired successfully');
}

/**
 * Path helper for production builds with asar packaging.
 *
 * In development: __dirname = 'dist/main'
 * In production (asar): __dirname = 'app.asar/dist/main'
 *
 * This helper correctly resolves paths to the dist directory root
 * regardless of whether the app is running in development or production.
 */
function getDistRootPath(): string {
  // In production, we need to go up from 'dist/main' to 'dist'
  // __dirname will be 'app.asar/dist/main' in asar or 'dist/main' in dev
  // Going up two levels gets us to 'dist' or 'app.asar/dist'
  return path.resolve(__dirname, '..');
}

/**
 * Get the application root path (where resources folder is located).
 *
 * In development: returns project root
 * In production (asar): returns app.asar root
 */
function getAppRootPath(): string {
  // __dirname is either 'dist/main' (dev) or 'app.asar/dist/main' (prod)
  // Going up three levels from 'dist/main' gets us to project root
  // Going up three levels from 'app.asar/dist/main' gets us to app.asar root
  return path.resolve(__dirname, '..', '..');
}

function loadWindowIcon(appRootPath: string): { icon: Electron.NativeImage | undefined; iconPath: string } {
  const iconPath = resolveWindowIconPath({
    appRootPath,
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
  });
  const icon = nativeImage.createFromPath(iconPath);

  if (icon.isEmpty()) {
    console.warn('[Hagicode] Window icon could not be loaded:', iconPath);
    return { icon: undefined, iconPath };
  }

  return { icon, iconPath };
}

let mainWindow: BrowserWindow | null = null;
let serverClient: HagicoServerClient | null = null;
let configManager: ConfigManager;
let webServiceManager: PCodeWebServiceManager | null = null;
let dependencyManager: DependencyManager | null = null;
let versionManager: VersionManager | null = null;
let versionUpdateManager: VersionUpdateManager | null = null;
let packageSourceConfigManager: PackageSourceConfigManager | null = null;
let stopWebServiceStatusPollingLoop: (() => void) | null = null;
let menuManager: MenuManager | null = null;
let regionDetector: RegionDetector | null = null;
let serviceRegionController: ServiceRegionController | null = null;
let systemDiagnosticManager: SystemDiagnosticManager | null = null;
let dependencyManagementService: DependencyManagementService | null = null;
let promptResourceResolver: PromptResourceResolver | null = null;
let onboardingManager: OnboardingManager | null = null;
let pathManager: PathManager | null = null;
let aboutWindow: BrowserWindow | null = null;
let bootstrapSnapshotCache: DesktopBootstrapSnapshot | null = null;
let bootstrapSnapshotPromise: Promise<DesktopBootstrapSnapshot> | null = null;
let subscriptionService: SubscriptionService | null = null;
let subscriptionSyncInterval: NodeJS.Timeout | null = null;
let turboEngineLicenseService: TurboEngineLicenseService | null = null;
let msstoreDonationPurchaseService: SubscriptionService | null = null;
let turboEngineLicenseSyncInterval: NodeJS.Timeout | null = null;
let turboEngineBackendSyncInFlight: Promise<void> | null = null;
let subscriptionFeatureEnabled = false;
let turboEngineLicenseFeatureEnabled = false;
let msstoreDonationItemFeatureEnabled = false;
let telemetryManager: TelemetryManager | null = null;
const telemetrySessionStartedAt = Date.now();
/** Set only in the instance that holds the single-instance lock and has telemetry enabled. */
let telemetryLifecycle: { runState: RunState } | null = null;
let telemetryHeartbeat: HeartbeatHandle | null = null;

function resolveTelemetryDimensions(): Partial<TelemetryDimensions> {
  try {
    return {
      distribution: getDistributionMode(),
      serviceRegion: resolveEffectiveServiceRegion(
        configManager?.getServiceRegionPreference(),
        versionManager?.getCurrentSourceConfig() ?? null,
      ),
      language: configManager?.getCurrentLanguage() as DesktopLanguageCode | undefined,
    };
  } catch {
    return {};
  }
}

function createRunStateStore(): RunStateStore | null {
  const store = configManager?.getStore() as unknown as Store<Record<string, unknown>> | undefined;
  if (!store) return null;
  return {
    get: (key) => store.get(key) as never,
    set: (key, value) => store.set(key, value),
    delete: (key) => store.delete(key),
  };
}

/** Classifies the previous exit, sends `app_started`, `app_upgraded`, and starts the heartbeat. */
async function startTelemetryLifecycle(installIdCreated: boolean): Promise<void> {
  const manager = telemetryManager;
  const store = createRunStateStore();
  if (!manager || !store) return;
  const runState = createRunState(store);
  const launch = runState.beginLaunch({ installIdCreated });
  telemetryLifecycle = { runState };
  const sampling = manager.getSampling();
  await manager.track('app_started', {
    source: 'main_process',
    kind: 'startup',
    previousExit: launch.previousExit,
    sampled: sampling.sampled,
    sampleRate: sampling.sampleRate,
    ...(launch.daysSinceFirstLaunch !== undefined ? { daysSinceFirstLaunch: launch.daysSinceFirstLaunch } : {}),
  });
  const upgrade = runState.detectUpgrade(app.getVersion());
  if (upgrade) await manager.track('app_upgraded', { previousVersion: upgrade.previousVersion });
  telemetryHeartbeat = startHeartbeat({
    track: (duration) => {
      void telemetryManager?.track('app_heartbeat', { duration });
    },
  });
}

/** Sends `first_service_started` once per installation, from the main process success sites. */
function reportFirstServiceStarted(): void {
  const payload = telemetryLifecycle?.runState.recordFirstServiceStarted();
  if (payload) void telemetryManager?.track('first_service_started', payload);
}
let subscriptionPurchaseSmokeTestStarted = false;
let lastAppliedTurboEngineDlcProgramOptionSignature = 'null|';
const notificationService = new NotificationService({
  getMainWindow: () => mainWindow,
  activateMainWindow,
  openExternal: async (url: string) => {
    await shell.openExternal(url, { activate: true });
  },
});

export function activateMainWindow(reason: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    log.warn('[WindowActivation] Main window is unavailable', { reason });
    return;
  }

  try {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }

    mainWindow.setSkipTaskbar(false);
    mainWindow.show();
    mainWindow.moveTop();
    mainWindow.focus();

    log.info('[WindowActivation] Main window activation requested', {
      reason,
      visible: mainWindow.isVisible(),
      minimized: mainWindow.isMinimized(),
      focused: mainWindow.isFocused(),
      bounds: mainWindow.getBounds(),
    });
  } catch (error) {
    log.error('[WindowActivation] Failed to activate main window', { reason, error });
  }
}

function buildBootstrapSnapshot(input: {
  status: DesktopBootstrapSnapshot['status'];
  stage: DesktopBootstrapSnapshot['stage'];
  summary: string;
  details?: string;
  dataDirectory: DesktopBootstrapSnapshot['dataDirectory'];
  diagnostics?: DesktopBootstrapSnapshot['diagnostics'];
}): DesktopBootstrapSnapshot {
  return {
    status: input.status,
    stage: input.stage,
    summary: input.summary,
    details: input.details,
    dataDirectory: input.dataDirectory,
    diagnostics: input.diagnostics ?? [],
    recovery: {
      canRetry: true,
      canOpenDesktopLogs: true,
    },
    generatedAt: new Date().toISOString(),
  };
}

function createBootstrapErrorSnapshot(
  summary: string,
  details?: string,
): DesktopBootstrapSnapshot {
  return buildBootstrapSnapshot({
    status: 'error',
    stage: 'data-directory-ready',
    summary,
    details,
    dataDirectory: null,
  });
}

async function resolveBootstrapSnapshot(forceRefresh: boolean = false): Promise<DesktopBootstrapSnapshot> {
  if (!forceRefresh && bootstrapSnapshotCache) {
    return bootstrapSnapshotCache;
  }

  if (!forceRefresh && bootstrapSnapshotPromise) {
    return bootstrapSnapshotPromise;
  }

  bootstrapSnapshotPromise = (async () => {
    if (!pathManager || !configManager) {
      return createBootstrapErrorSnapshot(
        'bootstrap dependencies are not initialized',
        'PathManager or ConfigManager is unavailable during Desktop startup.',
      );
    }

    const defaultPath = pathManager.getDefaultDataDirectory();
    const preparation = await pathManager.prepareDataDirectoryForBootstrap(defaultPath, {
      source: 'default',
      requestedPath: defaultPath,
      defaultPath,
    });

    if (!preparation.isReady) {
      return buildBootstrapSnapshot({
        status: 'error',
        stage: 'data-directory-ready',
        summary: 'data directory initialization failed',
        details: preparation.validation.message,
        dataDirectory: preparation.context,
        diagnostics: preparation.diagnostic ? [preparation.diagnostic] : [],
      });
    }

    try {
      pathManager.applyDataDirectoryPath(preparation.context.normalizedPath);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      log.error('[Bootstrap] Failed to apply prepared data directory', {
        path: preparation.context.normalizedPath,
        error,
      });

      return buildBootstrapSnapshot({
        status: 'error',
        stage: 'data-directory-ready',
        summary: 'failed to apply resolved data directory',
        details: detail,
        dataDirectory: preparation.context,
        diagnostics: [
          {
            code: 'apply-failed',
            operation: 'apply',
            summary: 'failed to apply resolved data directory',
            detail,
            requestedPath: preparation.context.requestedPath,
            normalizedPath: preparation.context.normalizedPath,
            fallbackUsed: preparation.context.fallbackUsed,
            fallbackPath: preparation.context.usingDefault
              ? preparation.context.normalizedPath
              : preparation.context.defaultPath,
          },
        ],
      });
    }

    return buildBootstrapSnapshot({
      status: 'ready',
      stage: 'data-directory-ready',
      summary: 'bootstrap ready',
      details: `Desktop data directory ready at ${preparation.context.normalizedPath}.`,
      dataDirectory: preparation.context,
      diagnostics: preparation.diagnostic ? [preparation.diagnostic] : [],
    });
  })();

  try {
    bootstrapSnapshotCache = await bootstrapSnapshotPromise;
    return bootstrapSnapshotCache;
  } finally {
    bootstrapSnapshotPromise = null;
  }
}

function getDistributionMode(): DistributionMode {
  return versionManager?.getDistributionMode() ?? 'normal';
}

function getDistributionModeState(): DistributionModeState {
  return versionManager?.getDistributionModeState() ?? {
    mode: 'normal',
    fusionMode: false,
    steamMode: false,
    winStoreMode: false,
    activeRuntime: null,
    metadata: null,
  };
}

function isFusionDistributionMode(): boolean {
  return versionManager?.isFusionMode() ?? false;
}

async function applyActiveRuntimeToWebServiceManager(): Promise<InstalledVersion | null> {
  if (!versionManager || !webServiceManager) {
    return null;
  }

  const activeVersion = await versionManager.getActiveVersion();
  const runtimeDescriptor = await versionManager.getActiveRuntimeDescriptor();

  if (!activeVersion || !runtimeDescriptor) {
    webServiceManager.clearActiveVersion();
    webServiceManager.setEntryPoint(null);
    return null;
  }

  webServiceManager.setActiveRuntime(runtimeDescriptor);

  const manifest = await manifestReader.readManifest(runtimeDescriptor.rootPath);
  if (manifest) {
    webServiceManager.setEntryPoint(manifestReader.parseEntryPoint(manifest));
  } else {
    log.warn('[Main] No manifest found for active runtime:', runtimeDescriptor.rootPath);
    webServiceManager.setEntryPoint(null);
  }

  return activeVersion;
}

function buildDependencyReadinessFailureMessage(): string {
  return 'Desktop managed dependencies are not ready. Open Dependency Management and repair the required packages before starting the service.';
}

async function validateRequiredManagedDependenciesForWebServiceStart(): Promise<{
  ok: boolean;
  details?: string;
  missing?: WebServiceStartDependencyMissing;
}> {
  if (!dependencyManagementService) {
    return {
      ok: false,
      details: 'Desktop managed dependency service is not initialized yet. Restart Desktop and try again.',
      missing: classifyMissingStartDependencies({ reason: 'service-uninitialized' }),
    };
  }

  const snapshot = await dependencyManagementService.getSnapshot();
  const readiness = evaluateDependencyReadiness(snapshot, []);

  if (!readiness.environmentAvailable) {
    return {
      ok: false,
      details: snapshot.environment.error ?? buildDependencyReadinessFailureMessage(),
      // The readiness environment is the Node/npm toolchain (nodeRuntimeRoot, nodeVersion).
      missing: classifyMissingStartDependencies({ reason: 'environment-unavailable' }),
    };
  }

  if (!readiness.requirementsAvailable) {
    // Required tools cannot be checked without the Server package metadata. Agent CLIs never reach this check.
    const metadataReason = readiness.blockingReasons.find((item) => item.code === 'server-metadata-unavailable');
    return {
      ok: false,
      details: `${metadataReason?.message ?? 'Server package metadata unreadable'}. Install or update the Server package, then try again.`,
      missing: classifyMissingStartDependencies({
        reason: 'required-packages',
        unsatisfiedCount: readiness.requiredPackages.length,
      }),
    };
  }

  if (readiness.requiredReady) {
    return { ok: true };
  }

  const unsatisfiedRequiredPackages = readiness.requiredPackages.filter((item) => (
    item.status !== 'installed' || !item.versionSatisfied
  ));
  const packageDetails = unsatisfiedRequiredPackages.map((item) => {
    if (item.status !== 'installed') {
      return `${item.definition.displayName} is ${item.status}`;
    }

    const installedVersion = item.installedVersion ?? 'unknown';
    const requiredVersionRange = item.requiredVersionRange ?? item.installSpec;
    return `${item.definition.displayName} ${installedVersion} does not satisfy ${requiredVersionRange}`;
  });

  return {
    ok: false,
    details: packageDetails.length > 0
      ? `${buildDependencyReadinessFailureMessage()} ${packageDetails.join('; ')}.`
      : buildDependencyReadinessFailureMessage(),
    // Required managed npm packages are CLI tools; no category is inferred from message text.
    missing: classifyMissingStartDependencies({
      reason: 'required-packages',
      unsatisfiedCount: unsatisfiedRequiredPackages.length,
    }),
  };
}

function emitWebServiceStartupPhase(phase: StartupPhase, message?: string): void {
  if (webServiceManager) {
    webServiceManager.syncExternalStartupPhase(phase, message);
    return;
  }

  mainWindow?.webContents.send('web-service-startup-phase', {
    phase,
    message,
    timestamp: Date.now(),
  });
}

function createWindow(): void {
  console.log('[Hagicode] Creating window...');

  // Determine the correct preload path using getDistRootPath helper
  const distRoot = getDistRootPath();
  const appRoot = getAppRootPath();
  const preloadPath = path.join(distRoot, 'preload', 'index.mjs');
  const { icon, iconPath } = loadWindowIcon(appRoot);
  const bootstrapSnapshotArg = bootstrapSnapshotCache
    ? `--desktop-bootstrap-snapshot=${encodeURIComponent(JSON.stringify(bootstrapSnapshotCache))}`
    : null;
  const additionalArguments = [
    bootstrapSnapshotArg,
    subscriptionFeatureEnabled ? SUBSCRIPTION_FEATURE_ARG : null,
    turboEngineLicenseFeatureEnabled ? TURBOENGINE_LICENSE_FEATURE_ARG : null,
  ].filter((value): value is string => Boolean(value));

  console.log('[Hagicode] Using preload path:', preloadPath);
  console.log('[Hagicode] Dist root path:', distRoot);
  console.log('[Hagicode] App root path:', appRoot);
  console.log('[Hagicode] Icon path:', iconPath);
  console.log('[Hagicode] __dirname:', __dirname);

  // Create the window at the work-area size so the renderer lays out at its final width from the
  // first frame (the sidebar auto-collapses below 1024px, so an 800x600 default would flash a
  // collapsed layout before the window is maximized).
  const { x, y, width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;

  mainWindow = new ElectronBrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: 800,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: preloadPath,
      additionalArguments,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: !app.isPackaged,
    },
  });
  wireDesktopWindowClipboard(mainWindow);

  // Set global reference for IPC communication
  (global as any).mainWindow = mainWindow;

  // Log for debugging
  console.log('[Hagicode] Window created');

  if (process.env.NODE_ENV === 'development') {
    console.log(`[Hagicode] Loading dev server at ${DEV_RENDERER_URL}`);
    mainWindow.loadURL(DEV_RENDERER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    // In production, load from the correct renderer path
    // The renderer is at dist/renderer/index.html
    const htmlPath = path.join(distRoot, 'renderer', 'index.html');
    console.log('[Hagicode] Loading production build from:', htmlPath);
    console.log('[Hagicode] Resolved absolute path:', path.resolve(htmlPath));

    // Verify file exists for debugging
    fs.access(htmlPath)
      .then(() => console.log('[Hagicode] HTML file verified to exist'))
      .catch((err) => console.error('[Hagicode] HTML file not found:', err));

    mainWindow.loadFile(htmlPath);
  }

  mainWindow.once('ready-to-show', () => {
    console.log('[Hagicode] Window ready to show');
    // Maximize before the first show so the user never sees an intermediate windowed state.
    mainWindow?.maximize();
    activateMainWindow('ready-to-show');
  });

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('[Hagicode] Page loaded successfully');
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('[Hagicode] Failed to load:', errorCode, errorDescription);
  });

  mainWindow.on('close', (event) => {
    // Close to tray instead of quitting
    if (process.platform !== 'darwin') {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    console.log('[Hagicode] Window closed');
    mainWindow = null;
  });
}

function initializeSubscriptionService(): void {
  if (!subscriptionFeatureEnabled || subscriptionService) {
    return;
  }

  subscriptionService = new SubscriptionService({
    broker: new MicrosoftStoreSubscriptionBroker({
      windowHandle: mainWindow?.getNativeWindowHandle() ?? null,
    }),
    entitlementEvaluator: new EntitlementEvaluator(),
  });

  registerSubscriptionHandlers({
    subscriptionService,
    getWindows: () => ElectronBrowserWindow.getAllWindows(),
  });
  log.info('[App] Subscription service and IPC handlers registered for Microsoft Store runtime');
}

function initializeTurboEngineLicenseService(): void {
  if (!turboEngineLicenseFeatureEnabled || turboEngineLicenseService) {
    return;
  }

  turboEngineLicenseService = new TurboEngineLicenseService({
    broker: new MicrosoftStoreSubscriptionBroker({
      windowHandle: mainWindow?.getNativeWindowHandle() ?? null,
      productConfig: turboEngineProductConfig,
    }),
    entitlementEvaluator: new TurboEngineEntitlementEvaluator(),
  });

  registerTurboEngineLicenseHandlers({
    turboEngineLicenseService,
    getWindows: () => ElectronBrowserWindow.getAllWindows(),
  });
  turboEngineLicenseService.onDidChange(() => {
    scheduleTurboEngineBackendSync('license-changed');
  });
  log.info('[App] TurboEngine license service and IPC handlers registered for Microsoft Store runtime');
}

function createMsstoreDonationProductConfig(productId: MsstoreDonationTipProductId) {
  return {
    ...sponsorPlanProductConfig,
    key: `msstore-donation-item:${productId}`,
    storeId: productId,
    productId,
    productName: 'MS Store Donation Item',
    purchaseLabel: 'MS Store donation item',
    statusLabel: 'MS Store donation item status',
    // Tips are Store consumable add-ons, not Durable/Subscription.
    licenseKind: 'consumable' as const,
    entitlementNames: [] as typeof sponsorPlanProductConfig.entitlementNames,
  };
}

function createMsstoreDonationPurchaseService(productId: MsstoreDonationTipProductId): SubscriptionService {
  return new SubscriptionService({
    broker: new MicrosoftStoreSubscriptionBroker({
      windowHandle: mainWindow?.getNativeWindowHandle() ?? null,
      productConfig: createMsstoreDonationProductConfig(productId),
    }),
    entitlementEvaluator: new EntitlementEvaluator(),
    productConfig: createMsstoreDonationProductConfig(productId),
  });
}

async function purchaseMsstoreDonationItemByProductId(
  productId: MsstoreDonationTipProductId,
): Promise<{ outcome: Awaited<ReturnType<SubscriptionService['purchase']>>['outcome'] }> {
  // Direct Store requestPurchase for consumable tips — avoid SubscriptionService productKey/logging
  // and Durable ownership semantics that stick already-purchased until consumable fulfillment.
  const modulePath = resolveWindowsStorePurchaseAddonPath();
  if (!modulePath) {
    return {
      outcome: 'not-supported',
    };
  }

  const result = await executeWindowsStorePurchaseAddon({
    modulePath,
    storeId: productId,
    ownerWindowHandle: readNativeWindowHandle(mainWindow?.getNativeWindowHandle() ?? null),
  });

  log.info('[MsstoreDonationItem] Store purchase completed.', {
    productId,
    outcome: result.outcome,
    errorCode: result.errorCode,
    errorMessage: result.errorMessage,
  });

  return { outcome: result.outcome };
}

function initializeMsstoreDonationItemService(): void {
  if (!msstoreDonationItemFeatureEnabled || msstoreDonationPurchaseService || !configManager) {
    return;
  }

  // Keep a default Coffee-backed service for dispose/cleanup parity with prior wiring.
  msstoreDonationPurchaseService = createMsstoreDonationPurchaseService(MSSTORE_DONATION_TIP_PRODUCT_IDS.coffee);

  registerMsstoreDonationItemHandlers({
    configManager,
    purchaseDonation: (productId) => purchaseMsstoreDonationItemByProductId(productId),
    canDismiss: () => subscriptionService?.getCurrentSnapshot().status === 'active',
    getWindows: () => ElectronBrowserWindow.getAllWindows(),
  });
  log.info('[App] MS Store donation item service and IPC handlers registered for Microsoft Store runtime', {
    tipProductIds: MSSTORE_DONATION_TIP_PRODUCT_IDS,
  });
}

function getTurboEngineDlcProgramOptionSignature(): string {
  const option = resolveTurboEngineDlcProgramOption(turboEngineLicenseService?.getCurrentSnapshot() ?? null);
  return `${option.enabled === null ? 'null' : String(option.enabled)}|${option.source ?? ''}`;
}

function scheduleTurboEngineBackendSync(reason: string): void {
  if (turboEngineBackendSyncInFlight) {
    return;
  }

  turboEngineBackendSyncInFlight = syncTurboEngineBackendState(reason)
    .catch((error) => {
      log.warn('[App] TurboEngine backend env sync failed.', {
        reason,
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
    })
    .finally(() => {
      turboEngineBackendSyncInFlight = null;
    });
}

async function syncTurboEngineBackendState(reason: string): Promise<void> {
  const nextSignature = getTurboEngineDlcProgramOptionSignature();
  if (nextSignature === lastAppliedTurboEngineDlcProgramOptionSignature) {
    return;
  }

  if (!webServiceManager) {
    lastAppliedTurboEngineDlcProgramOptionSignature = nextSignature;
    return;
  }

  const status = await webServiceManager.getStatus();
  if (status.status === 'starting') {
    log.info('[App] TurboEngine backend env sync deferred until managed backend leaves starting state.', {
      reason,
      status: status.status,
      turboEngineDlcProgramOptionSignature: nextSignature,
    });
    setTimeout(() => {
      scheduleTurboEngineBackendSync(`${reason}-after-startup`);
    }, 1500);
    return;
  }

  if (status.status !== 'running') {
    lastAppliedTurboEngineDlcProgramOptionSignature = nextSignature;
    log.info('[App] TurboEngine backend env sync skipped because managed backend is not running.', {
      reason,
      status: status.status,
      turboEngineDlcProgramOptionSignature: nextSignature,
    });
    return;
  }

  log.info('[App] Restarting managed backend to apply updated TurboEngine DLC env state.', {
    reason,
    turboEngineDlcProgramOptionSignature: nextSignature,
  });

  const restartResult = await webServiceManager.restart();
  if (restartResult.success) {
    lastAppliedTurboEngineDlcProgramOptionSignature = nextSignature;
    log.info('[App] Managed backend restarted after TurboEngine DLC env state changed.', {
      reason,
      turboEngineDlcProgramOptionSignature: nextSignature,
    });
    return;
  }

  log.warn('[App] Managed backend restart failed after TurboEngine DLC env state changed.', {
    reason,
    turboEngineDlcProgramOptionSignature: nextSignature,
    errorMessage: restartResult.parsedResult.errorMessage ?? restartResult.resultSession.errorMessage ?? null,
  });
}

function triggerStartupStoreLicenseRefresh(): void {
  if (subscriptionFeatureEnabled && subscriptionService) {
    void subscriptionService.refreshOnStartup().catch((error) => {
      log.warn('[App] Subscription startup refresh failed.', {
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
    });
  }

  if (turboEngineLicenseFeatureEnabled && turboEngineLicenseService) {
    void turboEngineLicenseService.verifyOnStartup().catch((error) => {
      log.warn('[App] TurboEngine startup refresh failed.', {
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
    });
  }
}

function scheduleSubscriptionPurchaseSmokeTest(): void {
  if (
    !process.argv.includes(SUBSCRIPTION_PURCHASE_SMOKE_TEST_ARG)
    || !subscriptionFeatureEnabled
    || !subscriptionService
    || subscriptionPurchaseSmokeTestStarted
  ) {
    return;
  }

  subscriptionPurchaseSmokeTestStarted = true;
  setTimeout(() => {
    if (!subscriptionService) {
      return;
    }

    log.info('[SubscriptionSmokeTest] Starting packaged purchase smoke test.');
    void subscriptionService.purchase()
      .then((result) => {
        log.info('[SubscriptionSmokeTest] Packaged purchase smoke test completed.', {
          outcome: result.outcome,
          message: result.message,
          snapshotAvailability: result.snapshot.availability,
          snapshotStatus: result.snapshot.status,
          diagnostics: result.snapshot.diagnostics.map((diagnostic) => diagnostic.code),
        });
      })
      .catch((error) => {
        log.error('[SubscriptionSmokeTest] Packaged purchase smoke test failed.', error);
      });
  }, 1500);
}

function createManagedChildWindow(): BrowserWindow {
  const distRoot = getDistRootPath();
  const appRoot = getAppRootPath();
  const preloadPath = path.join(distRoot, 'preload', 'index.mjs');
  const { icon } = loadWindowIcon(appRoot);

  const childWindow = new ElectronBrowserWindow({
    minWidth: 800,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: !app.isPackaged,
    },
  });

  wireDesktopWindowClipboard(childWindow);
  return childWindow;
}

function createAboutPopupWindow(): BrowserWindow {
  const distRoot = getDistRootPath();
  const appRoot = getAppRootPath();
  const preloadPath = path.join(distRoot, 'preload', 'index.mjs');
  const { icon } = loadWindowIcon(appRoot);

  const childWindow = new ElectronBrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 860,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    parent: mainWindow ?? undefined,
    modal: false,
    icon,
    title: 'HagiCode About',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: !app.isPackaged,
    },
  });

  wireDesktopWindowClipboard(childWindow);
  return childWindow;
}

function hasShownAboutPopupMarker(): boolean {
  if (!configManager) {
    return false;
  }

  const marker = (configManager.getStore() as unknown as Store<Record<string, unknown>>)
    .get(WIZARD_LAST_STEP_ABOUT_POPUP_MARKER_KEY);

  return Boolean(marker);
}

function markAboutPopupShown(shownAt: number): void {
  if (!configManager) {
    return;
  }

  (configManager.getStore() as unknown as Store<Record<string, unknown>>).set(
    WIZARD_LAST_STEP_ABOUT_POPUP_MARKER_KEY,
    { shownAt },
  );
}

// IPC handlers
ipcMain.handle('app-version', () => {
  return app.getVersion();
});

ipcMain.handle('version-info', () => {
  return getDesktopVersionInfo();
});

ipcMain.handle('get-distribution-mode', () => {
  return getDistributionMode();
});

ipcMain.handle('get-distribution-mode-state', () => {
  return getDistributionModeState();
});

ipcMain.handle('get-msstore-rating-prompt-state', () => {
  if (!configManager) {
    return {};
  }
  return configManager.getMsstoreRatingPromptState();
});

ipcMain.handle('cloud-telemetry:status', () => telemetryManager?.getStatus() ?? null);
// The renderer sends no arguments: the error object, message and stack never cross the bridge.
ipcMain.handle('cloud-telemetry:error', () => {
  appErrorReporter.report('renderer_uncaught');
});
ipcMain.handle('cloud-telemetry:event', async (_event, name: string, properties?: Record<string, unknown>) => {
  const enriched = name === 'main_view_entered' ? withMainViewDuration(properties) : properties;
  await telemetryManager?.track(name, enriched);
});
ipcMain.handle('cloud-telemetry:identify', async (_event, id: string) => {
  await telemetryManager?.identify(id);
});

ipcMain.handle('show-window', () => {
  activateMainWindow('ipc-show-window');
});

ipcMain.handle('open-hagicode-in-app', async (_, url: string) => {
  return await openHagicodeInAppWindow({
    url,
    logScope: 'Main',
    createWindow: createManagedChildWindow,
  });
});

ipcMain.handle('record-interface-opening-method', (_, method: unknown) => {
  configManager?.setInterfaceOpeningMethod(method);
});

ipcMain.handle('open-about-window', async (_, url: string) => {
  return await openAboutWindow({
    url,
    logScope: 'Main',
    createWindow: createAboutPopupWindow,
    getExistingWindow: () => aboutWindow,
    setExistingWindow: (nextWindow) => {
      aboutWindow = nextWindow as BrowserWindow | null;
    },
    hasShownBefore: hasShownAboutPopupMarker,
    markShown: markAboutPopupShown,
  });
});

ipcMain.handle('hide-window', () => {
  if (mainWindow) {
    mainWindow.hide();
  }
});

ipcMain.handle('hagihub:send-notification', async (_, params: NotificationParams) => {
  return await notificationService.send(params);
});

registerClipboardHandlers();

ipcMain.handle('get-server-status', async () => {
  if (!serverClient) {
    return 'stopped' as ServerStatus;
  }
  try {
    const info = await serverClient.getStatus();
    return info.status;
  } catch {
    return 'error' as ServerStatus;
  }
});

ipcMain.handle('start-server', async () => {
  if (!serverClient) {
    return false;
  }
  try {
    const result = await serverClient.startServer();
    if (result) {
      setServerStatus('running');
    }
    return result;
  } catch {
    return false;
  }
});

ipcMain.handle('stop-server', async () => {
  if (!serverClient) {
    return false;
  }
  try {
    const result = await serverClient.stopServer();
    if (result) {
      setServerStatus('stopped');
    }
    return result;
  } catch {
    return false;
  }
});

ipcMain.handle('get-config', () => {
  return configManager?.getAll() || null;
});

ipcMain.handle('set-config', (_, config) => {
  if (configManager) {
    const serverConfig = config.server;
    if (serverConfig) {
      configManager.setServerConfig(serverConfig);
      // Reinitialize server client with new config
      if (serverClient) {
        serverClient.updateConfig(serverConfig);
      }
    }
  }
});

// Web Service Management IPC Handlers
ipcMain.handle('get-web-service-status', async () => {
  if (!webServiceManager) {
    return {
      status: 'stopped',
      uptime: 0,
      startTime: null,
      pid: null,
      url: null,
      restartCount: 0,
      phase: StartupPhase.Idle,
      host: DEFAULT_WEB_SERVICE_HOST,
      port: DEFAULT_WEB_SERVICE_PORT,
    } as ProcessInfo;
  }
  try {
    return await webServiceManager.getStatus();
  } catch (error) {
    console.error('Failed to get web service status:', error);
    return {
      status: 'error',
      uptime: 0,
      startTime: null,
      pid: null,
      url: null,
      restartCount: 0,
      phase: StartupPhase.Error,
      host: DEFAULT_WEB_SERVICE_HOST,
      port: DEFAULT_WEB_SERVICE_PORT,
    } as ProcessInfo;
  }
});

ipcMain.handle('start-web-service', async (_, force?: boolean) => {
  if (!webServiceManager) {
    return {
      success: false,
      error: { type: 'manager-not-initialized', details: 'Web service manager not initialized' }
    };
  }

  if (!versionManager) {
    return {
      success: false,
      error: { type: 'version-manager-not-initialized', details: 'Version manager not initialized' }
    };
  }

  try {
    emitWebServiceStartupPhase(
      StartupPhase.CheckingVersion,
      'Checking active version and startup metadata...'
    );
    const activeVersion = await applyActiveRuntimeToWebServiceManager();

    if (!activeVersion) {
      log.warn('[Main] No active version found, cannot start web service');
      emitWebServiceStartupPhase(StartupPhase.Error, 'No active version found');
      return {
        success: false,
        error: { type: 'no-active-version', details: 'No active version found. Please install and activate a version first.' },
        telemetry: { failedPhase: StartupPhase.CheckingVersion },
      };
    }

    emitWebServiceStartupPhase(
      StartupPhase.CheckingDependencies,
      'Checking required managed dependencies...'
    );
    const dependencyValidation = await validateRequiredManagedDependenciesForWebServiceStart();
    if (!dependencyValidation.ok) {
      log.warn('[Main] Required managed dependencies are not ready for web service start', {
        details: dependencyValidation.details,
      });
      emitWebServiceStartupPhase(
        StartupPhase.Error,
        dependencyValidation.details ?? buildDependencyReadinessFailureMessage(),
      );
      return {
        success: false,
        error: {
          type: 'dependency-requirements-not-met',
          details: dependencyValidation.details ?? buildDependencyReadinessFailureMessage(),
        },
        telemetry: {
          failedPhase: StartupPhase.CheckingDependencies,
          ...dependencyValidation.missing,
        },
      };
    }

    log.info('[Main] Starting web service with version:', activeVersion.id, 'at path:', activeVersion.installedPath);

    const result = await webServiceManager.start();

    const status = await webServiceManager.getStatus();
    webServiceStatusPublisher.publish(status, { force: true });

    if (!result.success) {
      const startupFailure = buildStartupFailurePayload(result, status.port);
      return {
        success: false,
        error: {
          type: 'startup-failed',
          details: startupFailure.summary,
        },
        startupFailure,
        telemetry: { failedPhase: result.failedPhase },
      };
    }

    reportFirstServiceStarted();

    await openPreferredInterface({
      url: status.url,
      method: configManager?.getInterfaceOpeningMethod(),
      openInApp: (url) => openHagicodeInAppWindow({
        url,
        logScope: 'Main',
        createWindow: createManagedChildWindow,
      }),
      openInBrowser: async (url) => (await openExternalUrl(url)).success,
      onError: (message, error) => log.warn(`[Main] ${message}`, error),
    });

    return { success: true };
  } catch (error) {
    log.error('Failed to start web service:', error);
    return {
      success: false,
      error: {
        type: 'unknown',
        details: error instanceof Error ? error.message : String(error)
      }
    };
  }
});

ipcMain.handle('stop-web-service', async () => {
  if (!webServiceManager) {
    return false;
  }
  try {
    const result = await webServiceManager.stop();
    const status = await webServiceManager.getStatus();
    webServiceStatusPublisher.publish(status, { force: true });

    return result;
  } catch (error) {
    console.error('Failed to stop web service:', error);
    return false;
  }
});

ipcMain.handle('restart-web-service', async () => {
  if (!webServiceManager) {
    return false;
  }
  try {
    const result = await webServiceManager.restart();
    const status = await webServiceManager.getStatus();
    webServiceStatusPublisher.publish(status, { force: true });

    return result;
  } catch (error) {
    console.error('Failed to restart web service:', error);
    return false;
  }
});

ipcMain.handle('get-web-service-version', async () => {
  if (!webServiceManager) {
    return 'unknown';
  }
  try {
    return await webServiceManager.getVersion();
  } catch (error) {
    console.error('Failed to get web service version:', error);
    return 'unknown';
  }
});

ipcMain.handle('get-web-service-url', async () => {
  if (!webServiceManager) {
    return null;
  }
  try {
    const status = await webServiceManager.getStatus();
    return status.url;
  } catch (error) {
    console.error('Failed to get web service URL:', error);
    return null;
  }
});

// Web Service Port Status Check
ipcMain.handle('check-web-service-port', async () => {
  if (!webServiceManager) {
    return {
      host: DEFAULT_WEB_SERVICE_HOST,
      port: 5000,
      available: false,
      error: 'Web service manager not initialized'
    };
  }
  try {
    const status = await webServiceManager.getStatus();
    const available = await webServiceManager.checkPortAvailable(status.port);
    return {
      host: status.host,
      port: status.port,
      available,
      error: null
    };
  } catch (error) {
    console.error('Failed to check port:', error);
    return {
      host: DEFAULT_WEB_SERVICE_HOST,
      port: 5000,
      available: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// Web Service Config Update
ipcMain.handle('set-web-service-config', async (_, config: Partial<WebServiceConfig>) => {
  if (!webServiceManager) {
    return { success: false, error: 'Web service manager not initialized', errorCode: 'unknown' };
  }
  try {
    await webServiceManager.updateConfig(config);
    const status = await webServiceManager.getStatus();
    mainWindow?.webContents.send('web-service-status-changed', status);
    return { success: true, error: null };
  } catch (error) {
    console.error('Failed to update web service config:', error);
    const message = error instanceof Error ? error.message : String(error);
    const errorCode = message.includes('listen host')
      ? 'invalid-listen-host'
      : message.includes('Port must be between')
        ? 'invalid-port'
        : 'unknown';
    return {
      success: false,
      error: message,
      errorCode,
    };
  }
});

// Dependency Management IPC Handlers
ipcMain.handle('check-dependencies', async () => {
  if (!dependencyManager) {
    return [];
  }
  try {
    return await dependencyManager.checkAllDependencies();
  } catch (error) {
    console.error('Failed to check dependencies:', error);
    return [];
  }
});

// Manifest-based Dependency Installation IPC Handlers
ipcMain.handle('version:list', async () => {
  if (!versionManager) {
    return [];
  }
  try {
    return await versionManager.listVersions();
  } catch (error) {
    console.error('Failed to list versions:', error);
    return [];
  }
});

ipcMain.handle('version:getInstalled', async () => {
  if (!versionManager) {
    return [];
  }
  try {
    return await versionManager.getInstalledVersions();
  } catch (error) {
    console.error('Failed to get installed versions:', error);
    return [];
  }
});

ipcMain.handle('version:getActive', async () => {
  if (!versionManager) {
    return null;
  }
  try {
    return await versionManager.getActiveVersion();
  } catch (error) {
    console.error('Failed to get active version:', error);
    return null;
  }
});

ipcMain.handle('version:getUpdateSnapshot', async () => {
  if (!versionUpdateManager) {
    return createEmptyVersionUpdateSnapshot();
  }

  try {
    return await versionUpdateManager.getSnapshot();
  } catch (error) {
    console.error('Failed to get version update snapshot:', error);
    return createEmptyVersionUpdateSnapshot();
  }
});

ipcMain.handle('version:getAutoUpdateSettings', async () => {
  try {
    return versionUpdateManager?.getSettings() ?? configManager.getVersionAutoUpdateSettings();
  } catch (error) {
    console.error('Failed to get version auto-update settings:', error);
    return configManager.getVersionAutoUpdateSettings();
  }
});

ipcMain.handle('version:setAutoUpdateSettings', async (_, settings) => {
  try {
    return await (versionUpdateManager?.updateSettings(settings) ?? Promise.resolve(configManager.setVersionAutoUpdateSettings(settings)));
  } catch (error) {
    console.error('Failed to set version auto-update settings:', error);
    throw error;
  }
});

ipcMain.handle('version:install', async (_, versionId: string) => {
  if (!versionManager || !mainWindow || !webServiceManager) {
    return { success: false, error: 'Version manager not initialized' };
  }
  try {
    const result = await versionManager.installVersion(versionId, (progress) => {
      mainWindow?.webContents.send('version:install-progress', progress);
      mainWindow?.webContents.send('package-install-progress', progress);
    });

    if (result.success) {
      await applyActiveRuntimeToWebServiceManager();
    }

    // Notify renderer of installed versions change
    const installedVersions = await versionManager.getInstalledVersions();
    mainWindow?.webContents.send('version:installedVersionsChanged', installedVersions);
    await versionUpdateManager?.refreshSnapshot('version-installed');

    return result;
  } catch (error) {
    console.error('Failed to install version:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      errorCode: error instanceof DistributionModeError ? error.code : 'unknown',
    };
  }
});

ipcMain.handle('version:uninstall', async (_, versionId: string) => {
  if (!versionManager || !mainWindow || !webServiceManager) {
    return false;
  }
  try {
    if (isFusionDistributionMode()) {
      throw new DistributionModeError();
    }

    // Check if this is the active version before uninstalling
    const activeVersion = await versionManager.getActiveVersion();
    const isActive = activeVersion?.id === versionId;

    const result = await versionManager.uninstallVersion(versionId);

    if (result && isActive) {
      // Clear active version in web service manager
      webServiceManager.clearActiveVersion();
    }

    // Notify renderer of installed versions change
    const installedVersions = await versionManager.getInstalledVersions();
    mainWindow?.webContents.send('version:installedVersionsChanged', installedVersions);
    await versionUpdateManager?.refreshSnapshot('version-uninstalled');

    return result;
  } catch (error) {
    console.error('Failed to uninstall version:', error);
    throw error;
  }
});

ipcMain.handle('version:reinstall', async (_, versionId: string) => {
  if (!versionManager || !mainWindow || !webServiceManager) {
    return false;
  }
  try {
    if (isFusionDistributionMode()) {
      throw new DistributionModeError();
    }

    const result = await versionManager.reinstallVersion(versionId);

    // Notify renderer of installed versions change
    const installedVersions = await versionManager.getInstalledVersions();
    mainWindow?.webContents.send('version:installedVersionsChanged', installedVersions);

    // Notify active version change if it was the active version
    const activeVersion = await versionManager.getActiveVersion();
    mainWindow?.webContents.send('version:activeVersionChanged', activeVersion);
    await versionUpdateManager?.refreshSnapshot('version-reinstalled');

    return result.success;
  } catch (error) {
    console.error('Failed to reinstall version:', error);
    throw error;
  }
});

ipcMain.handle('version:switch', async (_, versionId: string) => {
  if (!versionManager || !mainWindow || !webServiceManager) {
    return {
      success: false,
      error: 'Version manager not initialized',
      errorCode: 'unknown',
    };
  }
  try {
    const statusBeforeSwitch = await webServiceManager.getStatus();
    if (statusBeforeSwitch.status === 'running' || statusBeforeSwitch.status === 'starting') {
      log.info('[Main] Stopping running web service before switching active version:', {
        versionId,
        currentUrl: statusBeforeSwitch.url,
      });
      const stopped = await webServiceManager.stop();
      const stoppedStatus = await webServiceManager.getStatus();
      webServiceStatusPublisher.publish(stoppedStatus, { force: true });

      if (!stopped) {
        return {
          success: false,
          error: 'Failed to stop running web service before switching version',
          errorCode: 'stop-running-service-failed',
        };
      }
    }

    const result = await versionManager.switchVersion(versionId);

    if (result.success) {
      await applyActiveRuntimeToWebServiceManager();

      // Notify renderer of active version change
      const activeVersion = await versionManager.getActiveVersion();
      mainWindow?.webContents.send('version:activeVersionChanged', activeVersion);
      await versionUpdateManager?.refreshSnapshot('version-switched');
    }

    return result;
  } catch (error) {
    console.error('Failed to switch version:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      errorCode: error instanceof DistributionModeError ? error.code : 'unknown',
    };
  }
});

ipcMain.handle('version:openLogs', async (_, versionId: string) => {
  if (!versionManager) {
    return {
      success: false,
      error: 'Version manager not initialized'
    };
  }

  try {
    // Get logs path
    const logsPath = versionManager.getLogsPath(versionId);

    // Check if logs directory exists
    try {
      await fs.access(logsPath);
    } catch {
      log.warn('[Main] Logs directory not found:', logsPath);
      return {
        success: false,
        error: 'logs_not_found'
      };
    }

    // Open the folder in system file manager
    await shell.openPath(logsPath);
    log.info('[Main] Opened logs folder:', logsPath);

    return { success: true };
  } catch (error) {
    log.error('[Main] Failed to open logs folder:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// Channel Selection IPC Handler
ipcMain.handle('version:setChannel', async (_, channel: string) => {
  if (!versionManager) {
    return {
      success: false,
      error: 'Version manager not initialized'
    };
  }
  try {
    // Get current package source config
    const currentConfig = versionManager.getCurrentSourceConfig();
    if (!currentConfig) {
      return {
        success: false,
        error: 'No active package source'
      };
    }

    // Update defaultChannel in the source config
    const packageSourceConfigManager = (versionManager as any).packageSourceConfigManager;
    packageSourceConfigManager.updateSource(currentConfig.id, {
      defaultChannel: channel
    });

    log.info('[Main] Channel preference saved:', channel);
    return { success: true };
  } catch (error) {
    log.error('[Main] Failed to set channel preference:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// Package Management IPC Handlers (for web service packages)
ipcMain.handle('install-web-service-package', async (_, version: string, options?: InstallWebServicePackageOptions) => {
  if (!versionManager || !mainWindow || !webServiceManager) {
    return {
      success: false,
      autoSwitched: false,
      activeVersionId: null,
    };
  }
  try {
    if (isFusionDistributionMode()) {
      throw new DistributionModeError();
    }

    console.log('[Main] Installing/reinstalling web service package:', version);
    // Homepage auto-switch is opt-in per entry point so version-management installs
    // keep their existing install-only behavior unless the renderer requests it.
    return await installWebServicePackageWithAutoSwitch(
      {
        versionManager,
        webServiceManager,
        mainWindow,
        refreshVersionUpdateSnapshot: (reason) => versionUpdateManager?.refreshSnapshot(reason) ?? Promise.resolve(),
      },
      version,
      options,
    );
  } catch (error) {
    console.error('Failed to install/reinstall web service package:', error);
    throw error;
  }
});

ipcMain.handle('check-package-installation', async () => {
  if (!versionManager) {
    return {
      version: 'none',
      platform: 'unknown',
      installedPath: '',
      isInstalled: false,
    };
  }
  try {
    const activeVersion = await versionManager.getActiveVersion();
    if (!activeVersion) {
      return {
        version: 'none',
        platform: 'unknown',
        installedPath: '',
        isInstalled: false,
      };
    }

    return {
      version: activeVersion.version,
      platform: activeVersion.platform,
      installedPath: activeVersion.installedPath,
      isInstalled: true,
    };
  } catch (error) {
    console.error('Failed to check package installation:', error);
    return {
      version: 'none',
      platform: 'unknown',
      installedPath: '',
      isInstalled: false,
    };
  }
});

ipcMain.handle('get-available-versions', async () => {
  if (!versionManager) {
    return [];
  }
  try {
    const versions = await versionManager.listVersions();
    return versions.map(v => v.id);
  } catch (error) {
    console.error('Failed to get available versions:', error);
    return [];
  }
});

ipcMain.handle('get-platform', async () => {
  // Return the platform identifier used by VersionManager
  const platform = process.platform;
  switch (platform) {
    case 'linux':
      return 'linux';
    case 'darwin':
      return 'osx';
    case 'win32':
      return 'windows';
    default:
      return platform;
  }
});

// Manifest-based Dependency Installation IPC Handlers
ipcMain.handle('dependency:install-from-manifest', async (_, versionId: string) => {
  if (!versionManager || !dependencyManager) {
    return {
      success: false,
      error: 'Version manager or dependency manager not initialized'
    };
  }

  try {
    log.info('[Main] Building manual dependency handoff for version:', versionId);

    // Get the installed version
    const installedVersions = await versionManager.getInstalledVersions();
    const targetVersion = installedVersions.find(v => v.id === versionId);

    if (!targetVersion) {
      return {
        success: false,
        error: 'Version not installed'
      };
    }

    // Read manifest
    const { manifestReader } = await import('./manifest-reader.js');
    const manifest = await manifestReader.readManifest(targetVersion.installedPath);

    if (!manifest) {
      return {
        success: false,
        error: 'Manifest not found'
      };
    }

    // Parse all dependencies from manifest
    const allDependencies = manifestReader.parseDependencies(manifest);

    // Set manifest for dependency manager (working directory no longer needed)
    dependencyManager.setManifest(manifest);

    const checkedDependencies = await dependencyManager.checkFromManifest(allDependencies, null);

    const missingDependencies = allDependencies.filter((dep) => {
      const checkedDep = checkedDependencies.find(cd => cd.name === dep.name);
      return !checkedDep || !checkedDep.installed || checkedDep.versionMismatch;
    });

    log.info('[Main] Total dependencies:', allDependencies.length, 'Missing:', missingDependencies.length);

    if (missingDependencies.length === 0) {
      log.info('[Main] All dependencies are already installed');
      return {
        success: true,
        result: {
          success: [],
          failed: []
        }
      };
    }

    const updatedDependencies = await versionManager.checkVersionDependencies(versionId);
    mainWindow?.webContents.send('dependency-status-changed', updatedDependencies);
    const manualAction = dependencyManager.buildManualActionPlan(checkedDependencies);
    const error = manualAction?.message ?? dependencyManager.getManualDependencyHandoffMessage();

    log.info('[Main] Dependency installation request deferred to manual handoff');

    return {
      success: false,
      status: 'manual-action-required',
      error,
      manualAction,
      result: {
        success: [],
        failed: missingDependencies.map((dep) => ({
          dependency: dep.name,
          error,
        })),
      }
    };
  } catch (error) {
    log.error('[Main] Failed to install dependencies from manifest:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('dependency:install-single', async (_, dependencyKey: string, versionId: string) => {
  if (!versionManager || !dependencyManager) {
    return {
      success: false,
      error: 'Version manager or dependency manager not initialized'
    };
  }

  try {
    log.info('[Main] Building manual dependency handoff for single dependency:', dependencyKey, 'for version:', versionId);

    // Get the installed version
    const installedVersions = await versionManager.getInstalledVersions();
    const targetVersion = installedVersions.find(v => v.id === versionId);

    if (!targetVersion) {
      return {
        success: false,
        error: 'Version not installed'
      };
    }

    // Read manifest
    const { manifestReader } = await import('./manifest-reader.js');
    const manifest = await manifestReader.readManifest(targetVersion.installedPath);

    if (!manifest) {
      return {
        success: false,
        error: 'Manifest not found'
      };
    }

    // Parse dependencies and find the target one
    const dependencies = manifestReader.parseDependencies(manifest);
    const targetDep = dependencies.find(d => d.key === dependencyKey);

    if (!targetDep) {
      return {
        success: false,
        error: `Dependency ${dependencyKey} not found in manifest`
      };
    }

    dependencyManager.setManifest(manifest);
    mainWindow?.webContents.send('dependency:command-progress', {
      type: 'command-info',
      checkCommand: targetDep.checkCommand,
      installCommand: targetDep.installCommand,
    });

    const checkedDependencies = await dependencyManager.checkFromManifest([targetDep], null);
    const checkedDependency = checkedDependencies[0];
    const updatedDependencies = await versionManager.checkVersionDependencies(versionId);
    mainWindow?.webContents.send('dependency-status-changed', updatedDependencies);
    const error = checkedDependency?.description ?? dependencyManager.getManualDependencyHandoffMessage();

    log.info('[Main] Single dependency installation request deferred to manual handoff');

    return {
      success: false,
      status: 'manual-action-required',
      error,
      manualAction: checkedDependency?.manualAction,
      checkCommand: targetDep.checkCommand,
    };
  } catch (error) {
    log.error('[Main] Failed to install single dependency:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('dependency:get-missing', async (_, versionId: string) => {
  if (!versionManager) {
    return [];
  }

  try {
    const dependencies = await versionManager.checkVersionDependencies(versionId);
    return dependencies.filter(dep => !dep.installed || dep.versionMismatch);
  } catch (error) {
    log.error('[Main] Failed to get missing dependencies:', error);
    return [];
  }
});

// Get all dependencies (including installed ones) for onboarding display
ipcMain.handle('dependency:get-all', async (_, versionId: string) => {
  if (!versionManager) {
    return [];
  }

  try {
    return await versionManager.checkVersionDependencies(versionId);
  } catch (error) {
    log.error('[Main] Failed to get all dependencies:', error);
    return [];
  }
});

// Get dependency list from manifest without checking installation status (fast)
ipcMain.handle('dependency:get-list', async (_, versionId: string) => {
  if (!versionManager || !dependencyManager) {
    return [];
  }

  try {
    const installPath = await versionManager.resolveVersionInstallPath(versionId);
    if (!installPath) {
      return [];
    }

    return await dependencyManager.getDependencyListFromManifest(installPath);
  } catch (error) {
    log.error('[Main] Failed to get dependency list:', error);
    return [];
  }
});

// Execute install commands with progress
ipcMain.handle('dependency:execute-commands', async (_, commands: string[], workingDirectory?: string) => {
  if (!dependencyManager) {
    return {
      success: false,
      error: 'Dependency manager not initialized'
    };
  }

  try {
    log.info('[Main] Dependency command execution request deferred to manual handoff:', commands.length, 'commands');
    return {
      success: false,
      status: 'manual-action-required',
      error: dependencyManager.getManualDependencyHandoffMessage()
    };
  } catch (error) {
    log.error('[Main] Failed to execute install commands:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// View Management IPC Handlers
ipcMain.handle('switch-view', async (_, view: 'system' | 'web' | 'version' | 'diagnostic' | 'dependency-management' | 'settings' | 'subscription' | 'turboengine') => {
  console.log('[Main] Switch view requested:', view);

  if (view === 'version' && isFusionDistributionMode()) {
    return {
      success: false,
      reason: 'portable-version-mode',
    };
  }

  if (view === 'web') {
    // Check if web service is running
    if (!webServiceManager) {
      return {
        success: false,
        reason: 'web-service-not-initialized',
      };
    }

    try {
      const status = await webServiceManager.getStatus();
      if (status.status !== 'running') {
        return {
          success: false,
          reason: 'web-service-not-running',
          canStart: true,
        };
      }

      // Web service is running, allow the switch
      return {
        success: true,
        url: status.url,
      };
    } catch (error) {
      console.error('[Main] Failed to check web service status:', error);
      return {
        success: false,
        reason: 'web-service-check-failed',
      };
    }
  }

  // Switching to non-web views is always allowed
  return {
    success: true,
  };
});

ipcMain.handle('get-current-view', async () => {
  // This could be persisted in electron-store in the future
  // For now, return the default
  return 'system';
});

// Language change handler
ipcMain.handle('language-changed', async (_, language: string) => {
  try {
    configManager?.setCurrentLanguage(language);

    if (menuManager) {
      menuManager.updateMenuLanguage(language);
    }

    setTrayLanguage(language);

    return { success: true };
  } catch (error) {
    log.error('[Main] Failed to handle language change:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

// Region Detection IPC Handlers
ipcMain.handle('region:get-status', async () => {
  if (!regionDetector) {
    return {
      region: null,
      detectedAt: null,
    };
  }
  try {
    const status = regionDetector.getStatus();
    return {
      ...status,
      detectedAt: status.detectedAt?.toISOString() || null,
    };
  } catch (error) {
    console.error('[Main] Failed to get region status:', error);
    return {
      region: null,
      detectedAt: null,
    };
  }
});

ipcMain.handle('region:redetect', async () => {
  if (!regionDetector) {
    return {
      region: null,
      detectedAt: null,
    };
  }
  try {
    const detection = regionDetector.redetect();
    console.log(`[Main] Region re-detected: ${detection.region}`);
    return {
      region: detection.region,
      detectedAt: detection.detectedAt.toISOString(),
    };
  } catch (error) {
    console.error('[Main] Failed to re-detect region:', error);
    return {
      region: null,
      detectedAt: null,
    };
  }
});

ipcMain.handle('service-region:get', async (): Promise<ServiceRegionState> => {
  if (!serviceRegionController) {
    throw new Error('Service-region controller not initialized');
  }
  return serviceRegionController.getState();
});

ipcMain.handle('service-region:set', async (_, value: unknown) => {
  if (!serviceRegionController) {
    return { success: false, error: 'Service-region controller not initialized' };
  }
  if (versionManager?.getDistributionModeState().steamMode) {
    return {
      success: false,
      state: serviceRegionController.getState(),
      error: 'Service-region changes are unavailable in Steam mode',
    };
  }
  const result = await serviceRegionController.setRegion(value);
  if (result.success && result.state) {
    mainWindow?.webContents.send('service-region:changed', result.state);
    mainWindow?.webContents.send('package-source:configChanged', versionManager?.getCurrentSourceConfig() ?? null);
    mainWindow?.webContents.send('version:list:changed');
  }
  return result;
});

ipcMain.handle('service-region:reset-preference', async () => {
  if (!serviceRegionController) {
    return { success: false, error: 'Service-region controller not initialized' };
  }
  if (versionManager?.getDistributionModeState().steamMode) {
    return {
      success: false,
      state: serviceRegionController.getState(),
      error: 'Service-region changes are unavailable in Steam mode',
    };
  }
  const result = await serviceRegionController.resetPreference();
  if (result.success && result.state) {
    mainWindow?.webContents.send('service-region:changed', result.state);
  }
  return result;
});

// Web service status change handler for menu updates
ipcMain.on('web-service-status-for-menu', async (_event, status: ProcessInfo) => {
  if (menuManager) {
    menuManager.updateWebServiceStatus(status.status === 'running');
  }
});

async function openExternalUrl(url: string): Promise<{ success: boolean; error?: string }> {
  try {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return {
        success: false,
        error: 'Invalid URL format'
      };
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return {
        success: false,
        error: 'Invalid URL protocol'
      };
    }

    await shell.openExternal(url, { activate: true });

    return {
      success: true
    };
  } catch (error) {
    console.error('Failed to open external URL:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

// Open external link handler
ipcMain.handle('open-external', async (_event, url: string) => {
  return await openExternalUrl(url);
});

// Onboarding IPC Handlers
ipcMain.handle('onboarding:check-trigger', async () => {
  if (!onboardingManager) {
    return {
      shouldShow: false,
      mode: 'none',
      reason: 'not-initialized',
      runtimeProvisioned: false,
      metadataSource: 'unavailable',
    };
  }
  try {
    return await onboardingManager.checkTriggerCondition();
  } catch (error) {
    console.error('Failed to check onboarding trigger:', error);
    return {
      shouldShow: false,
      mode: 'none',
      reason: 'error',
      runtimeProvisioned: false,
      metadataSource: 'unavailable',
    };
  }
});

ipcMain.handle('onboarding:get-state', async () => {
  if (!onboardingManager) {
    return null;
  }
  try {
    return onboardingManager.getStoredState();
  } catch (error) {
    console.error('Failed to get onboarding state:', error);
    return null;
  }
});

ipcMain.handle('onboarding:skip', async () => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    await onboardingManager.skipOnboarding();
    return { success: true };
  } catch (error) {
    console.error('Failed to skip onboarding:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('onboarding:get-legal-documents', async (_, locale: string, refresh = false) => {
  if (!onboardingManager) {
    return {
      schemaVersion: null,
      publishedAt: null,
      resolvedLocale: locale,
      source: 'unavailable',
      cachedAt: null,
      lastSuccessfulFetchAt: null,
      documents: [],
    };
  }
  try {
    return await onboardingManager.getResolvedLegalDocuments(locale, refresh);
  } catch (error) {
    console.error('Failed to get legal documents:', error);
    return {
      schemaVersion: null,
      publishedAt: null,
      resolvedLocale: locale,
      source: 'unavailable',
      cachedAt: null,
      lastSuccessfulFetchAt: null,
      documents: [],
    };
  }
});

ipcMain.handle('onboarding:open-legal-document', async (_, documentType: string, locale: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    return await onboardingManager.openLegalDocument(documentType as 'eula' | 'privacy-policy', locale);
  } catch (error) {
    console.error('Failed to open legal document:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle('onboarding:accept-legal-documents', async (_, payload) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    return await onboardingManager.acceptLegalDocuments(payload);
  } catch (error) {
    console.error('Failed to accept legal documents:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle('onboarding:decline-legal-documents', async () => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    return await onboardingManager.declineLegalDocuments();
  } catch (error) {
    console.error('Failed to decline legal documents:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle('onboarding:download-package', async () => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    const result = await onboardingManager.downloadLatestPackage((progress) => {
      mainWindow?.webContents.send('onboarding:download-progress', progress);
    });
    return result;
  } catch (error) {
    console.error('Failed to download package:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('onboarding:install-dependencies', async (_, versionId: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    const result = await onboardingManager.installDependencies(versionId, (status) => {
      mainWindow?.webContents.send('onboarding:dependency-progress', status);
    });
    return result;
  } catch (error) {
    console.error('Failed to install dependencies:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('onboarding:check-dependencies', async (_, versionId: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    const result = await onboardingManager.checkDependenciesStatus(versionId, (status) => {
      mainWindow?.webContents.send('onboarding:dependency-progress', status);
    });
    return result;
  } catch (error) {
    console.error('Failed to check dependencies:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// Live onboarding start handler. `src/main/ipc/handlers/onboardingHandlers.ts` is not registered
// (registerOnboardingHandlers is never called), so this is the only onboarding start path.
ipcMain.handle('onboarding:start-service', async (_, versionId: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  const manager = onboardingManager;
  return await runOnboardingStartService(versionId, {
    startWebService: (id, onProgress) => manager.startWebService(id, onProgress),
    onProgress: (progress) => {
      mainWindow?.webContents.send('onboarding:service-progress', progress);
    },
    track: (name, properties) => {
      void telemetryManager?.track(name, properties);
    },
    reportFirstServiceStarted,
  }).catch((error: unknown) => {
    console.error('Failed to start service:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  });
});

ipcMain.handle('onboarding:recover-service-startup', async (_, versionId: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    return await onboardingManager.recoverFromStartupFailure(versionId);
  } catch (error) {
    console.error('Failed to recover from onboarding startup failure:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('onboarding:complete', async (_, versionId: string) => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    await onboardingManager.completeOnboarding(versionId);
    return { success: true };
  } catch (error) {
    console.error('Failed to complete onboarding:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

ipcMain.handle('onboarding:reset', async () => {
  if (!onboardingManager) {
    return { success: false, error: 'Onboarding manager not initialized' };
  }
  try {
    await onboardingManager.resetOnboarding();
    mainWindow?.webContents.send('onboarding:show', {
      mode: onboardingManager.getResetOnboardingMode(),
      runtimeProvisioned: onboardingManager.isRuntimeProvisioned(),
    });
    return { success: true };
  } catch (error) {
    console.error('Failed to reset onboarding:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
});

// Preset Management IPC Handlers
ipcMain.handle('preset:fetch', presetFetchHandler);
ipcMain.handle('preset:refresh', presetRefreshHandler);
ipcMain.handle('preset:clear-cache', presetClearCacheHandler);
ipcMain.handle('preset:get-provider', presetGetProviderHandler);
ipcMain.handle('preset:get-all-providers', presetGetAllProvidersHandler);
ipcMain.handle('preset:get-cache-stats', presetGetCacheStatsHandler);

// Sends status to the renderer and refreshes the tray, menu and URL, only when the payload changes
// or a lifecycle action forces it.
const webServiceStatusPublisher = createWebServiceStatusPublisher({
  sendToRenderer: (info) => {
    mainWindow?.webContents.send('web-service-status-changed', info);
  },
  applyToShell: (info) => {
    menuManager?.updateWebServiceStatus(info.status === 'running');
    setServerStatus(info.status, info.url);
    setServiceUrl(info.url);
  },
});

function startWebServiceStatusPolling(): void {
  stopWebServiceStatusPollingLoop?.();
  stopWebServiceStatusPollingLoop = startWebServiceStatusPoller({
    intervalMs: MANAGED_SERVICE_STATUS_POLL_INTERVAL_MS,
    canPoll: () => Boolean(webServiceManager && mainWindow),
    readStatus: async () => {
      if (!webServiceManager) {
        throw new Error('Web service manager not initialized');
      }
      return await webServiceManager.getStatus();
    },
    publisher: webServiceStatusPublisher,
    onError: (error) => {
      console.error('Failed to poll web service status:', error);
    },
  });
}

/**
 * Handle second-instance event
 *
 * When a user tries to launch a second instance, this event is fired in the
 * primary instance. We focus the existing main window instead of creating a new one.
 */
if (!nonInteractiveParseResult.handled) {
  app.on('second-instance', (_event, _commandLine, _workingDirectory) => {
    log.info('[App] Second instance launch detected, focusing existing window');

    // Restore and focus the main window
    if (mainWindow) {
      activateMainWindow('second-instance');
    } else {
      log.warn('[App] No main window found to focus');
    }
  });
}

app.whenReady().then(async () => {
  if (nonInteractiveParseResult.handled) {
    writeNonInteractiveDiagnostic('[App] app.whenReady reached for non-interactive command');
    const result = await runNonInteractiveCommand(nonInteractiveParseResult);
    writeNonInteractiveDiagnostic('[App] Non-interactive command completed', result);
    exitNonInteractiveProcess(result.exitCode);
    return;
  }

  configManager = new ConfigManager();
  (configManager.getStore() as unknown as Store<Record<string, unknown>>).delete('debugMode');
  configManager.ensureMsstoreRatingPromptInstallDate();
  const serverConfig = configManager.getServerConfig();
  serverClient = new HagicoServerClient(serverConfig);

  // Initialize PathManager
  pathManager = PathManager.getInstance();
  log.info('[App] Embedded runtime resolution:', {
    packaged: app.isPackaged,
    runtimeRoot: pathManager.getEmbeddedRuntimeRoot(),
    overrideRoot: process.env.HAGICODE_EMBEDDED_DOTNET_ROOT?.trim() || null,
  });
  log.info('[App] Desktop system-managed vault roots:', {
    logs: pathManager.getDesktopLogsDirectory(),
    apps: pathManager.getDesktopAppsRoot(),
    config: pathManager.getDesktopConfigDirectory(),
  });

  const initialBootstrapSnapshot = await resolveBootstrapSnapshot(true);
  const resolvedDataRootPath = initialBootstrapSnapshot.dataDirectory?.normalizedPath
    ?? pathManager.getDefaultDataDirectory();
  log.info('[Bootstrap] Initial Desktop bootstrap snapshot resolved:', initialBootstrapSnapshot);

  // Initialize Region Detector
  regionDetector = new RegionDetector(configManager.getStore() as unknown as Store<Record<string, unknown>>);
  const detection = regionDetector.detectWithCache();
  console.log(`[App] Region detected: ${detection.region} (method: ${detection.method})`);

  const telemetryConfig = readPublicTelemetryConfig();
  const installIdResolution = telemetryConfig.enabled
    ? resolveInstallIdDetailed(configManager.getStore())
    : { id: undefined, created: false };
  telemetryManager = new TelemetryManager({
    config: telemetryConfig,
    appVersion: app.getVersion(),
    installId: installIdResolution.id,
    getDimensions: resolveTelemetryDimensions,
  });
  appErrorReporter.attach((name, properties) => telemetryManager?.track(name, properties));
  await telemetryManager.init();
  // Run state belongs only to the instance that holds the single-instance lock. A losing instance
  // must not write the marker, send app_started, or clear the running instance's marker on exit.
  if (telemetryConfig.enabled && gotSingleInstanceLock) {
    await startTelemetryLifecycle(installIdResolution.created);
  }

  // Initialize LLM Installation Manager (after ClaudeConfigManager is initialized later)
  // Will be properly initialized after ClaudeConfigManager

  // Initialize Web Service Manager
  const webServiceConfig: WebServiceConfig = {
    host: DEFAULT_WEB_SERVICE_HOST,
    port: DEFAULT_WEB_SERVICE_PORT,
  };
  webServiceManager = new PCodeWebServiceManager(webServiceConfig, {
    configManager,
    resolveTurboEngineDlcProgramOption: () => resolveTurboEngineDlcProgramOption(
      turboEngineLicenseService?.getCurrentSnapshot() ?? null,
    ),
  });

  // Set webServiceManager reference for tray
  setWebServiceManagerRef(webServiceManager);

  // Log startup configuration
  log.info('=== Application Starting ===');
  log.info(`[Config] Server host: ${serverConfig.host}`);
  log.info(`[Config] Server port: ${serverConfig.port}`);
  log.info(`[Config] Web service host: ${DEFAULT_WEB_SERVICE_HOST}`);
  log.info(`[Config] Web service port: ${DEFAULT_WEB_SERVICE_PORT}`);
  log.info(`[Config] Data directory path: ${resolvedDataRootPath || 'Not set (will use default)'}`);
  log.info(`[Config] Shutdown directory: ${configManager.getShutdownDirectory() || 'Not set'}`);
  log.info(`[Config] Recording directory: ${configManager.getRecordingDirectory() || 'Not set'}`);
  log.info(`[Config] Logs directory: ${configManager.getLogsDirectory() || 'Not set'}`);
  log.info(`[Config] Current language: ${configManager.getCurrentLanguage() || 'Not set'}`);
  log.info('[ElectronSandboxOverride] Active startup context:', buildElectronSandboxOverrideLogContext(electronSandboxOverrideDecision));
  log.info('======================================');

  // Set webServiceManager reference for tray
  setWebServiceManagerRef(webServiceManager);

  // Initialize Dependency Manager with store
  dependencyManager = new DependencyManager(configManager.getStore() as unknown as Store<Record<string, unknown>>);

  // Initialize Package Source Configuration Manager
  packageSourceConfigManager = new PackageSourceConfigManager(configManager.getStore() as unknown as Store);

  // Initialize Version Manager with package source config manager
  versionManager = new VersionManager(
    dependencyManager,
    packageSourceConfigManager,
    regionDetector ?? undefined,
    configManager,
  );
  serviceRegionController = new ServiceRegionController(configManager, versionManager);
  log.info('[App] Effective service region initialized:', serviceRegionController.getState());
  const distributionModeState = await versionManager.initializeDistributionMode();
  subscriptionFeatureEnabled = distributionModeState.winStoreMode;
  turboEngineLicenseFeatureEnabled = distributionModeState.winStoreMode;
  msstoreDonationItemFeatureEnabled = distributionModeState.winStoreMode;
  webServiceManager.setDistributionMode(distributionModeState.mode);
  webServiceManager.setActiveRuntime(distributionModeState.activeRuntime);
  log.info('[App] Distribution mode initialized:', {
    distributionMode: distributionModeState.mode,
    subscriptionFeatureEnabled,
    turboEngineLicenseFeatureEnabled,
    msstoreDonationItemFeatureEnabled,
    portableRuntimeSource: distributionModeState.activeRuntime?.kind ?? null,
    portableRuntimeRoot: distributionModeState.activeRuntime?.rootPath ?? null,
    electronSandboxOverrideEnabled: electronSandboxOverrideDecision.enabled,
    electronSandboxOverrideMode: electronSandboxOverrideDecision.mode,
    electronSandboxOverrideReason: electronSandboxOverrideDecision.reason,
  });
  versionUpdateManager = new VersionUpdateManager({
    versionManager,
    configManager,
  });
  versionUpdateManager.onSnapshotChanged((snapshot) => {
    mainWindow?.webContents.send('version:update-state-changed', snapshot);
  });
  log.info('[App] Version Update Manager initialized');

  registerPackageSourceHandlers({
    versionManager,
    mainWindow,
    configManager,
  });
  log.info('[App] Package source IPC handlers registered');

  registerLogDirectoryHandlers({
    versionManager,
  });
  log.info('[App] Log directory IPC handlers registered');

  // Initialize Onboarding Manager
  if (dependencyManager && versionManager && webServiceManager) {
    onboardingManager = new OnboardingManager(
      versionManager,
      dependencyManager,
      webServiceManager,
      configManager.getStore() as unknown as Store<Record<string, unknown>>
    );
    log.info('[App] Onboarding Manager initialized');
  }

  // Initialize Preset Services first (before ClaudeConfigManager)
  initializePresetServices();
  log.info('[App] Preset services initialized');

  // Initialize Claude Config Manager with PresetLoader
  const presetLoader = getPresetLoader();
  log.info('[App] Claude Config Manager initialized');

  // Shared prompt resolver for retained prompt-guidance entry points
  promptResourceResolver = new PromptResourceResolver();
  log.info('[App] Prompt Resource Resolver initialized');

  // Register LLM IPC Handlers
  if (regionDetector) {
    registerLlmHandlers({
      versionManager,
      promptResourceResolver,
      regionDetector,
    });
    log.info('[App] LLM IPC handlers registered');
  }

  // Initialize System Diagnostic Manager
  systemDiagnosticManager = new SystemDiagnosticManager();
  log.info('[App] System Diagnostic Manager initialized');

  if (systemDiagnosticManager) {
    registerSystemDiagnosticHandlers({
      systemDiagnosticManager,
    });
    log.info('[App] System Diagnostic IPC handlers registered');
  }

  dependencyManagementService = new DependencyManagementService({
    resolveServerPackageRoot: () => webServiceManager?.getActiveServerPackageRoot() ?? null,
  });
  webServiceManager?.setDependencyManagementService(dependencyManagementService);
  // An unexpected backend exit restarts the service without a user action: trigger `auto`.
  webServiceManager?.setAutomaticStartListener(() => {
    void telemetryManager?.track('web_service_start_requested', { trigger: 'auto' });
  });
  registerDependencyManagementHandlers({
    dependencyManagementService,
    mainWindow,
  });
  log.info('[App] dependency management IPC handlers registered');
  registerDebugOptionsHandlers({
    configManager,
  });
  log.info('[App] debug options IPC handlers registered');
  registerRuntimeDataPathHandlers({
    configManager,
    pathManager,
    webServiceManager,
    mainWindow,
    setServerStatus,
    setServiceUrl,
    // A data-path change that restarts a running service is a user-requested restart.
    onServiceRestartRequested: () => {
      void telemetryManager?.track('web_service_start_requested', { trigger: 'restart' });
    },
  });
  log.info('[App] runtime data path IPC handlers registered');
  ipcMain.handle('bootstrap:get-snapshot', async () => resolveBootstrapSnapshot(false));
  ipcMain.handle('bootstrap:refresh', async () => {
    bootstrapSnapshotCache = null;
    return resolveBootstrapSnapshot(true);
  });

  const initialLanguage = configManager.getCurrentLanguage() || 'zh-CN';
  setTrayLanguage(initialLanguage);

  const promoteManager = new PromoteManager({
    store: configManager.getStore() as unknown as Store,
    imageCache: new PromoteImageCache({
      imageDir: path.join(app.getPath('userData'), 'promote-cache', 'images'),
      indexOrigin: PROMOTE_INDEX_ORIGIN,
      budgetMs: PROMOTE_DOCUMENT_TIMEOUT_MS,
    }),
  });
  registerPromoteHandlers(promoteManager);
  log.info('[App] Promote manager initialized');

  // Set active version before initial status hydration so recovery can use it.
  try {
    const activeVersion = await applyActiveRuntimeToWebServiceManager();
    if (activeVersion) {
      log.info('Active runtime set in web service manager:', {
        versionId: activeVersion.id,
        runtimeSource: activeVersion.runtimeSource ?? 'installed-version',
        installedPath: activeVersion.installedPath,
      });
    } else {
      log.info('No active runtime found, web service manager cleared');
    }
  } catch (error) {
    log.error('Failed to set active runtime in web service manager:', error);
  }

  createWindow();
  initializeSubscriptionService();
  initializeTurboEngineLicenseService();
  initializeMsstoreDonationItemService();
  triggerStartupStoreLicenseRefresh();
  createTray();
  setServerStatus('stopped');
  await versionUpdateManager.refreshSnapshot('startup');
  versionUpdateManager.startScheduledRefresh();

  if (subscriptionFeatureEnabled && subscriptionService) {
    subscriptionSyncInterval = setInterval(() => {
      void subscriptionService?.refresh('scheduled');
    }, SUBSCRIPTION_SYNC_INTERVAL_MS);
    scheduleSubscriptionPurchaseSmokeTest();
  }

  if (turboEngineLicenseFeatureEnabled && turboEngineLicenseService) {
    turboEngineLicenseSyncInterval = setInterval(() => {
      void turboEngineLicenseService?.refresh('scheduled');
    }, TURBOENGINE_LICENSE_SYNC_INTERVAL_MS);
  }

  // Get initial web service status and update tray before starting polling
  try {
    const initialStatus = await webServiceManager.getStatus();
    webServiceStatusPublisher.publish(initialStatus);
  } catch (error) {
    console.error('Failed to get initial web service status:', error);
  }

  startWebServiceStatusPolling();

  // Initialize Menu Manager
  if (mainWindow) {
    menuManager = new MenuManager(mainWindow);
    const initialWebServiceStatus = await webServiceManager.getStatus();
    menuManager.createMenu(initialLanguage, initialWebServiceStatus.status === 'running');
  }

  // Check port availability and send to renderer
  try {
    const currentWebServiceStatus = await webServiceManager.getStatus();
    const portAvailable = await webServiceManager.checkPortAvailable(currentWebServiceStatus.port);
    mainWindow?.on('ready-to-show', () => {
      mainWindow?.webContents.send('web-service-port-status', {
        host: currentWebServiceStatus.host,
        port: currentWebServiceStatus.port,
        available: portAvailable
      });
    });
  } catch (error) {
    console.error('[App] Failed to check port availability:', error);
  }
});

app.on('window-all-closed', () => {
  // Don't quit on window close, keep running in tray
  if (process.platform === 'darwin') {
    // On macOS, keep app running but can quit
    app.quit();
  }
});

/**
 * Quit sequence shared by every exit path. Exit-path audit (telemetry initialization onward):
 * - window-all-closed (macOS), the tray exit action (tray.ts) and the onboarding quit (onboarding-manager.ts)
 *   call app.quit(), which reaches before-quit below;
 * - app.exit(0) in this sequence is the single direct exit after telemetry initialization;
 * - app.exit()/process.exit() in the Steam Linux host relaunch and the single-instance lock path
 *   run at module load, before telemetry exists, and need no finalize call.
 */
const exitSequence = createExitSequence({
  lifecycleActive: () => telemetryLifecycle !== null,
  stopHeartbeat: () => {
    telemetryHeartbeat?.stop();
    telemetryHeartbeat = null;
  },
  trackExited: async () => {
    await telemetryManager?.track('app_exited', {
      status: 'normal',
      duration: Date.now() - telemetrySessionStartedAt,
    });
  },
  flush: async (timeoutMs) => {
    await telemetryManager?.flush(timeoutMs);
  },
  clearRunMarker: () => {
    telemetryLifecycle?.runState.clearRunMarker();
  },
  cleanup: async () => {
    console.log('[App] Cleaning up before quit...');
    if (stopWebServiceStatusPollingLoop) {
      stopWebServiceStatusPollingLoop();
      stopWebServiceStatusPollingLoop = null;
    }
    if (subscriptionSyncInterval) {
      clearInterval(subscriptionSyncInterval);
      subscriptionSyncInterval = null;
    }
    if (turboEngineLicenseSyncInterval) {
      clearInterval(turboEngineLicenseSyncInterval);
      turboEngineLicenseSyncInterval = null;
    }
    if (webServiceManager) {
      await webServiceManager.cleanup();
    }
    versionUpdateManager?.dispose();
    subscriptionService?.dispose();
    turboEngineLicenseService?.dispose();
    msstoreDonationPurchaseService?.dispose();
    disposeSubscriptionHandlers();
    disposeTurboEngineLicenseHandlers();
    disposeMsstoreDonationItemHandlers();
    destroyTray();
  },
  close: async () => {
    await telemetryManager?.close();
    telemetryManager = null;
  },
  exit: (code) => app.exit(code),
  log: (message, error) => console.error(message, error),
});

app.on('before-quit', (event) => {
  // Prevent default to allow async cleanup; repeated quit triggers join the same run.
  event.preventDefault();
  void exitSequence.run();
});

app.on('activate', () => {
  if (ElectronBrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

export { mainWindow };
