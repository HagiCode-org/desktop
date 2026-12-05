import { useEffect, useState, useTransition } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Info, Loader2, PackageOpen } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import type { DependencyManagementBridge, DependencyManagementSnapshot, ManagedNpmPackageId } from '../../types/dependency-management.js'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeader } from '@/components/ui/page-header'
import { PageShell } from '@/components/ui/page-shell'
import {
  evaluateDependencyRepairIntent,
  filterBatchDefinitions,
  prioritizePackagesForRepair,
  shouldShowExistingNpmHagiNotice,
  splitManagedPackageGroups,
  type DependencyManagementSelectionGroup,
} from './dependency-management/dependencyManagementPageModel'
import { BatchCommandDialog } from './dependency-management/BatchCommandDialog'
import { DependencyManagementTabContent } from '../features/dependency-management/DependencyManagementTabContent'
import { useDependencyManagementTab } from '../features/dependency-management/useDependencyManagementTab'
import { setDependencyManagementIntent, switchView } from '@/store/slices/viewSlice'
import type { AppDispatch, RootState } from '@/store'

type PageStatus = 'loading' | 'ready' | 'error'
const NPM_MIRROR_REGISTRY_URL = 'https://registry.npmmirror.com/'

function getDependencyManagementBridge(): DependencyManagementBridge {
  return (window as Window & { electronAPI: { dependencyManagement: DependencyManagementBridge } }).electronAPI.dependencyManagement
}

