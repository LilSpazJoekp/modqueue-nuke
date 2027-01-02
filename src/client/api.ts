import type {Analytics, ApiError, NukeDetail, NukeSummary, Runs, ScanDetail, ScanSummary} from "../shared/api.js";
import type {ControlPanelValues} from "../server/types.js";

export class RequestError extends Error {
    /** Whether the same request could work later. */
    readonly canRetry: boolean;

    constructor(message: string, status: number) {
        super(message);
        this.canRetry = status === 409 || status >= 500;
    }
}

export const getRuns = (offset = 0) => request<Runs>(`/api/runs?offset=${offset}`);
export const getAnalytics = (days: number) => request<Analytics>(`/api/analytics?days=${days}`);
export const getScan = (id: string) => request<ScanDetail>(`/api/scans/${id}`);
export const getNuke = (id: string) => request<NukeDetail>(`/api/nukes/${id}`);
export const createScan = (values: ControlPanelValues) => request<ScanSummary>("/api/scans", values);
export const continueScan = (id: string) => request<ScanSummary>(`/api/scans/${id}/continue`, {});
export const saveScan = (id: string, name: string) => request<ScanSummary>(`/api/scans/${id}/save`, {name});
export const deleteScan = (id: string) => request<object>(`/api/scans/${id}/delete`, {});
export const startNuke = (scanId: string) => request<NukeSummary>(`/api/scans/${scanId}/nuke`, {});
export const continueNuke = (id: string) => request<NukeSummary>(`/api/nukes/${id}/continue`, {});

/** Sends the body as a POST request, or a GET request without one. */
async function request<T>(path: string, body?: object): Promise<T> {
    const response = await fetch(path, body && {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        // A request that ran out of time is answered by Devvit instead of the app, and may not be JSON.
        const error = await response.json().catch(() => undefined) as ApiError | undefined;
        throw new RequestError(error?.error ?? "Reddit didn't respond in time. Please try again.", response.status);
    }
    return await response.json() as T;
}
