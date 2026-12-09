/**
 * TypeScript contracts for 0Machine AI Credit Gate 1 RPCs & public.ai_generation_logs
 * Matches live migration: 20261206_ai_credit_idempotency_gate1.sql
 */

export type AiGenerationStatus = 'debited' | 'completed' | 'refunded' | 'manual_review';

export type AiGenerationFailureMode =
  | 'confirmed_terminal'
  | 'ambiguous_timeout'
  | 'process_interrupted';

export type AiFailureEvidenceCode =
  | 'pre_provider_validation_failed'
  | 'provider_http_4xx_rejected'
  | 'provider_ambiguous_error'
  | 'process_interrupted';

export interface AiGenerationLogRow {
  reference_id: string;
  user_id: string;
  request_hash: string;
  execution_token?: string;
  status: AiGenerationStatus;
  failure_mode: AiGenerationFailureMode | null;
  failure_evidence_code?: AiFailureEvidenceCode | null;
  provider_name?: string | null;
  provider_http_status?: number | null;
  provider_error?: string | null;
  provider_attempt_count: number;
  credits_debited: number;
  lease_until: string;
  recovery_claimed_until?: string | null;
  recovery_worker_id?: string | null;
  recovery_claim_generation?: number;
  recovery_attempts?: number;
  last_recovery_error?: string | null;
  escalated_at?: string | null;
  result_svg: string | null;
  result_image_url: string | null;
  result_hash: string | null;
  completed_at: string | null;
  created_at?: string;
  updated_at: string;
}

export type StartAiGenerationRpcResponse =
  | {
      success: false;
      error: string;
      code: 'INSUFFICIENT_CREDITS';
      balance: number;
      required: number;
    }
  | {
      success: true;
      duplicate: false;
      status: 'debited';
      execution_token: string;
      balance: number;
    }
  | {
      success: true;
      duplicate: true;
      status: AiGenerationStatus;
      execution_token: null;
      lease_until: string;
      result_svg: string | null;
      result_image_url: string | null;
      balance: number;
    };

export interface RenewAiGenerationLeaseRpcResponse {
  success: boolean;
  renewed: boolean;
}

export interface MarkAiGenerationFailureRpcResponse {
  success: true;
  duplicate: boolean;
  failure_mode: AiGenerationFailureMode;
}

export interface CompleteAiGenerationRpcResponse {
  success: true;
  duplicate: boolean;
  status: 'completed';
  result_hash: string;
}

export interface ClaimedStaleGenerationItem {
  reference_id: string;
  user_id: string;
  credits_debited: number;
  recovery_attempts: number;
  claim_generation: number;
  claim_token: string | null;
  action: 'claimed' | 'escalated_manual_review';
}

export interface ClaimStaleAiGenerationsRpcResponse {
  items: ClaimedStaleGenerationItem[];
  count: number;
  scanned: number;
  had_skipped: boolean;
  next_cursor: {
    lease_until: string;
    reference_id: string;
  } | null;
}

export type RefundAiCreditsRpcResponse =
  | {
      success: true;
      duplicate: boolean;
      balance: number;
      refunded: number;
    }
  | {
      success: false;
      code: 'RECOVERY_OWNED' | 'LEASE_EXPIRED_USE_RECOVERY';
      refunded: 0;
    };
