export type JobType = 'stl-convert' | 'thumbnail';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export declare const JOB_TYPES: JobType[];
export interface JobDto {
    id: string;
    modelId: string;
    type: JobType;
    status: JobStatus;
    outputUri: string | null;
    error: string | null;
    attempts: number;
    startedAt: string | null;
    finishedAt: string | null;
    createdAt: string;
    updatedAt: string;
}
export interface ModelDto {
    id: string;
    name: string;
    originalFilename: string;
    fileUri: string;
    sizeBytes: number;
    mimeType: string;
    createdAt: string;
    updatedAt: string;
    jobs: JobDto[];
}
export interface ModelSummaryDto {
    id: string;
    name: string;
    createdAt: string;
    sizeBytes: number;
    jobs: Array<Pick<JobDto, 'type' | 'status'>>;
}
export interface JobEvent {
    modelId: string;
    jobId: string;
    type: JobType;
    status: JobStatus;
    outputUri: string | null;
    error: string | null;
    updatedAt: string;
}
export declare const SOCKET_EVENT_JOB_UPDATED = "job.updated";
export declare const SOCKET_NAMESPACE_JOBS = "/jobs";
export declare const REDIS_CHANNEL_JOB_EVENTS = "job-events";
