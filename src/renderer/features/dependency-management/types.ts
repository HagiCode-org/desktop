import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { DependencyManagementSnapshot, ManagedNpmPackageId, ManagedNpmPackageStatusSnapshot } from '../../../types/dependency-management.js';
import type { DependencyManagementSelectionGroup } from '../../components/dependency-management/dependencyManagementPageModel';

export type DependencyManagementTabId = 'cliPackages' | 'environment';

export interface DependencyManagementTabProps {
  snapshot: DependencyManagementSnapshot;
  requiredPackages: ManagedNpmPackageStatusSnapshot[];
  basePackages: ManagedNpmPackageStatusSnapshot[];
  agentCliPackages: ManagedNpmPackageStatusSnapshot[];
  requiredHighlightedPackageIds: string[];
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
