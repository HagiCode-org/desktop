import { useTranslation } from "react-i18next"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { NpmPackageTable } from "@/components/dependency-management/NpmPackageGroups"
import { BUNDLED_SERVER_TOOL_DISPLAY_NAMES } from "../../../../types/dependency-management.js"
import { getAbsentBundledToolIds, isServerPackageInstalled } from "../../../components/dependency-management/dependencyManagementPageModel"
import type { DependencyManagementTabProps } from "../types"

export default function CliPackagesTab({
  bundledTools,
  basePackages,
  agentCliPackages,
  baseHighlightedPackageIds,
  agentCliHighlightedPackageIds,
  selectedPackageIds,
  onSelectionChange,
  onGenerateBatchCommand,
  onRefresh,
  isRefreshing,
  snapshot,
  onUpdateMirrorSettings,
  isSavingMirrorSettings,
  mirrorSaveError,
}: DependencyManagementTabProps) {
  const { t } = useTranslation(["common", "components"])
  const baseIds = new Set(basePackages.map((item) => item.id))
  const agentIds = new Set(agentCliPackages.map((item) => item.id))
  const requirementsUnavailable = snapshot.requirements.status === "unavailable"
  const serverPackageInstalled = isServerPackageInstalled(snapshot.requirements)
  const absentBundledToolIds = getAbsentBundledToolIds(bundledTools)
  const showBundledBlock = serverPackageInstalled || bundledTools.length > 0
  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
          <span className="text-sm font-medium">{t("dependencyManagement.batch.selectedCount", { count: selectedPackageIds.size, ns: "components" })}</span>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch
                checked={snapshot.mirrorSettings.enabled}
                onCheckedChange={(enabled) => onUpdateMirrorSettings(enabled)}
                disabled={isSavingMirrorSettings}
                aria-label={t("dependencyManagement.mirror.toggleLabel")}
              />
              {t("dependencyManagement.mirror.toggleLabel")}
            </label>
            <Button type="button" onClick={onGenerateBatchCommand} disabled={selectedPackageIds.size === 0 || requirementsUnavailable}>
              {t("dependencyManagement.batch.generate", { ns: "components" })}
            </Button>
            <Button type="button" variant="outline" onClick={onRefresh} disabled={isRefreshing}>
              <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              {t("dependencyManagement.actions.refresh")}
            </Button>
          </div>
          {mirrorSaveError ? <p className="basis-full text-sm text-destructive">{mirrorSaveError}</p> : null}
        </CardContent>
      </Card>
      {showBundledBlock ? (
        <Card data-testid="bundled-server-tools">
          <CardContent className="space-y-3 pt-6">
            <h3 className="text-sm font-medium">{t("dependencyManagement.bundledTools.title", { ns: "components" })}</h3>
            {bundledTools.length > 0 ? (
              <ul className="divide-y divide-border/60">
                {bundledTools.map((tool) => (
                  <li key={tool.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="font-medium">{tool.displayName}</span>
                    <span className="text-xs text-muted-foreground">{t("dependencyManagement.bundledTools.caption", { ns: "components" })}</span>
                    <span className="font-mono text-xs">{tool.version ?? t("dependencyManagement.bundledTools.versionUnknown", { ns: "components" })}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {serverPackageInstalled
              ? absentBundledToolIds.map((id) => (
                  <p key={id} className="text-xs text-muted-foreground">
                    {t("dependencyManagement.bundledTools.notBundled", { ns: "components", tool: BUNDLED_SERVER_TOOL_DISPLAY_NAMES[id] })}
                  </p>
                ))
              : null}
          </CardContent>
        </Card>
      ) : null}
      {basePackages.length > 0 ? (
        <NpmPackageTable
          titleKey="dependencyManagement.packageTable.groups.base.title"
          packages={basePackages}
          highlightedPackageIds={baseHighlightedPackageIds}
          selectedIds={[...selectedPackageIds].filter((id) => baseIds.has(id))}
          onSelectionChange={(ids) => onSelectionChange(ids, "base")}
        />
      ) : null}
      <NpmPackageTable
        titleKey="dependencyManagement.packageTable.groups.agentCli.title"
        packages={agentCliPackages}
        highlightedPackageIds={agentCliHighlightedPackageIds}
        selectedIds={[...selectedPackageIds].filter((id) => agentIds.has(id))}
        onSelectionChange={(ids) => onSelectionChange(ids, "agent-cli")}
      />
    </div>
  )
}
