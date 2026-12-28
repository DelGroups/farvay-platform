/** Errors with a stable code that the API returns as-is (agent-friendly SOP §3). */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown> | Record<string, unknown>[],
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, `${what}_not_found`, `No ${what} with this id for you.`);
