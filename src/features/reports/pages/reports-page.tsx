import { useDeferredValue, useMemo, useState } from 'react'

import { getApiErrorMessage } from '@/app/api/http-client'
import { PageHeader } from '@/components/common/page-header'
import { SearchBox } from '@/components/common/search-box'
import { TablePagination } from '@/components/common/table-pagination'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Panel } from '@/components/ui/panel'
import { Select } from '@/components/ui/select'
import { ReportsSkeleton } from '@/features/reports/components/reports-skeleton'
import {
  useRegenerateVocabAudioMutation,
  useSetReportStatusMutation,
  useUserReportsPageQuery,
} from '@/shared/queries/report.query'
import {
  REPORT_CATEGORY_CODES,
  REPORT_ENTITY_TYPES,
  REPORT_ISSUE_CODES,
  REPORT_STATUSES,
  type RegenerateVocabAudioResult,
  type ReportCategoryCode,
  type ReportEntityType,
  type ReportIssueCode,
  type ReportStatus,
  type UserReportDto,
} from '@/shared/services/report.service'
import { cn } from '@/util/cn'
import { formatRelativeTime } from '@/util/relative-time'

const ROW_GRID =
  'grid grid-cols-[0.5fr_1.2fr_0.9fr_0.9fr_0.7fr_0.7fr_2fr] items-center gap-[10px] px-[14px] py-[11px] text-[12.5px] max-lg:grid-cols-1'

function entityTypeLabel(code: string): string {
  return REPORT_ENTITY_TYPES.find((item) => item.value === code)?.label ?? code
}

function categoryLabel(code: string | null): string {
  if (!code) return '—'
  return REPORT_CATEGORY_CODES.find((item) => item.value === code)?.label ?? code
}

function issueLabel(code: string | null | undefined): string {
  if (!code) return '—'
  return REPORT_ISSUE_CODES.find((item) => item.value === code)?.label ?? code
}

function statusBadge(status: ReportStatus | string | undefined): string {
  const label = (status ?? 'OPEN') as ReportStatus
  return REPORT_STATUSES.find((o) => o.value === label)?.label ?? label
}

function statusClass(status: ReportStatus | string | undefined): string {
  switch (status) {
    case 'OPEN':
      return 'bg-warning-soft px-[8px] py-[3px] text-[11px] font-semibold text-warning-foreground'
    case 'RESOLVED':
      return 'bg-success-soft px-[8px] py-[3px] text-[11px] font-semibold text-success-foreground'
    case 'DISMISSED':
      return 'bg-muted px-[8px] py-[3px] text-[11px] font-semibold text-muted-foreground'
    default:
      return 'bg-muted px-[8px] py-[3px] text-[11px] font-semibold text-muted-foreground'
  }
}

function formatTarget(row: UserReportDto): string {
  if (row.entityType === 'SYSTEM') return 'App / settings'
  const parts = [entityTypeLabel(row.entityType)]
  if (row.entityId != null) parts.push(`#${row.entityId}`)
  if (row.categoryCode) parts.push(`(${categoryLabel(row.categoryCode)})`)
  return parts.join(' ')
}

function formatReportSubtitle(total: number | undefined): string {
  if (total == null) return 'Loading learner reports…'
  const formatted = new Intl.NumberFormat('en').format(total)
  return `${formatted} report${total === 1 ? '' : 's'} from learners`
}

