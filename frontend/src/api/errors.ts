import { isAxiosError } from 'axios'

export const apiErrorCode = (error: unknown): string | undefined =>
  isAxiosError(error) ? error.response?.data?.detail?.code : undefined
