export const DOCUMENT_CATEGORIES = [
    'Lecture notes',
    'Journal article',
    'Assignment brief',
    'Textbook chapter',
    'Other'
] as const;

export type DocumentCategory =
    (typeof DOCUMENT_CATEGORIES)[number];

export interface AnalyseRequest {
    text: string;
}

export interface AnalyseResponse {
    summary: string;
    keyPoints: string[];
    keywords: string[];
    category: DocumentCategory;
}

export interface AnalyseErrorResponse {
    error: string;
}