// Nexus AI - Database Types

export type TicketStatus = 'open' | 'diagnosing' | 'resolving' | 'resolved' | 'escalated' | 'closed'
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical'
export type AgentType = 'diagnostic' | 'resolution' | 'critic' | 'escalation' | 'refund'
export type InsightType = 'automation_opportunity' | 'common_issue' | 'escalation_pattern' | 'sentiment_trend' | 'resolution_improvement'
export type RefundStatus = 'pending' | 'approved' | 'denied' | 'processing' | 'completed'
export type Tone = 'professional' | 'empathetic' | 'casual' | 'formal'

export interface Ticket {
  id: string
  external_id?: string
  subject: string
  description: string
  status: TicketStatus
  priority: TicketPriority
  category?: string
  sentiment_score?: number
  frustration_level?: number
  customer_email?: string
  customer_name?: string
  metadata?: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface ReasoningTrace {
  id: string
  ticket_id: string
  agent_type: AgentType
  step_number: number
  thought: string
  confidence?: number
  iteration: number
  metadata?: Record<string, unknown>
  created_at: string
}

export interface Diagnosis {
  id: string
  ticket_id: string
  root_cause: string
  confidence: number
  category?: string
  sub_category?: string
  affected_systems?: string[]
  suggested_actions?: string[]
  iteration: number
  is_final: boolean
  critique?: string
  critique_improvements?: string[]
  created_at: string
}

export interface Resolution {
  id: string
  ticket_id: string
  diagnosis_id?: string
  response_text: string
  tone: Tone
  actions_taken?: string[]
  follow_up_required: boolean
  customer_satisfaction_predicted?: number
  was_accepted?: boolean
  feedback?: string
  created_at: string
}

export interface EpisodicMemory {
  id: string
  ticket_id?: string
  pattern_signature: string
  keywords?: string[]
  resolution_strategy?: string
  success_rate?: number
  avg_resolution_time_ms?: number
  times_used: number
  last_used_at: string
  metadata?: Record<string, unknown>
  created_at: string
}

export interface Escalation {
  id: string
  ticket_id: string
  predicted_at: string
  escalation_probability: number
  risk_factors?: string[]
  recommended_action?: string
  was_escalated: boolean
  escalated_at?: string
  escalation_reason?: string
  human_agent_id?: string
  resolution_by_human?: string
  created_at: string
}

export interface RefundRequest {
  id: string
  ticket_id?: string
  amount: number
  currency: string
  reason: string
  order_id?: string
  auto_approved: boolean
  approval_status: RefundStatus
  approved_by?: string
  approved_at?: string
  processed_at?: string
  denial_reason?: string
  metadata?: Record<string, unknown>
  created_at: string
}

export interface AnalyticsEvent {
  id: string
  event_type: string
  ticket_id?: string
  agent_type?: AgentType
  duration_ms?: number
  success?: boolean
  metadata?: Record<string, unknown>
  created_at: string
}

export interface LearningInsight {
  id: string
  insight_type: InsightType
  title: string
  description: string
  confidence?: number
  potential_impact?: string
  supporting_tickets?: string[]
  times_observed: number
  is_actionable: boolean
  actioned_at?: string
  metadata?: Record<string, unknown>
  created_at: string
}

export interface TicketSummary {
  id: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category?: string
  sentiment_score?: number
  frustration_level?: number
  created_at: string
  root_cause?: string
  diagnosis_confidence?: number
  latest_resolution?: string
  escalation_probability?: number
  reasoning_steps: number
}

// Orchestration types
export interface OrchestrationResult {
  ticket: Ticket
  diagnosis: Diagnosis
  resolution: Resolution
  escalation?: Escalation
  reasoning_traces: ReasoningTrace[]
  similar_tickets: EpisodicMemory[]
  processing_time_ms: number
}

export interface StreamingUpdate {
  type: 'status' | 'reasoning' | 'diagnosis' | 'resolution' | 'escalation' | 'memory' | 'complete' | 'error'
  data: unknown
  timestamp: string
}

export interface DashboardMetrics {
  total_tickets: number
  open_tickets: number
  resolved_today: number
  avg_resolution_time_ms: number
  auto_resolution_rate: number
  avg_confidence: number
  escalation_rate: number
  customer_satisfaction: number
}
