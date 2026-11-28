import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import type { ManagedNpmPackageStatusSnapshot } from '../../../types/dependency-management.js';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  getManagedPackageDisplayStatus,
  getManagedPackageRequiredVersion,
  getPackageWebsiteLinks,
  getRequirementsUnavailableNoticeKey,
  isManagedPackageOutdated,
  isPackageSelectable,
  managedPackageRowClassName,
  packageBadgeVariant,
} from './dependencyManagementPageModel';

export function NpmPackageTable({ titleKey = 'dependencyManagement.packageTable.title', packages, highlightedPackageIds = [], selectedIds, onSelectionChange }: {
  titleKey?: string; packages: ManagedNpmPackageStatusSnapshot[]; highlightedPackageIds?: string[]; selectedIds: string[]; onSelectionChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation(['common', 'components']);
  const highlighted = new Set(highlightedPackageIds);
  const toggleSelection = (item: ManagedNpmPackageStatusSnapshot) => {
    if (!isPackageSelectable(item)) return;
    const id = item.id;
    onSelectionChange(selectedIds.includes(id)
      ? selectedIds.filter((selectedId) => selectedId !== id)
      : [...selectedIds, id]);
  };
  const openLink = (url: string) => void window.electronAPI.openExternal(url);

  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">{t(titleKey)}</CardTitle></CardHeader>
      <CardContent>
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-12" />
              <TableHead className="min-w-[200px]">{t('dependencyManagement.packageTable.tool')}</TableHead>
              <TableHead>{t('dependencyManagement.package.category')}</TableHead>
              <TableHead className="min-w-[200px]">{t('dependencyManagement.package.version')}</TableHead>
              <TableHead className="min-w-[160px]">{t('dependencyManagement.package.packageName')}</TableHead>
              <TableHead className="min-w-[160px]">{t('dependencyManagement.package.links')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {packages.map((item) => {
              const status = getManagedPackageDisplayStatus(item);
              const requiredVersion = getManagedPackageRequiredVersion(item);
              const selected = selectedIds.includes(item.id);
              const selectable = isPackageSelectable(item);
              const links = getPackageWebsiteLinks(item.definition);
              const recommended = item.definition.recommendedVersion;
              return (
                <TableRow
                  key={item.id}
                  tabIndex={selectable ? 0 : -1}
                  aria-selected={selected}
                  aria-disabled={!selectable}
                  onClick={() => toggleSelection(item)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleSelection(item);
                    }
                  }}
                  className={cn(
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    selectable ? 'cursor-pointer' : 'cursor-not-allowed opacity-80',
                    managedPackageRowClassName(item),
                    selected && 'bg-primary/10',
                    highlighted.has(item.id) && 'ring-1 ring-inset ring-warning/50',
                  )}
                >
                  <TableCell className="align-top">
                    <Checkbox
                      checked={selected}
                      disabled={!selectable}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={(checked) => {
                        if (!selectable) return;
                        const nextIds = checked ? [...selectedIds, item.id] : selectedIds.filter((id) => id !== item.id);
                        onSelectionChange(nextIds);
                      }}
                      aria-label={item.definition.displayName}
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{item.definition.displayName}</span>
                      {item.definition.required === true ? <Badge variant="outline">★ {t('dependencyManagement.batch.requiredLabel', { ns: 'components' })}</Badge> : null}
                      {selectable
                        ? <Badge variant={packageBadgeVariant(item)}>{t(`dependencyManagement.packageStatus.${status}`)}</Badge>
                        : <Badge variant="destructive">{t('dependencyManagement.packageStatus.requirementsUnavailable')}</Badge>}
                    </div>
                    {selectable ? null : (
                      <div className="mt-1 text-xs text-destructive">{t(getRequirementsUnavailableNoticeKey(item.definition))}</div>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    <Badge variant="secondary" className="whitespace-nowrap">{t(`dependencyManagement.categories.${item.definition.category}`)}</Badge>
                  </TableCell>
                  <TableCell className="align-top">
                    <div>{item.version ?? t('dependencyManagement.unavailable')}</div>
                    {isManagedPackageOutdated(item) ? (
                      <div className="text-xs text-warning">
                        {t('dependencyManagement.package.versionMismatch', { current: item.version ?? t('dependencyManagement.unavailable'), required: requiredVersion ?? item.definition.installSpec })}
                      </div>
                    ) : null}
                    {requiredVersion ? (
                      <div className="text-xs text-muted-foreground">
                        {t('dependencyManagement.package.minimumVersion')}: {requiredVersion}
                      </div>
                    ) : null}
                    {recommended ? (
                      <div className="text-xs text-muted-foreground">
                        {t('dependencyManagement.package.recommendedVersion')}: {recommended}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[220px] break-all align-top text-muted-foreground">{item.definition.packageName}</TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-col gap-1">
                      {links.map((link) => (
                        <button
                          key={link.kind}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openLink(link.url);
                          }}
                          onKeyDown={(event) => event.stopPropagation()}
                          className="inline-flex items-center gap-1 self-start rounded-md text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {t(`dependencyManagement.package.${link.kind}`)}
                        </button>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
