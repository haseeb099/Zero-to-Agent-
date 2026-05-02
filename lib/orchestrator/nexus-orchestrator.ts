import { createClient } from '@/lib/supabase/server'
import { runDiagnosticAgent } from '@/lib/agents/diagnostic-agent'
import { runResolutionAgent, streamResolutionAgent } from '@/lib/agents/resolution-agent'
import { runEscalationPredictor, analyzeSentiment } from '@/lib/agents/escalation-predictor'
import type { 
  Ticket, 
  Diagnosis, 
  Resolution, 
  Escalation, 
  ReasoningTrace,
  EpisodicMemory 
} from '@/lib/types/database'

export interface OrchestrationInput {
  subject: string
  description: string
  customerName?: string
  customerEmail?: string
  priority?: 'low' | 'medium' | 'high' | 'critical'
}

export interface OrchestrationResult {
  ticket: Ticket
  diagnosis: Diagnosis
  resolution: Resolution
  escalation: Escalation
  reasoning_traces: ReasoningTrace[]
  similar_memories: EpisodicMemory[]
  processing_time_ms: number
  was_escalated: boolean
}

export async function* orchestrateTicket(
  input: OrchestrationInput
): AsyncGenerator<{ type: string; data: unknown; timestamp: string }> {
  const startTime = Date.now()
  const supabase = await createClient()
  const allTraces: ReasoningTrace[] = []

  const emit = (type: string, data: unknown) => ({
    type,
    data,
    timestamp: new Date().toISOString()
  })

  try {
    // Step 1: Analyze sentiment
    yield emit('status', { stage: 'sentiment', message: 'Analyzing customer sentiment...' })
    const sentiment = await analyzeSentiment(`${input.subject} ${input.description}`)
    yield emit('sentiment', sentiment)

    // Step 2: Create ticket
    yield emit('status', { stage: 'ticket', message: 'Creating ticket...' })
    const { data: ticket } = await supabase.from('tickets').insert({
      subject: input.subject,
      description: input.description,
      status: 'diagnosing',
      priority: input.priority || 'medium',
      customer_name: input.customerName,
      customer_email: input.customerEmail,
      sentiment_score: sentiment.score,
      frustration_level: sentiment.frustration
    }).select().single()

    if (!ticket) throw new Error('Failed to create ticket')
    yield emit('ticket', ticket)

    // Step 3: Check for similar past tickets
    yield emit('status', { stage: 'memory', message: 'Searching episodic memory...' })
    const keywords = extractKeywords(input.subject + ' ' + input.description)
    const { data: similarMemories } = await supabase
      .from('episodic_memories')
      .select('*')
      .overlaps('keywords', keywords)
      .order('success_rate', { ascending: false })
      .limit(5)
    
    yield emit('memory', { 
      similar_count: similarMemories?.length || 0,
      memories: similarMemories || []
    })

    // Step 4: Predictive escalation check
    yield emit('status', { stage: 'escalation_check', message: 'Running escalation prediction...' })
    const escalationResult = await runEscalationPredictor(
      ticket.id,
      input.subject,
      input.description,
      sentiment.score,
      0
    )
    allTraces.push(...escalationResult.traces)
    yield emit('escalation', escalationResult.escalation)

    // If high escalation probability, mark and potentially skip AI resolution
    if (escalationResult.escalation.escalation_probability >= 0.8) {
      yield emit('status', { 
        stage: 'escalated', 
        message: 'High risk detected - escalating to human agent' 
      })
      
      await supabase.from('tickets').update({ status: 'escalated' }).eq('id', ticket.id)
      
      yield emit('complete', {
        ticket,
        escalation: escalationResult.escalation,
        was_escalated: true,
        processing_time_ms: Date.now() - startTime,
        message: 'Ticket escalated to human agent due to high risk factors'
      })
      return
    }

    // Step 5: Run diagnostic agent with self-critique
    yield emit('status', { stage: 'diagnosing', message: 'Running diagnostic agent...' })
    
    const diagnosisResult = await runDiagnosticAgent(
      ticket.id,
      input.subject,
      input.description,
      { name: input.customerName },
      3 // 3 iterations of self-critique
    )
    allTraces.push(...diagnosisResult.traces)
    
    // Stream reasoning traces
    for (const trace of diagnosisResult.traces) {
      yield emit('reasoning', trace)
    }
    
    yield emit('diagnosis', diagnosisResult.diagnosis)

    // Update ticket status
    await supabase.from('tickets').update({ 
      status: 'resolving',
      category: diagnosisResult.diagnosis.category
    }).eq('id', ticket.id)

    // Step 6: Generate resolution with streaming
    yield emit('status', { stage: 'resolving', message: 'Generating resolution...' })
    
    const tone = sentiment.frustration > 7 ? 'empathetic' : 'professional'
    
    for await (const update of streamResolutionAgent(
      ticket.id,
      diagnosisResult.diagnosis,
      input.customerName,
      tone
    )) {
      yield emit(update.type, update.data)
    }

    // Get the saved resolution
    const { data: resolution } = await supabase
      .from('resolutions')
      .select('*')
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()

    // Step 7: Store in episodic memory for future learning
    yield emit('status', { stage: 'learning', message: 'Storing in episodic memory...' })
    
    const patternSignature = `${diagnosisResult.diagnosis.category}:${diagnosisResult.diagnosis.sub_category || 'general'}`
    
    // Check if pattern exists
    const { data: existingMemory } = await supabase
      .from('episodic_memories')
      .select('*')
      .eq('pattern_signature', patternSignature)
      .single()

    if (existingMemory) {
      // Update existing memory
      await supabase.from('episodic_memories').update({
        times_used: existingMemory.times_used + 1,
        last_used_at: new Date().toISOString(),
        avg_resolution_time_ms: Math.round(
          (existingMemory.avg_resolution_time_ms * existingMemory.times_used + (Date.now() - startTime)) / 
          (existingMemory.times_used + 1)
        )
      }).eq('id', existingMemory.id)
    } else {
      // Create new memory
      await supabase.from('episodic_memories').insert({
        ticket_id: ticket.id,
        pattern_signature: patternSignature,
        keywords,
        resolution_strategy: diagnosisResult.diagnosis.suggested_actions?.join('; '),
        success_rate: 0.8, // Initial estimate
        avg_resolution_time_ms: Date.now() - startTime,
        times_used: 1
      })
    }

    // Step 8: Update ticket to resolved
    await supabase.from('tickets').update({ status: 'resolved' }).eq('id', ticket.id)

    // Step 9: Log analytics event
    await supabase.from('analytics_events').insert({
      event_type: 'ticket_resolved',
      ticket_id: ticket.id,
      duration_ms: Date.now() - startTime,
      success: true,
      metadata: {
        diagnosis_confidence: diagnosisResult.diagnosis.confidence,
        escalation_probability: escalationResult.escalation.escalation_probability,
        iterations: diagnosisResult.diagnosis.iteration
      }
    })

    // Final result
    yield emit('complete', {
      ticket,
      diagnosis: diagnosisResult.diagnosis,
      resolution,
      escalation: escalationResult.escalation,
      reasoning_traces: allTraces,
      similar_memories: similarMemories || [],
      processing_time_ms: Date.now() - startTime,
      was_escalated: false
    })

  } catch (error) {
    yield emit('error', {
      message: error instanceof Error ? error.message : 'Unknown error occurred',
      processing_time_ms: Date.now() - startTime
    })
  }
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'must', 'shall', 'can', 'need', 'dare',
    'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
    'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above',
    'below', 'between', 'under', 'again', 'further', 'then', 'once', 'here',
    'there', 'when', 'where', 'why', 'how', 'all', 'each', 'few', 'more',
    'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own',
    'same', 'so', 'than', 'too', 'very', 'just', 'and', 'but', 'if', 'or',
    'because', 'until', 'while', 'although', 'though', 'after', 'before',
    'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'you', 'your', 'he',
    'him', 'his', 'she', 'her', 'it', 'its', 'they', 'them', 'their', 'this',
    'that', 'these', 'those', 'am', 'been', 'being', 'get', 'got', 'getting'
  ])

  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word))
    .slice(0, 20)
}