export default function DependencyManagementPage() {
  const { t } = useTranslation('common')
  const dispatch = useDispatch<AppDispatch>()
  const repairIntent = useSelector((state: RootState) => state.view.dependencyManagementIntent)
  const { activeTab, setActiveTab, tabs } = useDependencyManagementTab()
  const [snapshot, setSnapshot] = useState<DependencyManagementSnapshot | null>(null)
  const [platform, setPlatform] = useState<string>('')
  const [pageStatus, setPageStatus] = useState<PageStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isRefreshingSnapshot, setIsRefreshingSnapshot] = useState(false)
  const [, startTransition] = useTransition()
  const [selectedPackageIds, setSelectedPackageIds] = useState<Set<ManagedNpmPackageId>>(new Set())
  const [isBatchCommandDialogOpen, setIsBatchCommandDialogOpen] = useState(false)
  const [mirrorSaveError, setMirrorSaveError] = useState<string | null>(null)
  const [isSavingMirrorSettings, setIsSavingMirrorSettings] = useState(false)
  const [repairCompletionState, setRepairCompletionState] = useState<'idle' | 'checking' | 'incomplete' | 'failed'>('idle')

  const applySnapshot = (next: DependencyManagementSnapshot) =>
    startTransition(() => {
      setSnapshot(next)
      setPageStatus('ready')
      setErrorMessage(null)
    })
  const refreshSnapshot = async (): Promise<boolean> => {
    setErrorMessage(null)
    setIsRefreshingSnapshot(true)
    try {
      applySnapshot(await getDependencyManagementBridge().refresh())
      return true
    } catch (error) {
      setPageStatus('error')
      setErrorMessage(error instanceof Error ? error.message : String(error))
      return false
    } finally {
      setIsRefreshingSnapshot(false)
    }
  }

  useEffect(() => {
    let disposed = false
    void Promise.all([getDependencyManagementBridge().getSnapshot(), window.electronAPI.getPlatform()])
      .then(([initial, currentPlatform]) => {
        if (!disposed) {
          setSnapshot(initial)
          setPlatform(currentPlatform)
          setPageStatus('ready')
        }
      })
      .catch((error) => {
        if (!disposed) {
          setPageStatus('error')
          setErrorMessage(error instanceof Error ? error.message : String(error))
        }
      })
    return () => {
      disposed = true
    }
  }, [])
  useEffect(() => setRepairCompletionState('idle'), [repairIntent?.failureKind, repairIntent?.targetPackageIds.join('|')])

  if (pageStatus === 'loading') {
    return (
      <PageShell>
        <PageHeader icon={PackageOpen} titleKey="dependencyManagement.title" />
        <StatusCard>
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('dependencyManagement.loading')}
        </StatusCard>
      </PageShell>
    )
  }

  const managedPackages = snapshot?.packages ?? []
  const highlightedPackageIds = repairIntent?.targetPackageIds ?? []
  const prioritizedPackages = prioritizePackagesForRepair(managedPackages, highlightedPackageIds)
  const { basePackages, agentCliPackages } = splitManagedPackageGroups(prioritizedPackages)
  const baseIds = new Set(basePackages.map((item) => item.id))
  const agentIds = new Set(agentCliPackages.map((item) => item.id))
  const groupIdSets: Record<DependencyManagementSelectionGroup, Set<string>> = { base: baseIds, 'agent-cli': agentIds }
  const updateSelectedIds = (ids: string[], group: DependencyManagementSelectionGroup) => {
    const groupIds = groupIdSets[group]
    setSelectedPackageIds((current) => {
      const next = new Set([...current].filter((id) => !groupIds.has(id)))
      ids.forEach((id) => next.add(id as ManagedNpmPackageId))
      return next
    })
  }
  const mirrorRegistryUrl = snapshot?.mirrorSettings.registryUrl ?? NPM_MIRROR_REGISTRY_URL
  const selectedBatchPackageDefinitions = filterBatchDefinitions(snapshot?.packages.filter((item) => selectedPackageIds.has(item.id)).map((item) => item.definition) ?? [])
  const requirementsUnavailable = snapshot?.requirements.status === 'unavailable' ? snapshot.requirements : null
  const updateMirrorSettings = async (enabled: boolean) => {
    if (!snapshot) return
    const previous = snapshot
    setMirrorSaveError(null)
    setIsSavingMirrorSettings(true)
    setSnapshot({ ...snapshot, mirrorSettings: { enabled, registryUrl: enabled ? NPM_MIRROR_REGISTRY_URL : null } })
    try {
      setSnapshot(await getDependencyManagementBridge().setMirrorSettings({ enabled }))
    } catch (error) {
      setSnapshot(previous)
      setMirrorSaveError(error instanceof Error ? error.message : t('dependencyManagement.mirror.saveFailed'))
    } finally {
      setIsSavingMirrorSettings(false)
    }
  }
  const runRepairCompletionCheck = async () => {
    if (!repairIntent || !snapshot) return
    setRepairCompletionState('checking')
    try {
      const next = await getDependencyManagementBridge().refresh()
      applySnapshot(next)
      if (evaluateDependencyRepairIntent(next.packages, repairIntent).ready) {
        dispatch(setDependencyManagementIntent(null))
        dispatch(switchView(repairIntent.returnView))
      } else setRepairCompletionState('incomplete')
    } catch {
      setRepairCompletionState('failed')
    }
  }
  const generateBatchCommand = () => {
    if (!snapshot || selectedBatchPackageDefinitions.length === 0 || requirementsUnavailable) return
    setIsBatchCommandDialogOpen(true)
  }
  const activeConfig = tabs.find((tab) => tab.id === activeTab) ?? tabs[0]
  return (
    <PageShell>
      <PageHeader icon={PackageOpen} titleKey="dependencyManagement.title" />
      {pageStatus === 'error' ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('dependencyManagement.errors.loadFailed')}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {requirementsUnavailable ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('dependencyManagement.requirements.bannerTitle')}</AlertTitle>
          <AlertDescription>
            <p>{t('dependencyManagement.requirements.bannerDescription')}</p>
            <p className="mt-1 break-all font-mono text-xs">{requirementsUnavailable.message}</p>
          </AlertDescription>
        </Alert>
      ) : null}
      {shouldShowExistingNpmHagiNotice(snapshot) ? (
        <Alert role="status">
          <Info className="h-4 w-4" />
          <AlertTitle>{t('dependencyManagement.existingNpmHagi.title')}</AlertTitle>
          <AlertDescription>
            <p>{t('dependencyManagement.existingNpmHagi.description')}</p>
          </AlertDescription>
        </Alert>
      ) : null}
      {pageStatus === 'ready' && snapshot ? (
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)} className="w-full">
          <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-border/70 bg-muted/25 p-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon
              return (
                <TabsTrigger key={tab.id} value={tab.id} className="gap-2 rounded-lg px-3 py-2">
                  <Icon className="h-4 w-4" />
                  {t(tab.labelKey, { ns: 'pages' })}
                </TabsTrigger>
              )
            })}
          </TabsList>
          <DependencyManagementTabContent
            activeTab={activeConfig}
            snapshot={snapshot}
            bundledTools={snapshot.bundledTools ?? []}
            basePackages={basePackages}
            agentCliPackages={agentCliPackages}
            baseHighlightedPackageIds={highlightedPackageIds.filter((id) => baseIds.has(id))}
            agentCliHighlightedPackageIds={highlightedPackageIds.filter((id) => agentIds.has(id))}
            selectedPackageIds={selectedPackageIds}
            onSelectionChange={updateSelectedIds}
            onGenerateBatchCommand={generateBatchCommand}
            onRefresh={() => void refreshSnapshot()}
            isRefreshing={isRefreshingSnapshot}
            onOpenNodeEnvironmentFaq={() => void window.electronAPI.openExternal(t('dependencyManagement.environment.faqUrl'))}
            onUpdateMirrorSettings={updateMirrorSettings}
            isSavingMirrorSettings={isSavingMirrorSettings}
            mirrorRegistryUrl={mirrorRegistryUrl}
            mirrorSaveError={mirrorSaveError}
          />
        </Tabs>
      ) : null}
      <BatchCommandDialog
        open={isBatchCommandDialogOpen}
        definitions={selectedBatchPackageDefinitions}
        registryUrl={snapshot?.mirrorSettings.enabled ? mirrorRegistryUrl : null}
        platform={platform}
        onOpenChange={setIsBatchCommandDialogOpen}
      />
      {repairIntent && repairCompletionState !== 'idle' ? <Button className="sr-only" onClick={() => void runRepairCompletionCheck()} /> : null}
    </PageShell>
  )
}

function StatusCard({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-6 text-muted-foreground">{children}</div>
}