function itemResultsTable(result: RegenerateVocabAudioResult): React.ReactElement {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[10px] text-[12px]">
      <div className="flex shrink-0 flex-wrap gap-[10px] text-muted-foreground">
        <span>Requested: {result.requested}</span>
        <span>Succeeded: {result.succeeded}</span>
        <span>Skipped: {result.skipped}</span>
        <span>Failed: {result.failed}</span>
        <span>Reports resolved: {result.reportsResolved}</span>
        <span>Unresolvable reports: {result.unresolvableReports}</span>
        {result.unresolvedLessonLevelReports > 0 ? (
          <span>Lesson-level reports open: {result.unresolvedLessonLevelReports}</span>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-[10px] border border-border/60">
        <div className="sticky top-0 grid grid-cols-[1fr_1fr_1.2fr_0.8fr_1.2fr_0.6fr] gap-[8px] border-b border-border/60 bg-muted px-[10px] py-[8px] text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
          <span>Word</span>
          <span>Reading</span>
          <span>Text</span>
          <span>Status</span>
          <span>Reason</span>
          <span>Reports</span>
        </div>
        {result.items.map((item) => (
          <div
            key={item.vocabId}
            className="grid grid-cols-[1fr_1fr_1.2fr_0.8fr_1.2fr_0.6fr] gap-[8px] px-[10px] py-[8px] text-[12px]"
          >
            <span>{item.word || '—'}</span>
            <span className="text-muted-foreground">{item.reading || '—'}</span>
            <span className="text-muted-foreground">{item.ttsText || '—'}</span>
            <span>{item.status}</span>
            <span className="break-words text-muted-foreground">{item.reason || '—'}</span>
            <span>{item.reportsToResolve}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ReportsPage() {
  const [search, setSearch] = useState('')
  const [entityType, setEntityType] = useState<ReportEntityType | ''>('')
  const [categoryCode, setCategoryCode] = useState<ReportCategoryCode | ''>('')
  const [issueCode, setIssueCode] = useState<ReportIssueCode | ''>('')
  const [status, setStatus] = useState<ReportStatus | ''>('OPEN')
  const [userIdInput, setUserIdInput] = useState('')
  const [entityIdInput, setEntityIdInput] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [dryRunResult, setDryRunResult] = useState<RegenerateVocabAudioResult | null>(null)
  const [lastRequest, setLastRequest] = useState<{ vocabIds?: number[]; fromReports?: boolean }>({ fromReports: true })
  const [statusModal, setStatusModal] = useState<{ id: number; status: ReportStatus } | null>(null)
  const [statusNote, setStatusNote] = useState('')
  const [modalError, setModalError] = useState<string | null>(null)
  const [perRowLoading, setPerRowLoading] = useState<Set<number>>(new Set())

  const deferredSearch = useDeferredValue(search.trim())
  const parsedUserId = userIdInput.trim() ? Number.parseInt(userIdInput.trim(), 10) : undefined
  const parsedEntityId = entityIdInput.trim() ? Number.parseInt(entityIdInput.trim(), 10) : undefined

  const request = useMemo(
    () => ({
      pageNumber,
      pageSize,
      sortBy: 'createdAt',
      sortOrder: 'DESC' as const,
      filter: {
        search: deferredSearch || undefined,
        entityType: entityType || undefined,
        categoryCode: categoryCode || undefined,
        issueCode: issueCode || undefined,
        status: status || undefined,
        userId: Number.isFinite(parsedUserId) ? parsedUserId : undefined,
        entityId: Number.isFinite(parsedEntityId) ? parsedEntityId : undefined,
      },
    }),
    [pageNumber, pageSize, deferredSearch, entityType, categoryCode, issueCode, status, parsedUserId, parsedEntityId],
  )

  const reportsQuery = useUserReportsPageQuery(request)
  const setStatusMutation = useSetReportStatusMutation()
  const regenerateMutation = useRegenerateVocabAudioMutation()

  const handleSetStatus = async (id: number, next: ReportStatus, note?: string) => {
    setPerRowLoading((prev) => new Set(prev).add(id))
    setModalError(null)
    try {
      await setStatusMutation.mutateAsync({ id, status: next, note })
      setStatusModal(null)
      setStatusNote('')
      void reportsQuery.refetch()
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to update report status.'))
    } finally {
      setPerRowLoading((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  const runDryRun = async () => {
    setModalError(null)
    setLastRequest({ fromReports: true })
    try {
      const result = await regenerateMutation.mutateAsync({ fromReports: true, dryRun: true })
      setDryRunResult(result)
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to run dry-run preview.'))
    }
  }

  const confirmRegenerate = async () => {
    setModalError(null)
    try {
      const result = await regenerateMutation.mutateAsync({ ...lastRequest, dryRun: false })
      setDryRunResult(result)
      void reportsQuery.refetch()
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to regenerate vocab audio.'))
    }
  }

  const regenerateSingle = async (row: UserReportDto) => {
    if (row.entityId == null) return
    setPerRowLoading((prev) => new Set(prev).add(row.id))
    setModalError(null)
    setLastRequest({ vocabIds: [row.entityId] })
    try {
      const preview = await regenerateMutation.mutateAsync({ vocabIds: [row.entityId], dryRun: true })
      setDryRunResult(preview)
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Failed to preview regeneration.'))
    } finally {
      setPerRowLoading((prev) => {
        const next = new Set(prev)
        next.delete(row.id)
        return next
      })
    }
  }

  if (reportsQuery.isLoading && !reportsQuery.data) {
    return <ReportsSkeleton />
  }

  if (reportsQuery.isError) {
    return (
      <>
        <PageHeader title="Content reports" subtitle="Learner feedback on lessons and content" />
        <p
          className="rounded-[12px] border border-[#FCA5A5] bg-destructive-soft px-[14px] py-[12px] text-[13px] font-semibold text-destructive"
          role="alert"
        >
          {getApiErrorMessage(reportsQuery.error, 'Failed to load reports.')}
        </p>
      </>
    )
  }

  const rows = reportsQuery.data?.data ?? []
  const meta = reportsQuery.data?.meta ?? {
    page: 1,
    size: pageSize,
    totalElements: 0,
    totalPages: 0,
  }

  return (
    <>
      <PageHeader
        title="Content reports"
        subtitle={formatReportSubtitle(meta.totalElements)}
      />

      <div className="mb-[14px] flex flex-wrap items-end gap-[10px]">
        <label className="flex min-w-[140px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          Type
          <Select
            value={entityType}
            onChange={(event) => {
              setEntityType(event.target.value as ReportEntityType | '')
              setPageNumber(1)
            }}
          >
            {REPORT_ENTITY_TYPES.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex min-w-[140px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          Category
          <Select
            value={categoryCode}
            onChange={(event) => {
              setCategoryCode(event.target.value as ReportCategoryCode | '')
              setPageNumber(1)
            }}
          >
            {REPORT_CATEGORY_CODES.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex min-w-[140px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          Issue
          <Select
            value={issueCode}
            onChange={(event) => {
              setIssueCode(event.target.value as ReportIssueCode | '')
              setPageNumber(1)
            }}
          >
            {REPORT_ISSUE_CODES.map((option) => (
              <option key={option.value || 'all-issues'} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex min-w-[100px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          Status
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ReportStatus | '')
              setPageNumber(1)
            }}
          >
            {REPORT_STATUSES.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex min-w-[100px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          User ID
          <Input
            inputMode="numeric"
            placeholder="Any"
            value={userIdInput}
            onChange={(event) => {
              setUserIdInput(event.target.value)
              setPageNumber(1)
            }}
          />
        </label>

        <label className="flex min-w-[100px] flex-col gap-[4px] text-[11px] font-semibold text-muted-foreground">
          Entity ID
          <Input
            inputMode="numeric"
            placeholder="Any"
            value={entityIdInput}
            onChange={(event) => {
              setEntityIdInput(event.target.value)
              setPageNumber(1)
            }}
          />
        </label>

        <SearchBox
          placeholder="Search reason text"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPageNumber(1)
          }}
          className="min-w-[200px] flex-1"
        />

        <Button
          type="button"
          onClick={() => {
            setDryRunResult(null)
            void runDryRun()
          }}
          disabled={regenerateMutation.isPending}
        >
          {regenerateMutation.isPending ? 'Previewing…' : 'Regenerate reported vocab audio'}
        </Button>
      </div>

      <Panel className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <div className="px-[20px] py-[50px] text-center">
            <div className="mb-[10px] text-[30px]" aria-hidden>
              🚩
            </div>
            <h3 className="m-0 mb-[6px] text-[15px] font-semibold">No reports yet</h3>
            <p className="m-0 text-[13px] text-muted-foreground">
              Learner reports from the mobile app will appear here.
            </p>
          </div>
        ) : (
          <>
            <div
              className={cn(
                ROW_GRID,
                'border-b border-border/60 bg-muted/50 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground max-lg:hidden',
              )}
              role="row"
            >
              <span role="columnheader">ID</span>
              <span role="columnheader">Reporter</span>
              <span role="columnheader">Target</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Type</span>
              <span role="columnheader">When</span>
              <span role="columnheader">Reason</span>
            </div>

            <ul id="reports-table" className="m-0 list-none p-0">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className={cn(ROW_GRID, 'border-t border-border/60 first:border-t-0 max-lg:py-[14px]')}
                >
                  <span className="font-mono text-[12px] text-muted-foreground max-lg:font-semibold max-lg:text-foreground">
                    <span className="mr-[6px] text-[10px] uppercase text-muted-foreground lg:hidden">
                      ID
                    </span>
                    {row.id}
                  </span>

                  <div>
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Reporter
                    </span>
                    <div className="font-semibold">{row.userName || '—'}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {row.userEmail || `user #${row.userId}`}
                    </div>
                  </div>

                  <div>
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Target
                    </span>
                    {formatTarget(row)}
                  </div>

                  <div>
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Status
                    </span>
                    <span className={cn('inline-flex rounded-full', statusClass(row.status))}>
                      {statusBadge(row.status)}
                    </span>
                  </div>

                  <div>
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Type
                    </span>
                    <span className="inline-flex rounded-full bg-muted px-[8px] py-[3px] text-[11px] font-semibold">
                      {entityTypeLabel(row.entityType)}
                    </span>
                    {row.categoryCode ? (
                      <span className="ml-[6px] inline-flex rounded-full bg-info-soft px-[8px] py-[3px] text-[11px] font-semibold text-info-foreground">
                        {categoryLabel(row.categoryCode)}
                      </span>
                    ) : null}
                  </div>

                  <div className="text-[12px] text-muted-foreground">
                    <span className="mr-[6px] text-[10px] font-bold uppercase lg:hidden">When</span>
                    {formatRelativeTime(row.createdAt)}
                  </div>

                  <div className="whitespace-pre-wrap text-[13px] leading-snug">
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Reason
                    </span>
                    <span className="mb-[6px] inline-flex rounded-full bg-warning-soft px-[8px] py-[3px] text-[11px] font-semibold text-warning-foreground">
                      {issueLabel(row.issueCode)}
                    </span>
                    {row.reason ? (
                      <p className="m-0 mt-[6px] text-[13px]">{row.reason}</p>
                    ) : (
                      <p className="m-0 mt-[6px] text-[12px] text-muted-foreground">—</p>
                    )}
                  </div>

                  <div className="text-right">
                    <span className="mr-[6px] text-[10px] font-bold uppercase text-muted-foreground lg:hidden">
                      Actions
                    </span>
                    <div className="flex items-center gap-[4px]">
                      {row.status === 'OPEN' ? (
                        <>
                          <Button
                            type="button"
                            size="md"
                            variant="ghost"
                            disabled={perRowLoading.has(row.id)}
                            onClick={() => {
                              setStatusModal({ id: row.id, status: 'RESOLVED' })
                              setStatusNote('')
                            }}
                          >
                            Resolve
                          </Button>
                          <Button
                            type="button"
                            size="md"
                            variant="ghost"
                            disabled={perRowLoading.has(row.id)}
                            onClick={() => {
                              setStatusModal({ id: row.id, status: 'DISMISSED' })
                              setStatusNote('')
                            }}
                          >
                            Dismiss
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="md"
                          variant="ghost"
                          disabled={perRowLoading.has(row.id)}
                          onClick={() => {
                            setStatusModal({ id: row.id, status: 'OPEN' })
                            setStatusNote('')
                          }}
                        >
                          Reopen
                        </Button>
                      )}
                      {row.entityType === 'VOCAB' && row.entityId != null && (
                        <Button
                          type="button"
                          size="md"
                          variant="ghost"
                          disabled={perRowLoading.has(row.id)}
                          onClick={() => {
                            void regenerateSingle(row)
                          }}
                        >
                          Regenerate
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <TablePagination
        className="mt-[14px]"
        meta={meta}
        busy={reportsQuery.isFetching}
        label="Reports pagination"
        controlsId="reports-table"
        onPageChange={setPageNumber}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setPageNumber(1)
        }}
      />

      {dryRunResult ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-[20px]">
          <div className="flex max-h-[calc(100vh-40px)] w-full max-w-[860px] flex-col rounded-[14px] border border-border/60 bg-background p-[18px] shadow-lg">
            <div className="mb-[12px] flex shrink-0 items-center justify-between">
              <h3 className="m-0 text-[15px] font-semibold">
                {dryRunResult.dryRun > 0 ? 'Dry-run preview' : 'Regeneration result'}
              </h3>
              <div className="flex gap-[8px]">
                {dryRunResult.dryRun > 0 ? (
                  <Button type="button" onClick={() => void confirmRegenerate()} disabled={regenerateMutation.isPending}>
                    {regenerateMutation.isPending ? 'Running…' : 'Confirm'}
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" onClick={() => setDryRunResult(null)}>
                  Close
                </Button>
              </div>
            </div>
            {modalError ? (
              <p className="mb-[10px] rounded-[10px] border border-[#FCA5A5] bg-destructive-soft px-[10px] py-[6px] text-[12px] font-semibold text-destructive">
                {modalError}
              </p>
            ) : null}
            {itemResultsTable(dryRunResult)}
          </div>
        </div>
      ) : null}

      {statusModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-[20px]">
          <div className="w-full max-w-[420px] rounded-[14px] border border-border/60 bg-background p-[18px] shadow-lg">
            <h3 className="m-0 mb-[10px] text-[15px] font-semibold">
              {statusModal.status === 'RESOLVED'
                ? 'Resolve report'
                : statusModal.status === 'DISMISSED'
                  ? 'Dismiss report'
                  : 'Reopen report'}
              {' '}#{statusModal.id}
            </h3>
            <label className="mb-[10px] flex flex-col gap-[4px] text-[12px] font-semibold text-muted-foreground">
              Note (optional)
              <Input value={statusNote} onChange={(event) => setStatusNote(event.target.value)} />
            </label>
            {modalError ? (
              <p className="mb-[10px] rounded-[10px] border border-[#FCA5A5] bg-destructive-soft px-[10px] py-[6px] text-[12px] font-semibold text-destructive">
                {modalError}
              </p>
            ) : null}
            <div className="flex justify-end gap-[8px]">
              <Button type="button" variant="ghost" onClick={() => setStatusModal(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void handleSetStatus(statusModal.id, statusModal.status, statusNote || undefined)}
                disabled={setStatusMutation.isPending}
              >
                {setStatusMutation.isPending ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}