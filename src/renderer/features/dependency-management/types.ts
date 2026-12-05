import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type {
  BundledServerToolInfo,
  DependencyManagementSnapshot,
  ManagedNpmPackageId,
  ManagedNpmPackageStatusSnapshot,
} from '../../../types/dependency-management.js';
import type { DependencyManagementSelectionGroup } from '../../components/dependency-management/dependencyManagementPageModel';

export type DependencyManagementTabId = 'cliPackages' | 'environment';

export interface DependencyManagementTabProps {
  snapshot: DependencyManagementSnapshot;
  /** Tools the active Server package bundles; read-only information. Empty when none are detected. */
  bundledTools: BundledServerToolInfo[];
  basePackages: ManagedNpmPackageStatusSnapshot[];
  agentCliPackages: ManagedNpmPackageStatusSnapshot[];
  baseHighlightedPackageIds: string[];
  agentCliHighlightedPackageIds: string[];
  selectedPackageIds: Set<ManagedNpmPackageId>;
  onSelectionChange: (ids: string[], group: DependencyManagementSelectionGroup) => void;
  onGenerateBatchCommand: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenNodeEnvironmentFaq: () => void;
  onUpdateMirrorSettings: (enabled: boolean) => void;
  isSavingMirrorSettings: boolean;
  mirrorRegistryUrl: string;
  mirrorSaveError: string | null;
}

export type DependencyManagementTabLoader = () => Promise<{ default: ComponentType<DependencyManagementTabProps> }>;

export interface DependencyManagementTabConfig {
  id: DependencyManagementTabId;
  labelKey: string;
  icon: LucideIcon;
  loader: DependencyManagementTabLoader;
}