export async function getTicketHistory(ticketId: string) {
  const supabase = await createClient()
  
  const [ticket, traces, diagnoses, resolutions, escalations] = await Promise.all([
    supabase.from('tickets').select('*').eq('id', ticketId).single(),
    supabase.from('reasoning_traces').select('*').eq('ticket_id', ticketId).order('created_at'),
    supabase.from('diagnoses').select('*').eq('ticket_id', ticketId).order('created_at'),
    supabase.from('resolutions').select('*').eq('ticket_id', ticketId).order('created_at'),
    supabase.from('escalations').select('*').eq('ticket_id', ticketId).order('created_at')
  ])

  return {
    ticket: ticket.data,
    traces: traces.data || [],
    diagnoses: diagnoses.data || [],
    resolutions: resolutions.data || [],
    escalations: escalations.data || []
  }
}

export async function getDashboardMetrics() {
  const supabase = await createClient()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const [
    totalResult,
    openResult,
    resolvedTodayResult,
    avgTimeResult,
    avgConfidenceResult,
    escalationResult
  ] = await Promise.all([
    supabase.from('tickets').select('id', { count: 'exact', head: true }),
    supabase.from('tickets').select('id', { count: 'exact', head: true }).in('status', ['open', 'diagnosing', 'resolving']),
    supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('status', 'resolved').gte('updated_at', today.toISOString()),
    supabase.from('analytics_events').select('duration_ms').eq('event_type', 'ticket_resolved').limit(100),
    supabase.from('diagnoses').select('confidence').eq('is_final', true).limit(100),
    supabase.from('escalations').select('was_escalated').limit(100)
  ])

  const avgTime = avgTimeResult.data?.length 
    ? avgTimeResult.data.reduce((sum, e) => sum + (e.duration_ms || 0), 0) / avgTimeResult.data.length 
    : 0

  const avgConfidence = avgConfidenceResult.data?.length
    ? avgConfidenceResult.data.reduce((sum, d) => sum + (d.confidence || 0), 0) / avgConfidenceResult.data.length
    : 0

  const escalationRate = escalationResult.data?.length
    ? escalationResult.data.filter(e => e.was_escalated).length / escalationResult.data.length
    : 0

  return {
    total_tickets: totalResult.count || 0,
    open_tickets: openResult.count || 0,
    resolved_today: resolvedTodayResult.count || 0,
    avg_resolution_time_ms: Math.round(avgTime),
    auto_resolution_rate: 1 - escalationRate,
    avg_confidence: avgConfidence,
    escalation_rate: escalationRate,
    customer_satisfaction: 0.85 // Placeholder - would come from feedback
  }
}
