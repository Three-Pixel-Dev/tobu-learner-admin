import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { lessonKeys } from '@/shared/queries/lesson.query'
import {
  reportService,
  type ReportStatus,
  type UserReportPageRequest,
} from '@/shared/services/report.service'
import { useAuthStore } from '@/shared/stores/auth.store'

export const reportKeys = {
  all: ['reports'] as const,
  page: (request: UserReportPageRequest) => [...reportKeys.all, 'page', request] as const,
}

export function useUserReportsPageQuery(request: UserReportPageRequest) {
  const accessToken = useAuthStore((s) => s.accessToken)
  return useQuery({
    queryKey: reportKeys.page(request),
    queryFn: () => reportService.page(request),
    enabled: Boolean(accessToken),
    placeholderData: (prev) => prev,
  })
}

export function useSetReportStatusMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, note }: { id: number; status: ReportStatus; note?: string }) =>
      reportService.setStatus(id, status, note),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reportKeys.all })
    },
  })
}

export interface RegenerateVocabAudioItem {
  vocabId: number
  word: string | null
  reading: string | null
  ttsText: string | null
  status: string
  reason: string | null
  aiAudioUrl: string | null
  reportsToResolve: number
}

export interface RegenerateVocabAudioResult {
  requested: number
  succeeded: number
  skipped: number
  failed: number
  dryRun: number
  unresolvedLessonLevelReports: number
  reportsResolved: number
  unresolvableReports: number
  items: RegenerateVocabAudioItem[]
}

export function useRegenerateVocabAudioMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { vocabIds?: number[]; fromReports?: boolean; dryRun?: boolean }) =>
      reportService.regenerateVocabAudio(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reportKeys.all })
      void queryClient.invalidateQueries({ queryKey: lessonKeys.all })
    },
  })
}